// Loads a roadmap from content/roadmaps into the database for one account.
//
// A roadmap is written out in full before it is walked -- every step typed,
// every prerequisite drawn -- so, like the books, it lives in the repo where
// it can be diffed and corrected, and this is the step that carries it across.
//
// Re-seeding is safe and corrects the plan without touching progress:
//
//   The roadmap, its categories and its steps are upserted. Titles, links,
//   hours, hardship and prerequisites follow the file.
//
//   Progress is never written: started_at, done_at, the log line, timer
//   sessions. Neither is a category's deadline once it exists, because the
//   shift button moves it and a re-seed must not quietly move it back.
//
// A step missing from the file is tombstoned rather than deleted, so the phone
// hears that it is gone.
//
// The whole seed for a user is one transaction: a roadmap half written would
// show steps whose prerequisites do not exist yet.
//
// A roadmap is one person's plan, so there is no seeding every account.
//
// Usage: npm run seed-roadmap -- --user <email> [--file math-2026.json] [--dry]

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const dry = argv.includes("--dry");
const arg = (name) => {
  const at = argv.indexOf(name);
  return at >= 0 ? argv[at + 1] : null;
};

const email = arg("--user");
const file = arg("--file") ?? "math-2026.json";
if (!email) {
  console.error("Pass --user <email>. A roadmap belongs to one account.");
  process.exit(1);
}

const doc = JSON.parse(readFileSync(join(here, "..", "..", "content", "roadmaps", file), "utf8"));

// ---- validation ------------------------------------------------------------

function check(doc) {
  const date = /^\d{4}-\d{2}-\d{2}$/;
  if (!doc.id || !doc.title || !date.test(doc.startDate)) throw new Error("roadmap: id, title and startDate are required");
  if (!(doc.weeklyHours > 0) || !(doc.speedFactor > 0)) throw new Error("roadmap: weeklyHours and speedFactor must be positive");

  const categories = new Set();
  for (const c of doc.categories) {
    if (!c.id || !c.title || !date.test(c.deadline)) throw new Error(`category ${c.id}: id, title and deadline are required`);
    if (categories.has(c.id)) throw new Error(`category ${c.id}: duplicate id`);
    categories.add(c.id);
  }

  const nodes = new Map(doc.nodes.map((n) => [n.id, n]));
  if (nodes.size !== doc.nodes.length) throw new Error("nodes: duplicate id");
  for (const n of doc.nodes) {
    if (!n.title) throw new Error(`node ${n.id}: missing title`);
    if (!categories.has(n.category)) throw new Error(`node ${n.id}: unknown category ${n.category}`);
    for (const c of n.alsoCategories ?? []) {
      if (!categories.has(c)) throw new Error(`node ${n.id}: unknown also-category ${c}`);
    }
    if (!(n.baseHours >= 0) || !(n.hardship > 0)) throw new Error(`node ${n.id}: bad hours or hardship`);
    for (const p of n.prereqs ?? []) {
      if (!nodes.has(p)) throw new Error(`node ${n.id}: unknown prerequisite ${p}`);
    }
  }

  // A cycle would leave every step on it locked forever.
  const state = new Map();
  const visit = (id, path) => {
    if (state.get(id) === "done") return;
    if (state.get(id) === "open") throw new Error(`prerequisite cycle: ${[...path, id].join(" -> ")}`);
    state.set(id, "open");
    for (const p of nodes.get(id).prereqs ?? []) visit(p, [...path, id]);
    state.set(id, "done");
  };
  for (const id of nodes.keys()) visit(id, []);
}

check(doc);
const hours = doc.nodes.reduce((sum, n) => sum + (n.baseHours * n.hardship) / doc.speedFactor, 0);
console.log(
  `${doc.title}: ${doc.categories.length} categories, ${doc.nodes.length} steps, ` +
    `${hours.toFixed(1)} h at x${doc.speedFactor} (${(hours / doc.weeklyHours).toFixed(1)} weeks at ${doc.weeklyHours} h/week).`,
);
if (dry) process.exit(0);

// ---- write -----------------------------------------------------------------

const connectionString =
  process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? process.env.DATABASE_URL_UNPOOLED;
if (!connectionString) {
  console.error("DATABASE_URL (or POSTGRES_URL) is not set. Run `vercel env pull .env.local` first.");
  process.exit(1);
}
const sql = neon(connectionString);

const users = await sql`SELECT id FROM users WHERE email = ${email.trim().toLowerCase()}`;
if (users.length === 0) {
  console.error(`No user with email ${email}.`);
  process.exit(1);
}
const userId = users[0].id;

const queries = [
  sql`
    INSERT INTO roadmaps (user_id, client_id, title, note, start_date, weekly_hours, speed_factor)
    VALUES (${userId}, ${doc.id}, ${doc.title}, ${doc.note ?? null}, ${doc.startDate},
            ${doc.weeklyHours}, ${doc.speedFactor})
    ON CONFLICT (user_id, client_id) DO UPDATE SET
      title = EXCLUDED.title,
      note = EXCLUDED.note,
      start_date = EXCLUDED.start_date,
      weekly_hours = EXCLUDED.weekly_hours,
      speed_factor = EXCLUDED.speed_factor,
      deleted_at = NULL,
      updated_at = now(),
      seq = nextval(pg_get_serial_sequence('roadmaps', 'seq'))
  `,
];

for (const c of doc.categories) {
  queries.push(sql`
    INSERT INTO roadmap_categories
      (user_id, client_id, roadmap_client_id, title, source_url, position, deadline, original_deadline)
    VALUES (${userId}, ${c.id}, ${doc.id}, ${c.title}, ${c.sourceUrl ?? null}, ${c.position},
            ${c.deadline}, ${c.deadline})
    ON CONFLICT (user_id, client_id) DO UPDATE SET
      title = EXCLUDED.title,
      source_url = EXCLUDED.source_url,
      position = EXCLUDED.position,
      deleted_at = NULL,
      updated_at = now(),
      seq = nextval(pg_get_serial_sequence('roadmap_categories', 'seq'))
  `);
}

for (const n of doc.nodes) {
  queries.push(sql`
    INSERT INTO roadmap_nodes (
      user_id, client_id, roadmap_client_id, category_client_id, also_category_client_ids,
      title, source_url, video_count, base_hours, hardship, estimated, prereq_client_ids, position
    )
    VALUES (
      ${userId}, ${n.id}, ${doc.id}, ${n.category}, ${n.alsoCategories ?? []},
      ${n.title}, ${n.sourceUrl ?? null}, ${n.videoCount ?? 0}, ${n.baseHours}, ${n.hardship},
      ${Boolean(n.estimated)}, ${n.prereqs ?? []}, ${n.position}
    )
    ON CONFLICT (user_id, client_id) DO UPDATE SET
      category_client_id = EXCLUDED.category_client_id,
      also_category_client_ids = EXCLUDED.also_category_client_ids,
      title = EXCLUDED.title,
      source_url = EXCLUDED.source_url,
      video_count = EXCLUDED.video_count,
      base_hours = EXCLUDED.base_hours,
      hardship = EXCLUDED.hardship,
      estimated = EXCLUDED.estimated,
      prereq_client_ids = EXCLUDED.prereq_client_ids,
      position = EXCLUDED.position,
      deleted_at = NULL,
      updated_at = now(),
      seq = nextval(pg_get_serial_sequence('roadmap_nodes', 'seq'))
  `);
}

const nodeIds = doc.nodes.map((n) => n.id);
queries.push(sql`
  UPDATE roadmap_nodes
  SET deleted_at = now(), updated_at = now(),
      seq = nextval(pg_get_serial_sequence('roadmap_nodes', 'seq'))
  WHERE user_id = ${userId} AND roadmap_client_id = ${doc.id}
    AND deleted_at IS NULL AND NOT (client_id = ANY(${nodeIds}))
`);

await sql.transaction(queries);
console.log(`Seeded for ${email}: ${queries.length} statements in one transaction.`);

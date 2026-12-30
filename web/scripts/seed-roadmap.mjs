// Loads a roadmap from content/roadmaps into the database for one account.
//
// A roadmap is written out in full before it is walked -- every step typed,
// every prerequisite drawn -- so, like the books, it lives in a file where
// it can be diffed and corrected, and this is the step that carries it across.
//
// Re-seeding is safe and corrects the plan without touching progress:
//
//   The roadmap, its categories and its steps are upserted. Titles, links,
//   hours, hardship, prerequisites, the why, the done-when and the layout
//   follow the file.
//
//   Progress is never written: started_at, done_at, the log line, timer
//   sessions. Neither is a category's deadline once it exists, because the
//   shift button moves it and a re-seed must not quietly move it back. A
//   level's dates follow the same rule, except those of a direction, which
//   follow the file: a plan can be seeded a level at a time, each new one put
//   in front of it. What is new takes on the delay the plan already has; see
//   placeLevels in roadmap-doc.mjs. A step's due date does follow the
//   file, with whatever delay the shift button had already given it.
//
// A step missing from the file is tombstoned rather than deleted, so the phone
// hears that it is gone.
//
// The whole seed for a user is one transaction: a roadmap half written would
// show steps whose prerequisites do not exist yet.
//
// A roadmap is one person's plan, so there is no seeding every account.
//
// Run init-db first when the schema has new columns, or the write is refused
// (whole, not half: see the transaction above).
//
// --file is a path, or a name in content/roadmaps or content/roadmaps/private.
// The repository is public and git ignores the second, so a personal plan goes
// there and nowhere else in it.
//
// Usage: npm run seed-roadmap -- --user <email> [--file math-2026.json] [--dry]

import { neon } from "@neondatabase/serverless";
import { checkRoadmapDoc, findRoadmapFile, placeLevels, planWarnings, plusDays, readRoadmapFile, stepHours } from "./roadmap-doc.mjs";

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

let doc;
try {
  doc = readRoadmapFile(findRoadmapFile(file));
  checkRoadmapDoc(doc);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
const hours = doc.nodes.reduce((sum, n) => sum + stepHours(doc, n), 0);
console.log(
  `${doc.title}: ${doc.categories.length} categories, ${doc.nodes.length} steps, ` +
    `${hours.toFixed(1)} h at x${doc.speedFactor} (${(hours / doc.weeklyHours).toFixed(1)} weeks at ${doc.weeklyHours} h/week).`,
);
for (const warning of planWarnings(doc)) console.warn(`Warning: ${warning}`);
if (dry) process.exit(0);
if (doc.sample) {
  console.error("This file is a made-up sample for the tests. It is never written to a database.");
  process.exit(1);
}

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

const [there] = await sql`SELECT * FROM roadmaps WHERE user_id = ${userId} AND client_id = ${doc.id}`;
const categoriesThere = await sql`
  SELECT client_id, deadline - original_deadline AS delay FROM roadmap_categories
  WHERE user_id = ${userId} AND roadmap_client_id = ${doc.id}
`;

let placed;
try {
  placed = placeLevels(doc.levels, there?.levels);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
const levels = placed.levels && JSON.stringify(placed.levels);

/** The days a category has been put back, or a new one is by its level. */
const delays = new Map([
  ...doc.categories.map((c) => [c.id, placed.delays.get(c.level) ?? 0]),
  ...categoriesThere.map((c) => [c.client_id, Number(c.delay)]),
]);

const queries = [
  sql`
    INSERT INTO roadmaps (user_id, client_id, title, note, start_date, weekly_hours, speed_factor, layout, levels)
    VALUES (${userId}, ${doc.id}, ${doc.title}, ${doc.note ?? null}, ${doc.startDate},
            ${doc.weeklyHours}, ${doc.speedFactor}, ${doc.layout ?? "list"}, ${levels}::jsonb)
    ON CONFLICT (user_id, client_id) DO UPDATE SET
      title = EXCLUDED.title,
      note = EXCLUDED.note,
      start_date = EXCLUDED.start_date,
      weekly_hours = EXCLUDED.weekly_hours,
      speed_factor = EXCLUDED.speed_factor,
      layout = EXCLUDED.layout,
      levels = EXCLUDED.levels,
      deleted_at = NULL,
      updated_at = now(),
      seq = nextval(pg_get_serial_sequence('roadmaps', 'seq'))
  `,
];

for (const c of doc.categories) {
  queries.push(sql`
    INSERT INTO roadmap_categories
      (user_id, client_id, roadmap_client_id, title, source_url, position, deadline, original_deadline, level_id,
       extra_time)
    VALUES (${userId}, ${c.id}, ${doc.id}, ${c.title}, ${c.sourceUrl ?? null}, ${c.position},
            ${plusDays(c.deadline, delays.get(c.id))}, ${c.deadline}, ${c.level ?? null}, ${Boolean(c.extraTime)})
    ON CONFLICT (user_id, client_id) DO UPDATE SET
      title = EXCLUDED.title,
      source_url = EXCLUDED.source_url,
      position = EXCLUDED.position,
      level_id = EXCLUDED.level_id,
      extra_time = EXCLUDED.extra_time,
      deleted_at = NULL,
      updated_at = now(),
      seq = nextval(pg_get_serial_sequence('roadmap_categories', 'seq'))
  `);
}

for (const n of doc.nodes) {
  queries.push(sql`
    INSERT INTO roadmap_nodes (
      user_id, client_id, roadmap_client_id, category_client_id, also_category_client_ids,
      title, source_url, video_count, base_hours, hardship, estimated, prereq_client_ids, position,
      detail, done_when, bonus, links, due_date, original_due_date
    )
    VALUES (
      ${userId}, ${n.id}, ${doc.id}, ${n.category}, ${n.alsoCategories ?? []},
      ${n.title}, ${n.sourceUrl ?? null}, ${n.videoCount ?? 0}, ${n.baseHours}, ${n.hardship},
      ${Boolean(n.estimated)}, ${n.prereqs ?? []}, ${n.position},
      ${n.detail ?? null}, ${n.doneWhen ?? null}, ${Boolean(n.bonus)},
      ${n.links ? JSON.stringify(n.links) : null}::jsonb,
      ${n.due ? plusDays(n.due, delays.get(n.category)) : null}, ${n.due ?? null}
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
      detail = EXCLUDED.detail,
      done_when = EXCLUDED.done_when,
      bonus = EXCLUDED.bonus,
      links = EXCLUDED.links,
      due_date = EXCLUDED.original_due_date + COALESCE(
        roadmap_nodes.due_date - roadmap_nodes.original_due_date,
        EXCLUDED.due_date - EXCLUDED.original_due_date
      ),
      original_due_date = EXCLUDED.original_due_date,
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

// Empties the Money, Goals and Books tabs for one account. The tabs, the
// other sections and every other account are left alone.
//
// Usage (from web/, with .env.local pulled):
//   npm run reset-tabs -- --user <email>             shows what would go
//   npm run reset-tabs -- --user <email> --confirm   backs up, then deletes
//
//   Money: entries, subscriptions, accounts, the budget (back to the default)
//          and the Jar, with its goals and photos.
//   Goals: the maths plan (math26), its steps, progress and timer sessions.
//          Any other plan is listed and left alone unless named with
//          --plan <id>, so a late or repeated run cannot take a newer one.
//   Books: progress only. The books, chapters and questions stay.
//
// Rows the phone keeps a copy of are not deleted but emptied and marked as
// deleted: a row that merely vanished here would stay on the phone for good.
//
// The Jar needs more than that. Its balance is each closed week's limit minus
// what was spent, so with the entries gone every past week would look fully
// saved. Each closed week's limit is therefore written as 0. The day the Jar
// started stays, because the phone would send its own copy straight back.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";
import { del } from "@vercel/blob";
import { closedWeeks } from "../lib/jar.ts";
import { DEFAULT_WEEKLY_BUDGET } from "../lib/money.ts";

const argv = process.argv.slice(2);
const confirm = argv.includes("--confirm");
const at = argv.indexOf("--user");
const email = at >= 0 ? argv[at + 1]?.trim().toLowerCase() : null;
if (!email) {
  console.error("Pass --user <email>: the account whose tabs to empty.");
  process.exit(1);
}

const plans = ["math26", ...argv.filter((_, i) => argv[i - 1] === "--plan")];

const connectionString =
  process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? process.env.DATABASE_URL_UNPOOLED;
if (!connectionString) {
  console.error("DATABASE_URL (or POSTGRES_URL) is not set. Run `vercel env pull .env.local` first.");
  process.exit(1);
}
const sql = neon(connectionString);

const [user] = await sql`SELECT id FROM users WHERE email = ${email}`;
if (!user) {
  console.error(`No user with email ${email}.`);
  process.exit(1);
}
const userId = user.id;

const TABS = {
  Money: ["money_entries", "money_subscriptions", "money_accounts", "money_settings", "jar_goals", "jar_weeks", "jar_settings"],
  Goals: ["roadmaps", "roadmap_categories", "roadmap_nodes", "roadmap_timer_sessions"],
  Books: ["books", "book_sessions", "book_answers", "book_commits", "book_completions", "book_exams", "book_exam_answers", "book_exam_attempts"],
};

// ---- what is there ---------------------------------------------------------

const rows = {};
for (const table of Object.values(TABS).flat()) {
  // A table init-db has not made yet has nothing in it to clear.
  const [{ there }] = await sql`SELECT to_regclass(${table}) IS NOT NULL AS there`;
  if (there) rows[table] = await sql(`SELECT * FROM ${table} WHERE user_id = $1`, [userId]);
}
const all = (table) => rows[table] ?? [];
const live = (table) => all(table).filter((r) => !r.deleted_at);

// Goals is narrowed to the plans being removed; the rest is never touched.
const kept = live("roadmaps").filter((r) => !plans.includes(r.client_id));
if (rows.roadmaps) rows.roadmaps = rows.roadmaps.filter((r) => plans.includes(r.client_id));
for (const table of ["roadmap_categories", "roadmap_nodes"]) {
  if (rows[table]) rows[table] = rows[table].filter((r) => plans.includes(r.roadmap_client_id));
}
const steps = new Set(all("roadmap_nodes").map((n) => n.client_id));
if (rows.roadmap_timer_sessions) {
  rows.roadmap_timer_sessions = rows.roadmap_timer_sessions.filter((t) => steps.has(t.node_client_id));
}

const roadmaps = live("roadmaps").map((r) => r.title);
const started = all("books").filter((b) => b.status !== "unread").map((b) => b.title);
const photos = [...new Set(all("jar_goals").map((g) => g.photo_url).filter(Boolean))];
console.log(`${email}

Money   ${live("money_entries").length} entries, ${live("money_subscriptions").length} subscriptions, ${live("money_accounts").length} accounts
        ${live("jar_goals").length} Jar goals, ${photos.length} photos; budget back to the default ${DEFAULT_WEEKLY_BUDGET / 100} a week
Goals   ${roadmaps.length} plans${roadmaps.length ? ` (${roadmaps.join(", ")})` : ""}, ${live("roadmap_nodes").length} steps, ${live("roadmap_timer_sessions").length} timer sessions${kept.map((r) => `\n        kept: ${r.title} (to delete it too, add --plan ${r.client_id})`).join("")}
Books   ${all("book_sessions").length} chapters worked, ${all("book_commits").length} commitments, ${all("book_exams").length} exam results
        ${started.length} books back to unread${started.length ? ` (${started.join(", ")})` : ""}; all ${live("books").length} books stay
`);

if (!confirm) {
  console.log("Preview only, nothing changed. Add --confirm to delete.");
  process.exit(0);
}

// ---- backup ----------------------------------------------------------------

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "backups");
mkdirSync(dir, { recursive: true });
const backup = join(dir, `reset-tabs-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
writeFileSync(backup, JSON.stringify(rows, null, 2), { mode: 0o600 });
console.log(`Backup of these rows: ${backup}`);

// ---- delete ----------------------------------------------------------------

const queries = [];

/** Empties a table's rows and marks them deleted, newer than any copy the phone holds. */
const tombstone = (table, clear, only = "TRUE", params = []) => {
  if (!rows[table]) return;
  queries.push(
    sql(
      `UPDATE ${table} SET ${clear ? `${clear}, ` : ""}
         deleted_at = COALESCE(deleted_at, now()),
         updated_at = GREATEST(now(), updated_at + interval '1 second'),
         seq = nextval(pg_get_serial_sequence('${table}', 'seq'))
       WHERE user_id = $1 AND ${only}`,
      [userId, ...params],
    ),
  );
};

tombstone("money_entries", "amount_minor = 0, category = '', account = '', to_account = NULL, note = NULL");
tombstone("money_subscriptions", "name = '', amount_minor = 0, account = ''");
tombstone("money_accounts", "name = '', opening_minor = 0, cashback_percent = 0");
tombstone(
  "jar_goals",
  `name = '', price_minor = 0, link = NULL, photo_url = NULL, current_price_minor = NULL,
   notified_price_minor = NULL, price_error = NULL, claimed_at = NULL, claimed_price_minor = NULL`,
);
if (rows.money_settings) {
  queries.push(sql`
    INSERT INTO money_settings (user_id, weekly_budget_minor, monthly_budget_minor, updated_at)
    VALUES (${userId}, ${DEFAULT_WEEKLY_BUDGET}, 0, now())
    ON CONFLICT (user_id) DO UPDATE SET
      weekly_budget_minor = EXCLUDED.weekly_budget_minor,
      monthly_budget_minor = 0,
      updated_at = GREATEST(now(), money_settings.updated_at + interval '1 second')
  `);
}
if (rows.jar_weeks) {
  queries.push(sql`UPDATE jar_weeks SET limit_minor = 0 WHERE user_id = ${userId}`);
  // Weeks no device has written down yet would otherwise be filled in later,
  // at the budget of that moment. The day is this computer's, as on the phone.
  const start = all("jar_settings")[0]?.start_date;
  const now = new Date();
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
  for (const week of start ? closedWeeks(start, today) : []) {
    queries.push(sql`
      INSERT INTO jar_weeks (user_id, week_start, limit_minor) VALUES (${userId}, ${week}, 0)
      ON CONFLICT (user_id, week_start) DO NOTHING
    `);
  }
}

tombstone("roadmaps", "", "client_id = ANY($2)", [plans]);
tombstone("roadmap_categories", "", "roadmap_client_id = ANY($2)", [plans]);
// Progress goes too, or seeding the same plan again would bring it back.
tombstone(
  "roadmap_nodes",
  "started_at = NULL, done_at = NULL, done_on = NULL, done_log_line = NULL, state_updated_at = now()",
  "roadmap_client_id = ANY($2)",
  [plans],
);
tombstone("roadmap_timer_sessions", "ended_at = COALESCE(ended_at, now())", "node_client_id = ANY($2)", [[...steps]]);

// The phone reads Books straight from the website, so these can simply go.
for (const table of TABS.Books.slice(1)) {
  if (rows[table]) queries.push(sql(`DELETE FROM ${table} WHERE user_id = $1`, [userId]));
}
if (rows.books) {
  queries.push(sql`
    UPDATE books SET status = 'unread', status_updated_at = NULL, started_at = NULL, finished_at = NULL,
      notes = '', updated_at = now()
    WHERE user_id = ${userId}
  `);
}

await sql.transaction(queries);
console.log("Deleted.");

// After the rows, so a failure here cannot leave a goal pointing at no photo.
if (photos.length > 0) {
  try {
    await del(photos);
    console.log(`Deleted ${photos.length} Jar photos.`);
  } catch (e) {
    console.warn(`The Jar photos could not be deleted (${e.message}). Remove them in Vercel > Storage:\n  ${photos.join("\n  ")}`);
  }
}
console.log("Now open Anchor on your phone and let it sync.");

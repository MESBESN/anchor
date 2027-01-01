// Empties tabs for one account, once, at the merge of the rework. The other
// sections (Lessons, Review, Habits, People, Calendar, Wardrobe...) and every
// other account are left alone.
//
// Usage (from web/, with .env.local pulled):
//   npm run reset-tabs -- --user <email> --all              shows what would go
//   npm run reset-tabs -- --user <email> --all --confirm    backs up locally, then deletes
// Instead of --all, tabs can be named: --money --goals --books --ideas --work --ladders
//
//   Money:   entries, subscriptions, accounts, the budget (back to the default)
//            and the Jar, with its goals and photos.
//   Goals:   every roadmap/plan/theme, its levels and groups, steps,
//            progress, timer sessions, and the themes' books, videos,
//            questions and tests.
//   Books:   everything: books, chapters, questions, reading sessions,
//            answers, commitments, completions, exams and their attempts.
//   Ideas:   everything: ideas, videos, watches, questions, tests, answers
//            and attempts.
//   Work:    projects, work goals and daily work notes.
//   Ladders: the older goal ladders (goals, steps, criteria, stars, links).
//
// Rows a phone keeps a copy of (pulled by cursor: Money, roadmaps, themes,
// Work) are not deleted but emptied and marked as deleted, with a fresh seq:
// a row that merely vanished here would stay on the phone for good. Books,
// Ideas and Ladders are fetched whole by the phone each time, so those rows
// (and the answer/attempt logs) are deleted outright. See TOMBSTONE in
// reset-tabs-plan.mjs.
//
// The statements themselves are in reset-tabs-plan.mjs, where
// `npm run check-reset-tabs` exercises them without a real database.
// Never run this against the live database before the merge.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";
import { del } from "@vercel/blob";
import { blobsOf, localToday, pickTabs, planQueries, summarize, tablesOf, USAGE } from "./reset-tabs-plan.mjs";

const argv = process.argv.slice(2);
const confirm = argv.includes("--confirm");
const at = argv.indexOf("--user");
const email = at >= 0 ? argv[at + 1]?.trim().toLowerCase() : null;
if (!email || email.startsWith("--")) {
  console.error(`Pass --user <email>: the account whose tabs to empty.\n\n${USAGE}`);
  process.exit(1);
}
const picked = pickTabs(argv.filter((_, i) => i !== at + 1));
if (picked.error) {
  console.error(picked.error);
  process.exit(1);
}
const { tabs } = picked;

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

// ---- what is there ---------------------------------------------------------

const rows = {};
for (const table of tablesOf(tabs)) {
  // A table init-db has not made yet has nothing in it to clear.
  const [{ there }] = await sql`SELECT to_regclass(${table}) IS NOT NULL AS there`;
  if (there) rows[table] = await sql(`SELECT * FROM ${table} WHERE user_id = $1`, [userId]);
}

console.log(`${email}: ${tabs.join(", ")}\n\n${summarize(rows, tabs)}\n`);

if (!confirm) {
  console.log("Preview only, nothing changed. Add --confirm to delete.");
  process.exit(0);
}

// ---- backup ----------------------------------------------------------------
// Not wanted by the owner, but cheap: a local file, never committed (backups/
// is git-ignored), in case a tab turns out to be missed.

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "backups");
mkdirSync(dir, { recursive: true });
const backup = join(dir, `reset-tabs-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
writeFileSync(backup, JSON.stringify(rows, null, 2), { mode: 0o600 });
console.log(`Backup of these rows: ${backup}`);

// ---- delete ----------------------------------------------------------------

const planned = planQueries({ rows, userId, tabs, today: localToday() });
await sql.transaction(planned.map((p) => sql(p.text, p.params)));
console.log(`Deleted (${planned.length} statements, one transaction).`);

// After the rows, so a failure here cannot leave a row pointing at no photo.
const photos = tabs.includes("Money") ? blobsOf(rows) : [];
if (photos.length > 0) {
  try {
    await del(photos);
    console.log(`Deleted ${photos.length} Jar photos.`);
  } catch (e) {
    console.warn(`The Jar photos could not be deleted (${e.message}). Remove them in Vercel > Storage:\n  ${photos.join("\n  ")}`);
  }
}
console.log("Now open Anchor on your phone and let it sync.");

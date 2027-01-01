// Checks the merge-time wipe (reset-tabs) without a real database.
//
//   npm run check-reset-tabs
//
// Always: the flags, and the plan's statements against fixture rows.
// Optionally, the same statements against a THROWAWAY local Postgres, with
// lib/schema.sql applied and two accounts seeded in every table the wipe
// touches (plus one it must not). Pass psql connection arguments in
// RESET_TABS_TEST_PSQL; the database must be named reset_tabs_test and the
// check refuses anything else, so it cannot be pointed at the live one:
//
//   RESET_TABS_TEST_PSQL="-h /var/tmp/rtpg -p 55432 -U postgres -d reset_tabs_test" npm run check-reset-tabs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { SPECIAL, TABS, TOMBSTONE, pickTabs, planQueries, summarize, tablesOf } from "./reset-tabs-plan.mjs";

const ALL = Object.keys(TABS);

// ---- flags -----------------------------------------------------------------

assert.deepEqual(pickTabs(["--all"]).tabs, ALL);
assert.deepEqual(pickTabs(["--all", "--confirm"]).tabs, ALL);
assert.deepEqual(pickTabs(["--work", "--money"]).tabs, ["Money", "Work"]);
assert.ok(pickTabs([]).error, "no tab named must refuse, not default to something");
assert.ok(pickTabs(["--confirm"]).error);
assert.ok(pickTabs(["--plan"]).error, "an unknown flag must refuse");
assert.ok(pickTabs(["--all", "--bogus"]).error);

// ---- the plan on fixture rows ---------------------------------------------

const everyTable = tablesOf(ALL);
assert.equal(new Set(everyTable).size, everyTable.length, "a table listed under two tabs");
for (const must of ["roadmaps", "roadmap_nodes", "roadmap_timer_sessions", "books", "book_sections", "book_questions",
  "book_exam_attempts", "ideas", "idea_videos", "idea_video_watches", "idea_questions", "idea_reviews", "idea_answers",
  "idea_attempts", "projects", "work_goals", "work_notes", "goals", "goal_steps", "goal_criteria", "goal_starred",
  "goal_sources", "money_entries", "jar_goals"]) {
  assert.ok(everyTable.includes(must), `${must} is not wiped`);
}

const row = (extra = {}) => ({ id: 1, seq: 1, user_id: 7, deleted_at: null, ...extra });
const fixture = Object.fromEntries(everyTable.map((t) => [t, [row({ title: `${t} one`, name: `${t} one` })]]));
fixture.jar_settings = [row({ start_date: "2026-11-06" })];
fixture.jar_goals = [row({ photo_url: "https://blob.example/p.jpg" })];

const plan = planQueries({ rows: fixture, userId: 7, tabs: ALL, today: "2026-11-27" });
for (const p of plan) {
  assert.equal(p.params[0], 7, "every statement is for the one account");
  assert.match(p.text, /user_id = \$1|VALUES \(\$1/, `not limited to the account: ${p.text}`);
  assert.doesNotMatch(p.text, /\bDROP\b|TRUNCATE/i);
}
const touched = (verb, table) => plan.some((p) => p.text.trimStart().startsWith(verb) && p.text.includes(` ${table} `));
for (const t of everyTable) {
  if (SPECIAL.has(t)) continue; // checked below
  if (t in TOMBSTONE) {
    assert.ok(touched("UPDATE", t), `${t} is not tombstoned`);
    assert.ok(!touched("DELETE", t), `${t} is deleted, but a phone may hold a copy`);
  } else {
    assert.ok(touched("DELETE", t), `${t} is not deleted`);
  }
}
// Every table a phone pulls by cursor (SyncManager.pull) must be tombstoned.
for (const t of ["money_entries", "money_subscriptions", "money_accounts", "roadmaps", "roadmap_categories",
  "roadmap_nodes", "roadmap_timer_sessions", "projects", "work_goals", "work_notes"]) {
  assert.ok(t in TOMBSTONE, `${t} is pulled by the phone but would be deleted`);
}
assert.ok(!plan.some((p) => p.text.includes("jar_settings")), "the Jar's start day stays");
// Three closed weeks between the 6th and the 27th, each written at 0.
assert.equal(plan.filter((p) => p.text.includes("INSERT INTO jar_weeks")).length, 3);

// Only the named tabs, and only tables that exist.
const workOnly = planQueries({ rows: fixture, userId: 7, tabs: ["Work"], today: "2026-11-27" });
assert.equal(workOnly.length, 3);
assert.ok(workOnly.every((p) => /projects|work_goals|work_notes/.test(p.text)));
const noBooks = { ...fixture };
delete noBooks.book_exam_attempts;
assert.ok(!planQueries({ rows: noBooks, userId: 7, tabs: ["Books"], today: "2026-11-27" }).some((p) => p.text.includes("book_exam_attempts")));
assert.match(summarize(noBooks, ["Books"]), /not in this database yet.*book_exam_attempts/);
assert.match(summarize(fixture, ALL), /Ladders 1 ladders/);

console.log(`reset-tabs plan: ${plan.length} statements over ${everyTable.length} tables. OK`);

// ---- against a throwaway Postgres -----------------------------------------

const psqlArgs = process.env.RESET_TABS_TEST_PSQL?.trim().split(/\s+/);
if (!psqlArgs) {
  console.log("(set RESET_TABS_TEST_PSQL to also run it against a throwaway local Postgres)");
  process.exit(0);
}
const dbAt = psqlArgs.indexOf("-d");
if (dbAt < 0 || psqlArgs[dbAt + 1] !== "reset_tabs_test") {
  console.error("RESET_TABS_TEST_PSQL must name the database with -d reset_tabs_test. Refusing.");
  process.exit(1);
}
const psql = (input) =>
  execFileSync("psql", [...psqlArgs, "-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1"], {
    input: `SET client_min_messages = warning;\n${input}`,
    encoding: "utf8",
  });
const literal = (v) =>
  typeof v === "number" ? String(v)
    : Array.isArray(v) ? `ARRAY[${v.map(literal).join(",")}]::text[]`
      : `'${String(v).replace(/'/g, "''")}'`;
const render = (p) => p.text.replace(/\$(\d+)/g, (_, n) => literal(p.params[Number(n) - 1]));

psql("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
psql(readFileSync(new URL("../lib/schema.sql", import.meta.url), "utf8"));
psql(`INSERT INTO users (email) VALUES ('one@example.test'), ('two@example.test');`);
const [u1, u2] = psql("SELECT id FROM users ORDER BY id").trim().split("\n").map(Number);

// One row per account in every table, filling each required column by type.
const KEEP = "entries"; // a table the wipe must never touch
const seeded = [...everyTable, KEEP].filter((t) => psql(`SELECT to_regclass('${t}') IS NOT NULL`).trim() === "t");
const required = (t) =>
  psql(`SELECT column_name, data_type FROM information_schema.columns
        WHERE table_name = '${t}' AND is_nullable = 'NO' AND column_default IS NULL
          AND is_identity = 'NO' AND column_name <> 'user_id'`)
    .trim().split("\n").filter(Boolean).map((l) => l.split("|"));
const sample = (type, column, user) => {
  if (/int|numeric|double|real/.test(type)) return "1";
  if (type === "boolean") return "false";
  if (type === "date") return "'2026-11-06'";
  if (/timestamp/.test(type)) return "now()";
  if (/json/.test(type)) return "'{}'";
  if (type === "ARRAY") return "'{}'";
  return `'${column}-${user}'`;
};
for (const t of seeded) {
  const cols = required(t);
  for (const user of [u1, u2]) {
    const names = ["user_id", ...cols.map(([c]) => c)];
    const values = [String(user), ...cols.map(([c, type]) => sample(type, c, user))];
    psql(`INSERT INTO ${t} (${names.join(", ")}) VALUES (${values.join(", ")}) ON CONFLICT DO NOTHING;`);
  }
}
psql(`UPDATE jar_settings SET start_date = '2026-11-06'`);

const columns = (t) => psql(`SELECT column_name FROM information_schema.columns WHERE table_name = '${t}'`).trim().split("\n");
const snapshot = (t, user) => {
  const cols = columns(t);
  const seq = cols.includes("seq") ? "max(seq)" : "0";
  const dead = cols.includes("deleted_at") ? "count(*) FILTER (WHERE deleted_at IS NOT NULL)" : "0";
  const [n, s, d] = psql(`SELECT count(*), COALESCE(${seq}, 0), ${dead} FROM ${t} WHERE user_id = ${user}`).trim().split("|").map(Number);
  return { n, seq: s, dead: d };
};
const before = Object.fromEntries(seeded.map((t) => [t, { [u1]: snapshot(t, u1), [u2]: snapshot(t, u2) }]));

// The script's own reading, then its own statements, in one transaction.
const rows = {};
for (const t of tablesOf(ALL)) {
  if (!seeded.includes(t)) continue;
  rows[t] = JSON.parse(psql(`SELECT COALESCE(json_agg(x), '[]') FROM ${t} x WHERE user_id = ${u1}`));
}
const statements = planQueries({ rows, userId: u1, tabs: ALL, today: "2026-11-27" });
psql(["BEGIN;", ...statements.map((p) => `${render(p)};`), "COMMIT;"].join("\n"));

for (const t of seeded) {
  const after1 = snapshot(t, u1);
  const after2 = snapshot(t, u2);
  assert.deepEqual(after2, before[t][u2], `${t}: the other account was touched`);
  if (t === KEEP) {
    assert.deepEqual(after1, before[t][u1], `${t}: outside the wipe, but touched`);
    continue;
  }
  if (SPECIAL.has(t)) continue;
  if (t in TOMBSTONE) {
    assert.equal(after1.n, before[t][u1].n, `${t}: rows the phone holds were deleted, not tombstoned`);
    assert.equal(after1.dead, after1.n, `${t}: not every row is tombstoned`);
    assert.ok(after1.seq > before[t][u1].seq, `${t}: seq not bumped, the phone would never hear`);
  } else {
    assert.equal(after1.n, 0, `${t}: rows left behind`);
  }
}
assert.equal(psql(`SELECT count(*) FROM jar_weeks WHERE user_id = ${u1} AND limit_minor <> 0`).trim(), "0");
assert.equal(
  psql(`SELECT count(*) FROM jar_weeks WHERE user_id = ${u1} AND week_start::text IN ('2026-11-06', '2026-11-13', '2026-11-20')`).trim(),
  "3",
  "each closed week written at 0",
);
assert.equal(psql(`SELECT count(*) FROM jar_settings WHERE user_id = ${u1}`).trim(), "1", "the Jar's start day stays");

// A second run changes nothing it should not (no errors, tombstones stay).
psql(["BEGIN;", ...planQueries({ rows, userId: u1, tabs: ALL, today: "2026-11-27" }).map((p) => `${render(p)};`), "COMMIT;"].join("\n"));

console.log(`reset-tabs against a throwaway Postgres: ${seeded.length} tables, ${statements.length} statements. OK`);

// What reset-tabs removes, worked out without touching a database: which
// tables belong to which tab, what the preview says, and the exact statements
// a confirmed run sends. Kept apart from the script so check-reset-tabs can
// run the same plan against fixture rows (and, when asked, a throwaway local
// Postgres) — the script itself only reads rows and sends what this returns.

import { closedWeeks } from "../lib/jar.ts";
import { DEFAULT_WEEKLY_BUDGET } from "../lib/money.ts";

/** Every table each tab owns, in the order they are cleared. */
export const TABS = {
  Money: ["money_entries", "money_subscriptions", "money_accounts", "money_settings", "jar_goals", "jar_weeks", "jar_settings"],
  Goals: [
    "roadmaps", "roadmap_categories", "roadmap_nodes", "roadmap_timer_sessions",
    // Themes (the rework's Goals merge): a roadmap's books, videos, tests.
    "theme_items", "theme_questions", "theme_tests", "theme_test_answers", "theme_test_attempts",
  ],
  Books: [
    "books", "book_sections", "book_questions", "book_sessions", "book_answers", "book_commits",
    "book_completions", "book_exams", "book_exam_answers", "book_exam_attempts",
  ],
  Ideas: ["ideas", "idea_videos", "idea_video_watches", "idea_questions", "idea_reviews", "idea_answers", "idea_attempts"],
  Work: ["projects", "work_goals", "work_notes"],
  Ladders: ["goals", "goal_steps", "goal_criteria", "goal_starred", "goal_sources"],
};

/**
 * Tables that are tombstoned rather than deleted, with what is emptied in
 * each row. These are the ones a phone keeps copies of, pulled by seq
 * (SyncManager.pull: Money, roadmaps, Work), plus the theme tables, which
 * carry seq and deleted_at for the same purpose. A deleted row would stay on
 * the phone for good; a tombstone with a fresh seq comes down and is dropped.
 *
 * Everything else is deleted: Books, Ideas and the old ladders are fetched
 * whole by the phone each time (a missing row is gone there too), and the
 * answer/attempt logs have no seq at all.
 */
export const TOMBSTONE = {
  money_entries: "amount_minor = 0, category = '', account = '', to_account = NULL, note = NULL",
  money_subscriptions: "name = '', amount_minor = 0, account = ''",
  money_accounts: "name = '', opening_minor = 0, cashback_percent = 0",
  jar_goals: `name = '', price_minor = 0, link = NULL, photo_url = NULL, current_price_minor = NULL,
       notified_price_minor = NULL, price_error = NULL, claimed_at = NULL, claimed_price_minor = NULL`,
  roadmaps: "",
  roadmap_categories: "",
  // Progress goes too, or seeding the same plan again would bring it back.
  roadmap_nodes: "started_at = NULL, done_at = NULL, done_on = NULL, done_log_line = NULL, state_updated_at = now()",
  roadmap_timer_sessions: "ended_at = COALESCE(ended_at, now())",
  theme_items: "done_at = NULL, done_on = NULL",
  theme_questions: "",
  theme_tests: "",
  // The phone drops a deleted project's goals and notes with it, but a goal
  // or note can outlive its project on the server, so each is marked too.
  projects: "name = ''",
  work_goals: "title = ''",
  work_notes: "body = ''",
};

/** Tombstoned tables without an updated_at column. */
const NO_UPDATED_AT = new Set(["theme_tests"]);

/** Written specially (see planQueries), neither tombstoned nor deleted. */
export const SPECIAL = new Set(["money_settings", "jar_weeks", "jar_settings"]);

export const USAGE = `Usage (from web/, with .env.local pulled):
  npm run reset-tabs -- --user <email> --all              shows what would go
  npm run reset-tabs -- --user <email> --all --confirm    backs up locally, then deletes

Instead of --all, name tabs one by one: ${Object.keys(TABS).map((t) => `--${t.toLowerCase()}`).join(" ")}`;

/** The tabs named on the command line, in TABS order, or an error. */
export function pickTabs(argv) {
  const known = Object.keys(TABS);
  const flags = argv.filter((a) => a.startsWith("--") && !["--user", "--confirm", "--all"].includes(a));
  const unknown = flags.filter((f) => !known.some((t) => `--${t.toLowerCase()}` === f));
  if (unknown.length) return { error: `Unknown option ${unknown.join(", ")}.\n\n${USAGE}` };
  if (argv.includes("--all")) return { tabs: known };
  const tabs = known.filter((t) => flags.includes(`--${t.toLowerCase()}`));
  if (!tabs.length) return { error: `Name what to empty: --all, or one or more tabs.\n\n${USAGE}` };
  return { tabs };
}

export const tablesOf = (tabs) => tabs.flatMap((t) => TABS[t]);

/** Blob URLs a confirmed run deletes after the rows. */
export function blobsOf(rows) {
  return [...new Set((rows.jar_goals ?? []).map((g) => g.photo_url).filter(Boolean))];
}

/** The preview: one short block per tab, counting what is still live. */
export function summarize(rows, tabs) {
  const all = (t) => rows[t] ?? [];
  const live = (t) => all(t).filter((r) => !r.deleted_at);
  const lines = [];
  const titles = (t, key = "title") => {
    const names = live(t).map((r) => r[key]).filter(Boolean);
    return names.length ? ` (${names.join(", ")})` : "";
  };
  for (const tab of tabs) {
    switch (tab) {
      case "Money":
        lines.push(`Money   ${live("money_entries").length} entries, ${live("money_subscriptions").length} subscriptions, ${live("money_accounts").length} accounts
        ${live("jar_goals").length} Jar goals, ${blobsOf(rows).length} photos; budget back to the default ${DEFAULT_WEEKLY_BUDGET / 100} a week`);
        break;
      case "Goals":
        lines.push(`Goals   ${live("roadmaps").length} plans${titles("roadmaps")}, ${live("roadmap_categories").length} levels/groups, ${live("roadmap_nodes").length} steps, ${live("roadmap_timer_sessions").length} timer sessions
        themes: ${live("theme_items").length} books/videos, ${live("theme_questions").length} questions, ${all("theme_tests").length} tests`);
        break;
      case "Books":
        lines.push(`Books   ${live("books").length} books${titles("books")}, ${live("book_sections").length} chapters, ${live("book_questions").length} questions
        ${all("book_sessions").length} chapters worked, ${all("book_commits").length} commitments, ${all("book_exams").length} exams, ${all("book_exam_attempts").length} exam attempts`);
        break;
      case "Ideas":
        lines.push(`Ideas   ${live("ideas").length} ideas${titles("ideas")}, ${live("idea_videos").length} videos, ${live("idea_questions").length} questions
        ${all("idea_reviews").length} tests taken, ${all("idea_attempts").length} attempts`);
        break;
      case "Work":
        lines.push(`Work    ${live("projects").length} projects${titles("projects", "name")}, ${live("work_goals").length} goals, ${live("work_notes").length} notes`);
        break;
      case "Ladders":
        lines.push(`Ladders ${all("goals").length} ladders${all("goals").length ? ` (${all("goals").map((g) => g.title).join(", ")})` : ""}, ${all("goal_steps").length} steps, ${all("goal_starred").length} stars, ${all("goal_sources").length} links`);
        break;
    }
  }
  const missing = tablesOf(tabs).filter((t) => !rows[t]);
  if (missing.length) lines.push(`(not in this database yet, nothing to clear: ${missing.join(", ")})`);
  return lines.join("\n");
}

/**
 * The statements a confirmed run sends, in one transaction. Each is
 * { text, params }; $1 is always the user. Only tables present in `rows`
 * (i.e. that exist in the database) get a statement.
 */
export function planQueries({ rows, userId, tabs, today }) {
  const queries = [];
  const has = (t) => Boolean(rows[t]);
  const q = (text, params = []) => queries.push({ text, params: [userId, ...params] });

  /** Empties a table's rows and marks them deleted, newer than any copy the phone holds. */
  const tombstone = (table) => {
    if (!has(table)) return;
    const clear = TOMBSTONE[table];
    q(`UPDATE ${table} SET ${clear ? `${clear}, ` : ""}
         deleted_at = COALESCE(deleted_at, now()),${NO_UPDATED_AT.has(table) ? "" : `
         updated_at = GREATEST(now(), updated_at + interval '1 second'),`}
         seq = nextval(pg_get_serial_sequence('${table}', 'seq'))
       WHERE user_id = $1`);
  };
  const remove = (table) => {
    if (has(table)) q(`DELETE FROM ${table} WHERE user_id = $1`);
  };

  for (const tab of tabs) {
    for (const table of TABS[tab]) {
      if (SPECIAL.has(table)) continue;
      if (table in TOMBSTONE) tombstone(table);
      else remove(table);
    }
  }

  if (tabs.includes("Money")) {
    if (has("money_settings")) {
      q(
        `INSERT INTO money_settings (user_id, weekly_budget_minor, monthly_budget_minor, updated_at)
         VALUES ($1, $2, 0, now())
         ON CONFLICT (user_id) DO UPDATE SET
           weekly_budget_minor = EXCLUDED.weekly_budget_minor,
           monthly_budget_minor = 0,
           updated_at = GREATEST(now(), money_settings.updated_at + interval '1 second')`,
        [DEFAULT_WEEKLY_BUDGET],
      );
    }
    // The Jar's balance is each closed week's limit minus what was spent, so
    // with the entries gone every past week would look fully saved: each
    // closed week's limit becomes 0. The day the Jar started stays, because
    // the phone would send its own copy straight back.
    if (has("jar_weeks")) {
      q(`UPDATE jar_weeks SET limit_minor = 0 WHERE user_id = $1`);
      // Weeks no device has written down yet would otherwise be filled in
      // later, at the budget of that moment.
      const start = rows.jar_settings?.[0]?.start_date;
      // A DATE may come back as a Date at local midnight or as text.
      const startDay = start instanceof Date ? localToday(start) : start ? String(start).slice(0, 10) : null;
      for (const week of startDay ? closedWeeks(startDay, today) : []) {
        q(
          `INSERT INTO jar_weeks (user_id, week_start, limit_minor) VALUES ($1, $2, 0)
           ON CONFLICT (user_id, week_start) DO NOTHING`,
          [week],
        );
      }
    }
  }

  return queries;
}

/** Today's date on this computer, as the phone counts days. */
export function localToday(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}

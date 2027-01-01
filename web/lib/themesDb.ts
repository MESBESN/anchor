import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import type { ThemeAnswerRow, ThemeItemRow, ThemeQuestionRow, ThemeRow, ThemeTestRow, TestKind } from "@/lib/themes";

// The database half of the Goals tab's themes. lib/themes.ts is the pure half.
// Additive only: the statements below are the themes block of schema.sql,
// run once per server instance so the site never waits on init-db.

let cachedSql: NeonQueryFunction<false, false> | null = null;
function getSql(): NeonQueryFunction<false, false> {
  if (cachedSql) return cachedSql;
  const connectionString =
    process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? process.env.DATABASE_URL_UNPOOLED;
  if (!connectionString) throw new Error("DATABASE_URL (or POSTGRES_URL) is not set");
  cachedSql = neon(connectionString, { fetchOptions: { cache: "no-store" } });
  return cachedSql;
}

/** The themes block of schema.sql, statement by statement. */
export const THEME_DDL = [
  `ALTER TABLE roadmaps ADD COLUMN IF NOT EXISTS theme_status TEXT`,
  `ALTER TABLE roadmaps ADD COLUMN IF NOT EXISTS theme_color TEXT`,
  `ALTER TABLE roadmaps ADD COLUMN IF NOT EXISTS retired_at TIMESTAMPTZ`,
  `CREATE TABLE IF NOT EXISTS theme_items ( id SERIAL PRIMARY KEY, seq BIGSERIAL, user_id INTEGER NOT NULL REFERENCES users(id), client_id TEXT NOT NULL, roadmap_client_id TEXT NOT NULL, kind TEXT NOT NULL, parent_client_id TEXT, title TEXT NOT NULL, author TEXT, url TEXT, minutes NUMERIC, week INTEGER, level_id TEXT, step_client_id TEXT, position INTEGER NOT NULL DEFAULT 0, done_at TIMESTAMPTZ, done_on DATE, deleted_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now() )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS theme_items_user_client_idx ON theme_items (user_id, client_id)`,
  `CREATE INDEX IF NOT EXISTS theme_items_seq_idx ON theme_items (user_id, seq)`,
  `CREATE TABLE IF NOT EXISTS theme_questions ( id SERIAL PRIMARY KEY, seq BIGSERIAL, user_id INTEGER NOT NULL REFERENCES users(id), client_id TEXT NOT NULL, roadmap_client_id TEXT NOT NULL, target_kind TEXT NOT NULL, target_client_id TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0, stem TEXT NOT NULL, options TEXT[] NOT NULL, answer_index INTEGER NOT NULL, why TEXT, deleted_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now() )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS theme_questions_user_client_idx ON theme_questions (user_id, client_id)`,
  `CREATE INDEX IF NOT EXISTS theme_questions_seq_idx ON theme_questions (user_id, seq)`,
  `CREATE TABLE IF NOT EXISTS theme_tests ( id SERIAL PRIMARY KEY, seq BIGSERIAL, user_id INTEGER NOT NULL REFERENCES users(id), client_id TEXT NOT NULL, roadmap_client_id TEXT NOT NULL, target_kind TEXT NOT NULL, target_client_id TEXT NOT NULL, test_index INTEGER NOT NULL, score INTEGER NOT NULL, question_count INTEGER NOT NULL, completed_at TIMESTAMPTZ NOT NULL DEFAULT now(), deleted_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now() )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS theme_tests_user_client_idx ON theme_tests (user_id, client_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS theme_tests_target_index_idx ON theme_tests (user_id, target_kind, target_client_id, test_index)`,
  `CREATE INDEX IF NOT EXISTS theme_tests_seq_idx ON theme_tests (user_id, seq)`,
  `CREATE TABLE IF NOT EXISTS theme_test_answers ( id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), test_client_id TEXT NOT NULL, target_client_id TEXT NOT NULL, question_client_id TEXT NOT NULL, test_index INTEGER NOT NULL, correct BOOLEAN NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now() )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS theme_test_answers_idx ON theme_test_answers (user_id, test_client_id, question_client_id)`,
  `CREATE TABLE IF NOT EXISTS theme_test_attempts ( id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), review_client_id TEXT NOT NULL, target_kind TEXT NOT NULL, target_client_id TEXT NOT NULL, question_client_id TEXT NOT NULL, chosen_index INTEGER NOT NULL, correct BOOLEAN NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now() )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS theme_test_attempts_idx ON theme_test_attempts (user_id, review_client_id, question_client_id)`,
];

let themeTables: Promise<void> | null = null;

export function ensureThemeTables(): Promise<void> {
  themeTables ??= (async () => {
    const sql = getSql();
    for (const statement of THEME_DDL) await sql(statement);
  })().catch((e) => {
    themeTables = null;
    throw e;
  });
  return themeTables;
}

export type ThemeData = {
  rows: ThemeRow[];
  items: ThemeItemRow[];
  questions: ThemeQuestionRow[];
  tests: ThemeTestRow[];
};

export async function loadThemeData(userId: number): Promise<ThemeData> {
  await ensureThemeTables();
  const sql = getSql();
  const [rows, items, questions, tests] = await Promise.all([
    sql`SELECT client_id, theme_status, theme_color, retired_at, created_at FROM roadmaps
        WHERE user_id = ${userId} AND deleted_at IS NULL ORDER BY created_at`,
    sql`SELECT * FROM theme_items WHERE user_id = ${userId} AND deleted_at IS NULL ORDER BY position`,
    sql`SELECT client_id, roadmap_client_id, target_kind, target_client_id, position, stem, options,
               answer_index, why, deleted_at
        FROM theme_questions WHERE user_id = ${userId} AND deleted_at IS NULL ORDER BY position`,
    sql`SELECT * FROM theme_tests WHERE user_id = ${userId} AND deleted_at IS NULL ORDER BY completed_at`,
  ]);
  return {
    rows: rows.map((r) => ({ ...r, created_at: new Date(r.created_at).toISOString() })) as ThemeRow[],
    items: items as ThemeItemRow[],
    questions: questions as ThemeQuestionRow[],
    tests: tests.map((t) => ({ ...t, completed_at: new Date(t.completed_at).toISOString() })) as ThemeTestRow[],
  };
}

/** Active or retired. The limit is checked by the caller, from the same rows. */
export async function setThemeStatus(userId: number, clientId: string, status: "active" | "retired"): Promise<void> {
  await ensureThemeTables();
  const sql = getSql();
  await sql`
    UPDATE roadmaps
    SET theme_status = ${status},
        retired_at = CASE WHEN ${status} = 'retired' THEN COALESCE(retired_at, now()) ELSE NULL END,
        updated_at = now(),
        seq = nextval(pg_get_serial_sequence('roadmaps', 'seq'))
    WHERE user_id = ${userId} AND client_id = ${clientId} AND deleted_at IS NULL
  `;
}

export async function setThemeColor(userId: number, clientId: string, color: string): Promise<void> {
  await ensureThemeTables();
  const sql = getSql();
  await sql`
    UPDATE roadmaps
    SET theme_color = ${color}, updated_at = now(),
        seq = nextval(pg_get_serial_sequence('roadmaps', 'seq'))
    WHERE user_id = ${userId} AND client_id = ${clientId} AND deleted_at IS NULL
  `;
}

/** Marks a book, chapter or video done (with the day it was done on) or not. */
export async function setThemeItemDone(
  userId: number,
  clientId: string,
  doneOn: string | null,
): Promise<ThemeItemRow | null> {
  await ensureThemeTables();
  const sql = getSql();
  const rows = await sql`
    UPDATE theme_items
    SET done_at = CASE WHEN ${doneOn}::date IS NULL THEN NULL ELSE COALESCE(done_at, now()) END,
        done_on = ${doneOn}::date,
        updated_at = now(),
        seq = nextval(pg_get_serial_sequence('theme_items', 'seq'))
    WHERE user_id = ${userId} AND client_id = ${clientId} AND deleted_at IS NULL
    RETURNING *
  `;
  return (rows[0] as ThemeItemRow) ?? null;
}

export async function themeItemsAfterSeq(userId: number, seq: number): Promise<(ThemeItemRow & { seq: number })[]> {
  await ensureThemeTables();
  const sql = getSql();
  const rows = await sql`SELECT * FROM theme_items WHERE user_id = ${userId} AND seq > ${seq} ORDER BY seq ASC`;
  return rows as (ThemeItemRow & { seq: number })[];
}

export async function themeQuestionsAfterSeq(userId: number, seq: number): Promise<(ThemeQuestionRow & { seq: number })[]> {
  await ensureThemeTables();
  const sql = getSql();
  const rows = await sql`SELECT * FROM theme_questions WHERE user_id = ${userId} AND seq > ${seq} ORDER BY seq ASC`;
  return rows as (ThemeQuestionRow & { seq: number })[];
}

export async function themeTestsAfterSeq(userId: number, seq: number): Promise<(ThemeTestRow & { seq: number })[]> {
  await ensureThemeTables();
  const sql = getSql();
  const rows = await sql`SELECT * FROM theme_tests WHERE user_id = ${userId} AND seq > ${seq} ORDER BY seq ASC`;
  return rows as (ThemeTestRow & { seq: number })[];
}

// ---- tests ---------------------------------------------------------------------

export async function listTargetQuestions(userId: number, kind: TestKind, target: string): Promise<ThemeQuestionRow[]> {
  await ensureThemeTables();
  const sql = getSql();
  const rows = await sql`
    SELECT client_id, roadmap_client_id, target_kind, target_client_id, position, stem, options, answer_index, why, deleted_at
    FROM theme_questions
    WHERE user_id = ${userId} AND target_kind = ${kind} AND target_client_id = ${target} AND deleted_at IS NULL
    ORDER BY position
  `;
  return rows as ThemeQuestionRow[];
}

export async function listTargetTests(userId: number, kind: TestKind, target: string): Promise<ThemeTestRow[]> {
  await ensureThemeTables();
  const sql = getSql();
  const rows = await sql`
    SELECT * FROM theme_tests
    WHERE user_id = ${userId} AND target_kind = ${kind} AND target_client_id = ${target} AND deleted_at IS NULL
    ORDER BY test_index
  `;
  return rows.map((t) => ({ ...t, completed_at: new Date(t.completed_at).toISOString() })) as ThemeTestRow[];
}

export async function listTargetAnswers(userId: number, target: string): Promise<ThemeAnswerRow[]> {
  await ensureThemeTables();
  const sql = getSql();
  const rows = await sql`
    SELECT target_client_id, question_client_id, test_index, correct FROM theme_test_answers
    WHERE user_id = ${userId} AND target_client_id = ${target}
  `;
  return rows as ThemeAnswerRow[];
}

export type ThemeAttemptRow = { question_client_id: string; chosen_index: number; correct: boolean };

/** The first tap on a question is the one that counts. */
export async function recordThemeAttempt(params: {
  userId: number;
  reviewClientId: string;
  kind: TestKind;
  target: string;
  questionClientId: string;
  chosenIndex: number;
  correct: boolean;
}): Promise<ThemeAttemptRow> {
  await ensureThemeTables();
  const sql = getSql();
  const p = params;
  await sql`
    INSERT INTO theme_test_attempts
      (user_id, review_client_id, target_kind, target_client_id, question_client_id, chosen_index, correct)
    VALUES (${p.userId}, ${p.reviewClientId}, ${p.kind}, ${p.target}, ${p.questionClientId}, ${p.chosenIndex}, ${p.correct})
    ON CONFLICT (user_id, review_client_id, question_client_id) DO NOTHING
  `;
  const rows = await sql`
    SELECT question_client_id, chosen_index, correct FROM theme_test_attempts
    WHERE user_id = ${p.userId} AND review_client_id = ${p.reviewClientId} AND question_client_id = ${p.questionClientId}
  `;
  return rows[0] as ThemeAttemptRow;
}

export async function listThemeAttempts(userId: number, reviewClientId: string): Promise<ThemeAttemptRow[]> {
  await ensureThemeTables();
  const sql = getSql();
  const rows = await sql`
    SELECT question_client_id, chosen_index, correct FROM theme_test_attempts
    WHERE user_id = ${userId} AND review_client_id = ${reviewClientId}
  `;
  return rows as ThemeAttemptRow[];
}

/** Files a sitting once; a retry with the same id changes nothing. */
export async function recordThemeTest(params: {
  userId: number;
  reviewClientId: string;
  roadmapClientId: string;
  kind: TestKind;
  target: string;
  testIndex: number;
  score: number;
  questionCount: number;
  answers: { questionClientId: string; correct: boolean }[];
  completedAt?: string;
}): Promise<void> {
  await ensureThemeTables();
  const sql = getSql();
  const p = params;
  await sql`
    INSERT INTO theme_tests
      (user_id, client_id, roadmap_client_id, target_kind, target_client_id, test_index, score, question_count, completed_at)
    VALUES (${p.userId}, ${p.reviewClientId}, ${p.roadmapClientId}, ${p.kind}, ${p.target}, ${p.testIndex}, ${p.score},
            ${p.questionCount}, ${p.completedAt ?? new Date().toISOString()})
    ON CONFLICT DO NOTHING
  `;
  for (const a of p.answers) {
    await sql`
      INSERT INTO theme_test_answers (user_id, test_client_id, target_client_id, question_client_id, test_index, correct)
      VALUES (${p.userId}, ${p.reviewClientId}, ${p.target}, ${a.questionClientId}, ${p.testIndex}, ${a.correct})
      ON CONFLICT DO NOTHING
    `;
  }
}

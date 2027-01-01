import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { completionsForDate, listHabitVersions, listHabits } from "@/lib/db";
import { buildHabitViews, toIsoDay } from "@/lib/habits";
import { isDone, isRoutineItemKind, leafDone, leaves, isRoutineTime, type RoutineItemKind, type RoutineTime, type RoutineWorld } from "@/lib/routines";

// Routines, their lines, and per-day checks (a step ticked, a routine done).
// Synced with the phone like habits: client_id is the shared identity, seq is
// bumped on every server write so the phone pulls by cursor, removal is a
// tombstone (deleted_at). Edits settle by last-write-wins on updated_at.
//
// Its own file and its own tables, created on first use, so the live site
// never depends on init-db and the shared db.ts stays small.

let cachedSql: NeonQueryFunction<false, false> | null = null;

function getSql(): NeonQueryFunction<false, false> {
  if (cachedSql) return cachedSql;
  const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? process.env.DATABASE_URL_UNPOOLED;
  if (!url) throw new Error("DATABASE_URL (or POSTGRES_URL) is not set");
  cachedSql = neon(url, { fetchOptions: { cache: "no-store" } });
  return cachedSql;
}

let ready: Promise<void> | null = null;

/** Additive only: CREATE … IF NOT EXISTS, once per server instance, reset on error. */
export function ensureRoutineTables(): Promise<void> {
  ready ??= (async () => {
    const sql = getSql();
    await sql`
      CREATE TABLE IF NOT EXISTS routines (
        id SERIAL PRIMARY KEY,
        seq BIGSERIAL,
        user_id INTEGER NOT NULL REFERENCES users(id),
        client_id TEXT NOT NULL,
        name TEXT NOT NULL,
        time_of_day TEXT NOT NULL DEFAULT 'any',
        remind_at TEXT,
        position INTEGER NOT NULL DEFAULT 0,
        archived_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        deleted_at TIMESTAMPTZ
      )
    `;
    // Server-only: where the reminder's clock is read, and the last day it went out.
    await sql`ALTER TABLE routines ADD COLUMN IF NOT EXISTS tz TEXT`;
    await sql`ALTER TABLE routines ADD COLUMN IF NOT EXISTS last_reminded_on DATE`;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS routines_user_client_idx ON routines (user_id, client_id)`;
    await sql`CREATE INDEX IF NOT EXISTS routines_user_seq_idx ON routines (user_id, seq)`;
    await sql`
      CREATE TABLE IF NOT EXISTS routine_items (
        id SERIAL PRIMARY KEY,
        seq BIGSERIAL,
        user_id INTEGER NOT NULL REFERENCES users(id),
        client_id TEXT NOT NULL,
        routine_client_id TEXT NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        kind TEXT NOT NULL,
        title TEXT,
        habit_client_id TEXT,
        child_routine_client_id TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        deleted_at TIMESTAMPTZ
      )
    `;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS routine_items_user_client_idx ON routine_items (user_id, client_id)`;
    await sql`CREATE INDEX IF NOT EXISTS routine_items_user_seq_idx ON routine_items (user_id, seq)`;
    await sql`
      CREATE TABLE IF NOT EXISTS routine_checks (
        id SERIAL PRIMARY KEY,
        seq BIGSERIAL,
        user_id INTEGER NOT NULL REFERENCES users(id),
        client_id TEXT NOT NULL,
        target_client_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        local_date DATE NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        deleted_at TIMESTAMPTZ
      )
    `;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS routine_checks_user_target_day_idx ON routine_checks (user_id, target_client_id, local_date)`;
    await sql`CREATE INDEX IF NOT EXISTS routine_checks_user_seq_idx ON routine_checks (user_id, seq)`;
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

// ---- shapes -------------------------------------------------------------------

export type Routine = {
  client_id: string;
  name: string;
  time_of_day: RoutineTime;
  remind_at: string | null;
  position: number;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  seq: number;
};

export type RoutineItem = {
  client_id: string;
  routine_client_id: string;
  position: number;
  kind: RoutineItemKind;
  title: string | null;
  habit_client_id: string | null;
  child_routine_client_id: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  seq: number;
};

export type RoutineCheck = {
  client_id: string;
  target_client_id: string;
  kind: "step" | "routine";
  local_date: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  seq: number;
};

function iso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "string" && v) {
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return new Date().toISOString();
}

function isoOrNull(v: unknown): string | null {
  return v === null || v === undefined || v === "" ? null : iso(v);
}

function mapRoutine(r: Record<string, unknown>): Routine {
  return {
    client_id: String(r.client_id),
    name: String(r.name ?? ""),
    time_of_day: isRoutineTime(r.time_of_day) ? r.time_of_day : "any",
    remind_at: typeof r.remind_at === "string" ? r.remind_at : null,
    position: Number(r.position ?? 0),
    archived_at: isoOrNull(r.archived_at),
    created_at: iso(r.created_at),
    updated_at: iso(r.updated_at),
    deleted_at: isoOrNull(r.deleted_at),
    seq: Number(r.seq ?? 0),
  };
}

function mapItem(r: Record<string, unknown>): RoutineItem {
  return {
    client_id: String(r.client_id),
    routine_client_id: String(r.routine_client_id),
    position: Number(r.position ?? 0),
    kind: isRoutineItemKind(r.kind) ? r.kind : "step",
    title: typeof r.title === "string" ? r.title : null,
    habit_client_id: typeof r.habit_client_id === "string" ? r.habit_client_id : null,
    child_routine_client_id: typeof r.child_routine_client_id === "string" ? r.child_routine_client_id : null,
    created_at: iso(r.created_at),
    updated_at: iso(r.updated_at),
    deleted_at: isoOrNull(r.deleted_at),
    seq: Number(r.seq ?? 0),
  };
}

function mapCheck(r: Record<string, unknown>): RoutineCheck {
  return {
    client_id: String(r.client_id),
    target_client_id: String(r.target_client_id),
    kind: r.kind === "routine" ? "routine" : "step",
    local_date: toIsoDay(r.local_date),
    created_at: iso(r.created_at),
    updated_at: iso(r.updated_at),
    deleted_at: isoOrNull(r.deleted_at),
    seq: Number(r.seq ?? 0),
  };
}

// ---- writes (last write wins, every change a new seq) ---------------------------

export type RoutineInput = {
  clientId: string;
  name: string;
  timeOfDay: RoutineTime;
  remindAt: string | null;
  position: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  tz?: string | null;
};

export async function upsertRoutine(userId: number, r: RoutineInput): Promise<void> {
  await ensureRoutineTables();
  const sql = getSql();
  await sql`
    INSERT INTO routines (user_id, client_id, name, time_of_day, remind_at, position, archived_at, created_at, updated_at, deleted_at, tz)
    VALUES (${userId}, ${r.clientId}, ${r.name}, ${r.timeOfDay}, ${r.remindAt}, ${r.position}, ${r.archivedAt},
            ${r.createdAt}, ${r.updatedAt}, ${r.deletedAt}, ${r.tz ?? null})
    ON CONFLICT (user_id, client_id) DO UPDATE SET
      name = EXCLUDED.name, time_of_day = EXCLUDED.time_of_day, remind_at = EXCLUDED.remind_at,
      position = EXCLUDED.position, archived_at = EXCLUDED.archived_at, updated_at = EXCLUDED.updated_at,
      deleted_at = EXCLUDED.deleted_at, tz = COALESCE(EXCLUDED.tz, routines.tz),
      seq = nextval(pg_get_serial_sequence('routines', 'seq'))
    WHERE routines.updated_at < EXCLUDED.updated_at
  `;
}

export type RoutineItemInput = {
  clientId: string;
  routineClientId: string;
  position: number;
  kind: RoutineItemKind;
  title: string | null;
  habitClientId: string | null;
  childRoutineClientId: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};

export async function upsertRoutineItem(userId: number, i: RoutineItemInput): Promise<void> {
  await ensureRoutineTables();
  const sql = getSql();
  await sql`
    INSERT INTO routine_items (user_id, client_id, routine_client_id, position, kind, title, habit_client_id, child_routine_client_id, created_at, updated_at, deleted_at)
    VALUES (${userId}, ${i.clientId}, ${i.routineClientId}, ${i.position}, ${i.kind}, ${i.title}, ${i.habitClientId},
            ${i.childRoutineClientId}, ${i.createdAt}, ${i.updatedAt}, ${i.deletedAt})
    ON CONFLICT (user_id, client_id) DO UPDATE SET
      position = EXCLUDED.position, title = EXCLUDED.title, updated_at = EXCLUDED.updated_at,
      deleted_at = EXCLUDED.deleted_at,
      seq = nextval(pg_get_serial_sequence('routine_items', 'seq'))
    WHERE routine_items.updated_at < EXCLUDED.updated_at
  `;
}

export type RoutineCheckInput = {
  clientId: string;
  targetClientId: string;
  kind: "step" | "routine";
  localDate: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};

/** Keyed on (target, day), not the row's own id: two devices ticking the same step share one record. */
export async function upsertRoutineCheck(userId: number, c: RoutineCheckInput): Promise<void> {
  await ensureRoutineTables();
  const sql = getSql();
  await sql`
    INSERT INTO routine_checks (user_id, client_id, target_client_id, kind, local_date, created_at, updated_at, deleted_at)
    VALUES (${userId}, ${c.clientId}, ${c.targetClientId}, ${c.kind}, ${c.localDate}, ${c.createdAt}, ${c.updatedAt}, ${c.deletedAt})
    ON CONFLICT (user_id, target_client_id, local_date) DO UPDATE SET
      deleted_at = EXCLUDED.deleted_at, updated_at = EXCLUDED.updated_at,
      seq = nextval(pg_get_serial_sequence('routine_checks', 'seq'))
    WHERE routine_checks.updated_at < EXCLUDED.updated_at
      AND routine_checks.deleted_at IS DISTINCT FROM EXCLUDED.deleted_at
  `;
}

// ---- reads ----------------------------------------------------------------------

export async function listRoutines(userId: number): Promise<Routine[]> {
  await ensureRoutineTables();
  const rows = await getSql()`
    SELECT * FROM routines WHERE user_id = ${userId} AND deleted_at IS NULL ORDER BY position, created_at
  `;
  return rows.map(mapRoutine);
}

export async function listRoutineItems(userId: number): Promise<RoutineItem[]> {
  await ensureRoutineTables();
  const rows = await getSql()`
    SELECT * FROM routine_items WHERE user_id = ${userId} AND deleted_at IS NULL ORDER BY position, created_at
  `;
  return rows.map(mapItem);
}

export async function listRoutineChecks(userId: number): Promise<RoutineCheck[]> {
  await ensureRoutineTables();
  const rows = await getSql()`
    SELECT * FROM routine_checks WHERE user_id = ${userId} AND deleted_at IS NULL ORDER BY local_date
  `;
  return rows.map(mapCheck);
}

export async function getRoutine(userId: number, clientId: string): Promise<Routine | null> {
  await ensureRoutineTables();
  const rows = await getSql()`SELECT * FROM routines WHERE user_id = ${userId} AND client_id = ${clientId} LIMIT 1`;
  return rows[0] ? mapRoutine(rows[0]) : null;
}

export async function getRoutineItem(userId: number, clientId: string): Promise<RoutineItem | null> {
  await ensureRoutineTables();
  const rows = await getSql()`SELECT * FROM routine_items WHERE user_id = ${userId} AND client_id = ${clientId} LIMIT 1`;
  return rows[0] ? mapItem(rows[0]) : null;
}

export type RoutineCursors = { routines: number; items: number; checks: number };
export const PULL_LIMIT = 500;

/** Everything changed since the phone's cursors, tombstones included. */
export async function routineChangesAfter(userId: number, cursors: RoutineCursors) {
  await ensureRoutineTables();
  const sql = getSql();
  const [routines, items, checks] = await Promise.all([
    sql`SELECT * FROM routines WHERE user_id = ${userId} AND seq > ${cursors.routines} ORDER BY seq LIMIT ${PULL_LIMIT}`,
    sql`SELECT * FROM routine_items WHERE user_id = ${userId} AND seq > ${cursors.items} ORDER BY seq LIMIT ${PULL_LIMIT}`,
    sql`SELECT * FROM routine_checks WHERE user_id = ${userId} AND seq > ${cursors.checks} ORDER BY seq LIMIT ${PULL_LIMIT}`,
  ]);
  return {
    routines: routines.map(mapRoutine),
    items: items.map(mapItem),
    checks: checks.map(mapCheck),
  };
}

// ---- the world the rules read ------------------------------------------------------

/**
 * The routine rules' view of one day. Habit days hold only [date]: whether
 * each habit counts as done on it (a goal habit only at its daily amount).
 */
export async function routineWorld(userId: number, date: string, data?: {
  routines: Routine[];
  items: RoutineItem[];
  checks: RoutineCheck[];
}): Promise<{
  world: RoutineWorld;
  routines: Routine[];
  items: RoutineItem[];
  checks: RoutineCheck[];
  habitTitles: Record<string, string>;
}> {
  const [routines, items, checks, habits, versions, completions] = await Promise.all([
    data?.routines ?? listRoutines(userId),
    data?.items ?? listRoutineItems(userId),
    data?.checks ?? listRoutineChecks(userId),
    listHabits(userId),
    listHabitVersions(userId),
    completionsForDate(userId, date),
  ]);
  const views = buildHabitViews({ habits, versions, completions });
  const stepDays: Record<string, string[]> = {};
  for (const c of checks) (stepDays[c.target_client_id] ??= []).push(c.local_date);
  const world: RoutineWorld = {
    routines: Object.fromEntries(
      routines.map((r) => [
        r.client_id,
        {
          id: r.client_id,
          archived: r.archived_at !== null,
          lines: items
            .filter((i) => i.routine_client_id === r.client_id)
            .map((i) => ({ id: i.client_id, kind: i.kind, habitId: i.habit_client_id, childId: i.child_routine_client_id })),
        },
      ]),
    ),
    stepDays,
    habitDays: Object.fromEntries(views.filter((v) => v.done).map((v) => [v.clientId, [date]])),
    activeHabits: views.filter((v) => !v.archived).map((v) => v.clientId),
  };
  const habitTitles = Object.fromEntries(views.map((v) => [v.clientId, v.title]));
  return { world, routines, items, checks, habitTitles };
}

/**
 * Writes down, for [date], which routines are done: after any tick on the
 * website, so a routine's streak keeps what was true on the day.
 */
export async function recomputeRoutineChecks(userId: number, date: string): Promise<void> {
  const { world, routines, checks } = await routineWorld(userId, date);
  const now = new Date().toISOString();
  for (const r of routines) {
    const done = isDone(world, r.client_id, date);
    const recorded = checks.some((c) => c.target_client_id === r.client_id && c.local_date === date);
    if (done === recorded) continue;
    await upsertRoutineCheck(userId, {
      clientId: crypto.randomUUID(),
      targetClientId: r.client_id,
      kind: "routine",
      localDate: date,
      createdAt: now,
      updatedAt: now,
      deletedAt: done ? null : now,
    });
  }
}

// ---- reminders -------------------------------------------------------------------

export type RoutineReminderRow = Routine & { user_id: number; tz: string | null; last_reminded_on: string | null };

export async function routinesWithReminders(): Promise<RoutineReminderRow[]> {
  await ensureRoutineTables();
  const rows = await getSql()`
    SELECT * FROM routines WHERE deleted_at IS NULL AND archived_at IS NULL AND remind_at IS NOT NULL
  `;
  return rows.map((r) => ({
    ...mapRoutine(r),
    user_id: Number(r.user_id),
    tz: typeof r.tz === "string" ? r.tz : null,
    last_reminded_on: r.last_reminded_on ? toIsoDay(r.last_reminded_on) : null,
  }));
}

/** Server-only bookkeeping: no seq bump, the phone has no use for it. */
export async function markRoutineReminded(userId: number, clientId: string, date: string): Promise<void> {
  await getSql()`
    UPDATE routines SET last_reminded_on = ${date} WHERE user_id = ${userId} AND client_id = ${clientId}
  `;
}

/** Per routine, on [date]: done, how many things in all, and the titles still to tick. */
export async function routineProgress(userId: number, date: string) {
  const { world, routines, items, habitTitles } = await routineWorld(userId, date);
  const stepTitle = new Map(items.map((i) => [i.client_id, i.title ?? ""]));
  return new Map(
    routines.map((r) => {
      const all = leaves(world, r.client_id);
      const left = all.filter((l) => !leafDone(world, l, date));
      return [
        r.client_id,
        {
          done: all.length > 0 && left.length === 0,
          total: all.length,
          leftTitles: left.map((l) => (l.kind === "habit" ? habitTitles[l.id] ?? "" : stepTitle.get(l.id) ?? "")),
        },
      ];
    }),
  );
}

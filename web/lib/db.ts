import { neon } from "@neondatabase/serverless";
import { shiftLevels, type RoadmapLevel } from "@/lib/roadmapLevels";

const connectionString =
  process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? process.env.DATABASE_URL_UNPOOLED;

if (!connectionString) {
  throw new Error("DATABASE_URL (or POSTGRES_URL) is not set");
}

// Next.js patches the global `fetch` in Server Components and caches it by
// default; the Neon driver is HTTP-based under the hood, so without this it
// silently served stale (sometimes empty) results on the browse page while
// route handlers happened to stay fresh. Force every query to bypass that.
const sql = neon(connectionString, { fetchOptions: { cache: "no-store" } });

// ---- users -----------------------------------------------------------

export type UserRow = {
  id: number;
  email: string;
  email_verified: boolean;
  profile_picture_url: string | null;
  created_at: string;
};

export async function getUserById(id: number): Promise<UserRow | null> {
  const rows = await sql`SELECT * FROM users WHERE id = ${id}`;
  return (rows[0] as UserRow) ?? null;
}

/**
 * Deletes a user and everything they made, for good: every row in every table
 * that carries their user_id, the login codes sent to their email, and the
 * user row itself, in one transaction. Returns the uploaded files (profile
 * picture, people's photos, the Jar's goal photos) for the caller to delete from blob storage.
 *
 * The tables are read from the schema rather than listed here, so a table
 * added later is covered without anyone remembering to add it. Shared content
 * (the ideas, books and videos everyone reads) has no user_id and is untouched.
 */
export async function deleteUserAndData(userId: number): Promise<string[]> {
  const user = await getUserById(userId);
  if (!user) return [];
  const photos = await sql`SELECT photo_url FROM people WHERE user_id = ${userId} AND photo_url IS NOT NULL`;
  // jar_goals exists only once init-db has run since the Jar shipped; until
  // then there are no goal photos to find, and deletion must still work.
  const [{ jar }] = await sql`SELECT to_regclass('jar_goals') IS NOT NULL AS jar`;
  if (jar) photos.push(...(await sql`SELECT photo_url FROM jar_goals WHERE user_id = ${userId} AND photo_url IS NOT NULL`));
  const tables = await sql`
    SELECT DISTINCT table_name FROM information_schema.columns
    WHERE table_schema = current_schema() AND column_name = 'user_id' AND table_name <> 'users'
  `;
  await sql.transaction([
    ...tables.map((t) => sql(`DELETE FROM "${String(t.table_name).replace(/"/g, '""')}" WHERE user_id = $1`, [userId])),
    sql`DELETE FROM verification_codes WHERE email = ${user.email}`,
    sql`DELETE FROM users WHERE id = ${userId}`,
  ]);
  return [user.profile_picture_url, ...photos.map((r) => r.photo_url as string)].filter((u): u is string => Boolean(u));
}

export async function getOrCreateUserByEmail(email: string): Promise<UserRow> {
  const normalized = email.trim().toLowerCase();
  const existing = await sql`SELECT * FROM users WHERE email = ${normalized}`;
  if (existing[0]) return existing[0] as UserRow;

  const rows = await sql`
    INSERT INTO users (email) VALUES (${normalized})
    ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email
    RETURNING *
  `;
  return rows[0] as UserRow;
}

export async function markEmailVerified(userId: number): Promise<void> {
  await sql`UPDATE users SET email_verified = TRUE WHERE id = ${userId}`;
}

export async function setProfilePicture(userId: number, url: string | null): Promise<void> {
  await sql`UPDATE users SET profile_picture_url = ${url} WHERE id = ${userId}`;
}

// ---- verification codes ------------------------------------------------

export async function createVerificationCode(params: {
  email: string;
  codeHash: string;
  expiresAt: Date;
}): Promise<void> {
  await sql`
    INSERT INTO verification_codes (email, code_hash, expires_at)
    VALUES (${params.email.trim().toLowerCase()}, ${params.codeHash}, ${params.expiresAt.toISOString()})
  `;
}

export async function countRecentCodeRequests(email: string, sinceMs: number): Promise<number> {
  const since = new Date(Date.now() - sinceMs).toISOString();
  const rows = await sql`
    SELECT COUNT(*) AS count FROM verification_codes
    WHERE email = ${email.trim().toLowerCase()} AND created_at > ${since}
  `;
  return Number(rows[0]?.count ?? 0);
}

export type VerificationCodeRow = {
  id: number;
  email: string;
  code_hash: string;
  expires_at: string;
  attempts: number;
  consumed: boolean;
  created_at: string;
};

/** Most recent, still-usable (not consumed, not expired) code for an email. */
export async function latestActiveCode(email: string): Promise<VerificationCodeRow | null> {
  const rows = await sql`
    SELECT * FROM verification_codes
    WHERE email = ${email.trim().toLowerCase()} AND consumed = FALSE AND expires_at > now()
    ORDER BY created_at DESC
    LIMIT 1
  `;
  return (rows[0] as VerificationCodeRow) ?? null;
}

export async function incrementCodeAttempts(id: number): Promise<void> {
  await sql`UPDATE verification_codes SET attempts = attempts + 1 WHERE id = ${id}`;
}

export async function consumeCode(id: number): Promise<void> {
  await sql`UPDATE verification_codes SET consumed = TRUE WHERE id = ${id}`;
}

// ---- entries -----------------------------------------------------------

export type EntryRow = {
  id: number;
  seq: number;
  client_id: string;
  lesson: string;
  quote: string;
  author: string | null;
  happened: string | null;
  felt: string | null;
  retired: boolean;
  retired_at: string | null;
  retirement_note: string | null;
  origin: string;
  source: string;
  source_note: string | null;
  precedent: string | null;
  cue: string | null;
  response: string | null;
  /** Null while the entry is still a candidate: captured, not yet in the queue. */
  committed_at: string | null;
  created_at: string;
  user_id: number;
  // The photo, once one is attached (see ensureEntryPhotoColumns). Absent on a
  // database the columns have not reached yet, hence optional.
  photo_path?: string | null;
  photo_thumb_path?: string | null;
  photo_width?: number | null;
  photo_height?: number | null;
  /** JSON array of "#rrggbb": dominant, vibrant, muted, dark, light. */
  photo_palette?: string | null;
  photo_updated_at?: string | null;
};

export type ReviewRow = {
  id: number;
  seq: number;
  client_id: string;
  entry_client_id: string;
  appearance_index: number;
  rating: number;
  /** True only when the situation arose and the lesson met it. Null = not asked. */
  fired: boolean | null;
  origin: string;
  created_at: string;
  user_id: number;
};

/**
 * Committed entries only — everything the app means by "an entry".
 *
 * A candidate is a Books extract not yet committed, and every caller of this
 * wants committed lessons: the browse page, the stats, the habits that hang
 * off a lesson, the review that has to find the announced one. Filtering here
 * rather than at each call site means a new page cannot show candidates by
 * accident.
 *
 * Sync deliberately does not go through this: entriesAfterSeq returns
 * candidates too, because the phone has to hear about them.
 */
export async function listEntries(userId: number): Promise<EntryRow[]> {
  await ensureEntryPhotoColumns().catch(() => undefined);
  const rows = await sql`
    SELECT * FROM entries
    WHERE user_id = ${userId} AND committed_at IS NOT NULL
    ORDER BY created_at DESC
  `;
  return rows as EntryRow[];
}

// Every lookup below is scoped by user_id, and (user_id, client_id) is what
// uniqueness means now — so a client_id guessed or reused by another account
// can never reach across the boundary.
export async function insertEntry(entry: {
  userId: number;
  clientId: string;
  lesson: string;
  quote: string;
  author?: string | null;
  happened?: string | null;
  felt?: string | null;
  origin: string;
  source?: string;
  sourceNote?: string | null;
  precedent?: string | null;
  cue?: string | null;
  response?: string | null;
  /**
   * Omit to commit as written, which is what a lived lesson always does — the
   * mistake already happened, there is nothing left to work out. Pass null to
   * capture it as a candidate instead.
   */
  committedAt?: string | null;
  createdAt?: string;
}): Promise<EntryRow> {
  const createdAt = entry.createdAt ?? new Date().toISOString();
  const committedAt = entry.committedAt === undefined ? createdAt : entry.committedAt;
  const rows = await sql`
    INSERT INTO entries (
      user_id, client_id, lesson, quote, author, happened, felt, origin,
      source, source_note, precedent, cue, response, committed_at, created_at
    )
    VALUES (
      ${entry.userId}, ${entry.clientId}, ${entry.lesson}, ${entry.quote},
      ${entry.author ?? null}, ${entry.happened ?? null}, ${entry.felt ?? null},
      ${entry.origin}, ${entry.source ?? "lived"}, ${entry.sourceNote ?? null},
      ${entry.precedent ?? null}, ${entry.cue ?? null}, ${entry.response ?? null},
      ${committedAt}, ${createdAt}
    )
    ON CONFLICT (user_id, client_id) DO NOTHING
    RETURNING *
  `;
  if (rows[0]) return rows[0] as EntryRow;
  const existing = await sql`
    SELECT * FROM entries WHERE user_id = ${entry.userId} AND client_id = ${entry.clientId}
  `;
  return existing[0] as EntryRow;
}

/**
 * Retirement is the one thing about an entry that changes after it is written,
 * and it only ever moves one way: not retired, then retired, permanently. So
 * this is written once and never revised — the guard keeps a replayed or
 * re-pushed record from rewriting a retirement that already happened.
 */
export async function markEntryRetired(params: {
  userId: number;
  clientId: string;
  retiredAt: string;
  retirementNote?: string | null;
}): Promise<void> {
  await sql`
    UPDATE entries
    SET retired = TRUE,
        retired_at = COALESCE(retired_at, ${params.retiredAt}),
        retirement_note = COALESCE(${params.retirementNote ?? null}, retirement_note)
    WHERE user_id = ${params.userId} AND client_id = ${params.clientId}
  `;
}

/**
 * The retirement ritual finished on the website: retired, with its last word.
 * Unlike the phone's push this starts here, so the row is re-issued a seq
 * (as commitEntry does) for the phone to hear about the note.
 */
export async function retireFromWeb(params: {
  userId: number;
  clientId: string;
  note: string | null;
}): Promise<void> {
  await sql`
    UPDATE entries
    SET retired = TRUE,
        retired_at = COALESCE(retired_at, now()),
        retirement_note = COALESCE(retirement_note, ${params.note}),
        seq = nextval(pg_get_serial_sequence('entries', 'seq'))
    WHERE user_id = ${params.userId} AND client_id = ${params.clientId}
  `;
}

/**
 * First-write-wins: (user_id, entry_client_id, appearance_index) is unique, so
 * whichever surface rated an appearance first stands and any later attempt is
 * dropped. Returns null when the rating lost the race, which the caller treats
 * as success — the appearance is rated either way.
 */
export async function insertReview(review: {
  userId: number;
  clientId: string;
  entryClientId: string;
  appearanceIndex: number;
  rating: number;
  /** Only ever true when the situation came up and the lesson met it. */
  fired?: boolean | null;
  origin?: string;
  createdAt?: string;
}): Promise<ReviewRow | null> {
  const rows = await sql`
    INSERT INTO reviews (
      user_id, client_id, entry_client_id, appearance_index, rating, fired, origin, created_at
    )
    VALUES (
      ${review.userId}, ${review.clientId}, ${review.entryClientId}, ${review.appearanceIndex},
      ${review.rating}, ${review.fired ?? null},
      ${review.origin ?? "phone"}, ${review.createdAt ?? new Date().toISOString()}
    )
    ON CONFLICT DO NOTHING
    RETURNING *
  `;
  return (rows[0] as ReviewRow) ?? null;
}

/**
 * Move a captured candidate into the review queue.
 *
 * Write-once, like retirement: every field uses COALESCE so a re-push or a
 * replay can only ever fill a blank, never revise an answer you already gave.
 * committed_at doubles as the guard — once it is set the entry is in the
 * queue at that position and a second commit is a no-op rather than a way to
 * jump the line.
 *
 * The three fields are the whole point of the ceremony. A borrowed lesson has
 * no episode of its own, so it has to borrow one (precedent) and be given
 * something to fire on (cue, response). Making that the price of admission is
 * what keeps the queue from filling with quotes that sounded good once.
 */
export async function commitEntry(params: {
  userId: number;
  clientId: string;
  precedent?: string | null;
  cue?: string | null;
  response?: string | null;
  committedAt?: string;
}): Promise<EntryRow | null> {
  const rows = await sql`
    UPDATE entries
    SET precedent = COALESCE(precedent, ${params.precedent ?? null}),
        cue = COALESCE(cue, ${params.cue ?? null}),
        response = COALESCE(response, ${params.response ?? null}),
        committed_at = COALESCE(committed_at, ${params.committedAt ?? new Date().toISOString()}),
        -- seq is what clients page on, and an UPDATE does not move it. Every
        -- other post-write change either happens on the phone and travels
        -- upward (retirement) or never has to leave the server, but a commit
        -- usually happens here and the phone has to hear about it, so the row
        -- is re-issued a seq to put it back in front of every cursor.
        --
        -- This only ever moves a row forward, so nothing can end up hiding
        -- behind a cursor, and re-delivery is free: inserts are deduped by
        -- (user_id, client_id), so a client that already has the row just
        -- learns the new columns.
        seq = CASE
            WHEN committed_at IS NULL THEN nextval(pg_get_serial_sequence('entries', 'seq'))
            ELSE seq
        END
    WHERE user_id = ${params.userId} AND client_id = ${params.clientId}
    RETURNING *
  `;
  return (rows[0] as EntryRow) ?? null;
}

/**
 * Has this lesson ever actually fired?
 *
 * One indexed lookup rather than a second replay, and it answers the same
 * question for a phone-announced review as for a derived one — which matters,
 * because the review flow must not word its prompt differently depending on
 * which surface happened to pick the entry.
 */
export async function hasFired(userId: number, clientId: string): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM reviews
    WHERE user_id = ${userId} AND entry_client_id = ${clientId} AND fired = TRUE
    LIMIT 1
  `;
  return rows.length > 0;
}

// ---- entry photos --------------------------------------------------------

/**
 * The photo columns on entries, added from code so the live site never
 * depends on init-db having been re-run (the same as ensureHabitGoalColumns).
 */
let entryPhotoColumns: Promise<void> | null = null;

export function ensureEntryPhotoColumns(): Promise<void> {
  entryPhotoColumns ??= (async () => {
    await sql`ALTER TABLE entries ADD COLUMN IF NOT EXISTS photo_path TEXT`;
    await sql`ALTER TABLE entries ADD COLUMN IF NOT EXISTS photo_thumb_path TEXT`;
    await sql`ALTER TABLE entries ADD COLUMN IF NOT EXISTS photo_width INTEGER`;
    await sql`ALTER TABLE entries ADD COLUMN IF NOT EXISTS photo_height INTEGER`;
    await sql`ALTER TABLE entries ADD COLUMN IF NOT EXISTS photo_palette TEXT`;
    await sql`ALTER TABLE entries ADD COLUMN IF NOT EXISTS photo_updated_at TIMESTAMPTZ`;
  })().catch((e) => {
    entryPhotoColumns = null;
    throw e;
  });
  return entryPhotoColumns;
}

/**
 * Attach (or replace) an entry's photo. The photo is the one part of an entry
 * that is edited after writing, from either side, so the newer photo wins by
 * photo_updated_at and the row is re-issued a seq for the other side to hear.
 * Returns the row when this photo won, null when a newer one was already there.
 */
export async function setEntryPhoto(params: {
  userId: number;
  clientId: string;
  path: string;
  thumbPath: string;
  width: number | null;
  height: number | null;
  palette: string;
  updatedAt: string;
}): Promise<EntryRow | null> {
  await ensureEntryPhotoColumns();
  const rows = await sql`
    UPDATE entries
    SET photo_path = ${params.path},
        photo_thumb_path = ${params.thumbPath},
        photo_width = ${params.width},
        photo_height = ${params.height},
        photo_palette = ${params.palette},
        photo_updated_at = ${params.updatedAt},
        seq = nextval(pg_get_serial_sequence('entries', 'seq'))
    WHERE user_id = ${params.userId} AND client_id = ${params.clientId}
      AND (photo_updated_at IS NULL OR photo_updated_at < ${params.updatedAt})
    RETURNING *
  `;
  return (rows[0] as EntryRow) ?? null;
}

export async function getEntry(userId: number, clientId: string): Promise<EntryRow | null> {
  await ensureEntryPhotoColumns().catch(() => undefined);
  const rows = await sql`SELECT * FROM entries WHERE user_id = ${userId} AND client_id = ${clientId}`;
  return (rows[0] as EntryRow) ?? null;
}

/** Does this entry belong to this account? Replaces the dropped foreign key. */
export async function entryExists(userId: number, clientId: string): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM entries WHERE user_id = ${userId} AND client_id = ${clientId} LIMIT 1
  `;
  return rows.length > 0;
}

// ---- cursor paging -------------------------------------------------------
// "since" is a seq, not a timestamp. seq is assigned by the database at insert
// time and never changes, so a backdated createdAt can no longer hide a row
// behind a client's cursor.

/**
 * Candidates are held back by default, and that default is about old phones.
 *
 * A build that predates candidates has no idea what committed_at means, so it
 * would fold a candidate straight into its queue and start reviewing quotes
 * you had explicitly not taken on — with the two surfaces then disagreeing
 * about what is due. Holding them back costs nothing, because committing
 * re-issues the row's seq: an entry reaches the phone the moment it becomes a
 * lesson, fully formed.
 *
 * A client that does understand candidates asks for them (the `pile=1` flag).
 */
export async function entriesAfterSeq(
  userId: number,
  seq: number,
  includeCandidates = false,
): Promise<EntryRow[]> {
  await ensureEntryPhotoColumns().catch(() => undefined);
  const rows = includeCandidates
    ? await sql`
        SELECT * FROM entries
        WHERE user_id = ${userId} AND seq > ${seq}
        ORDER BY seq ASC
      `
    : await sql`
        SELECT * FROM entries
        WHERE user_id = ${userId} AND seq > ${seq} AND committed_at IS NOT NULL
        ORDER BY seq ASC
      `;
  return rows as EntryRow[];
}

export async function reviewsAfterSeq(userId: number, seq: number): Promise<ReviewRow[]> {
  const rows = await sql`
    SELECT * FROM reviews
    WHERE user_id = ${userId} AND seq > ${seq}
    ORDER BY seq ASC
  `;
  return rows as ReviewRow[];
}

export async function listReviews(userId: number): Promise<ReviewRow[]> {
  const rows = await sql`
    SELECT * FROM reviews WHERE user_id = ${userId} ORDER BY created_at ASC
  `;
  return rows as ReviewRow[];
}

// ---- habits ---------------------------------------------------------------

export type HabitRow = {
  id: number;
  seq: number;
  user_id: number;
  client_id: string;
  entry_client_id: string | null;
  archived_at: string | null;
  position: number | null;
  position_updated_at: string | null;
  created_at: string;
  deleted_at: string | null;
};

export type HabitVersionRow = {
  id: number;
  seq: number;
  user_id: number;
  client_id: string;
  habit_client_id: string;
  major: number;
  minor: number;
  patch: number;
  title: string;
  note: string | null;
  at_time: string | null;
  created_at: string;
  goal_daily: number | null;
  goal_unit: string | null;
  goal_total: number | null;
  goal_base: number;
  goal_started_on: string | null;
  goal_plan_from: string | null;
  goal_done_on: string | null;
};

/** A version's goal, as the routes and the phone send it. */
export type HabitVersionGoal = {
  daily: number;
  unit: string;
  total: number | null;
  base: number;
  startedOn: string;
  planFrom: string;
  doneOn: string | null;
};

export type HabitCompletionRow = {
  id: number;
  seq: number;
  user_id: number;
  client_id: string;
  habit_client_id: string;
  version_client_id: string | null;
  local_date: string;
  deleted_at: string | null;
  created_at: string;
  amount: number | null;
};

/**
 * The goal columns (2026-12) added on first use, so habits keep saving on a
 * database init-db has not been re-run on since. Once per server instance;
 * each ALTER is a no-op when the column is already there. A failure is not
 * remembered, so the next write tries again.
 */
let habitGoalColumns: Promise<void> | null = null;

export function ensureHabitGoalColumns(): Promise<void> {
  habitGoalColumns ??= (async () => {
    await sql`ALTER TABLE habit_versions ADD COLUMN IF NOT EXISTS goal_daily INTEGER`;
    await sql`ALTER TABLE habit_versions ADD COLUMN IF NOT EXISTS goal_unit TEXT`;
    await sql`ALTER TABLE habit_versions ADD COLUMN IF NOT EXISTS goal_total INTEGER`;
    await sql`ALTER TABLE habit_versions ADD COLUMN IF NOT EXISTS goal_base INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE habit_versions ADD COLUMN IF NOT EXISTS goal_started_on DATE`;
    await sql`ALTER TABLE habit_versions ADD COLUMN IF NOT EXISTS goal_plan_from DATE`;
    await sql`ALTER TABLE habit_versions ADD COLUMN IF NOT EXISTS goal_done_on DATE`;
    await sql`ALTER TABLE habit_completions ADD COLUMN IF NOT EXISTS amount INTEGER`;
  })().catch((e) => {
    habitGoalColumns = null;
    throw e;
  });
  return habitGoalColumns;
}

export async function insertHabit(habit: {
  userId: number;
  clientId: string;
  entryClientId?: string | null;
  createdAt?: string;
}): Promise<HabitRow> {
  const rows = await sql`
    INSERT INTO habits (user_id, client_id, entry_client_id, created_at)
    VALUES (
      ${habit.userId}, ${habit.clientId}, ${habit.entryClientId ?? null},
      ${habit.createdAt ?? new Date().toISOString()}
    )
    ON CONFLICT (user_id, client_id) DO NOTHING
    RETURNING *
  `;
  if (rows[0]) return rows[0] as HabitRow;
  const existing = await sql`
    SELECT * FROM habits WHERE user_id = ${habit.userId} AND client_id = ${habit.clientId}
  `;
  return existing[0] as HabitRow;
}

/**
 * Archiving is how a habit stops. It is never deleted, so the completion
 * history and the version history it accumulated stay readable — the same
 * principle the entries follow, applied to something you chose to end.
 */
export async function setHabitArchived(params: {
  userId: number;
  clientId: string;
  archivedAt: string | null;
}): Promise<void> {
  await sql`
    UPDATE habits SET archived_at = ${params.archivedAt},
      -- A new seq, so the phone pulls a stop or restart made here.
      seq = CASE WHEN archived_at IS DISTINCT FROM ${params.archivedAt}::timestamptz
        THEN nextval(pg_get_serial_sequence('habits', 'seq')) ELSE seq END
    WHERE user_id = ${params.userId} AND client_id = ${params.clientId}
  `;
}

export async function insertHabitVersion(version: {
  userId: number;
  clientId: string;
  habitClientId: string;
  major: number;
  minor: number;
  patch: number;
  title: string;
  note?: string | null;
  atTime?: string | null;
  createdAt?: string;
  goal?: HabitVersionGoal | null;
}): Promise<HabitVersionRow> {
  await ensureHabitGoalColumns();
  const g = version.goal ?? null;
  const rows = await sql`
    INSERT INTO habit_versions
      (user_id, client_id, habit_client_id, major, minor, patch, title, note, at_time, created_at,
       goal_daily, goal_unit, goal_total, goal_base, goal_started_on, goal_plan_from, goal_done_on)
    VALUES (
      ${version.userId}, ${version.clientId}, ${version.habitClientId},
      ${version.major}, ${version.minor}, ${version.patch},
      ${version.title}, ${version.note ?? null}, ${version.atTime ?? null},
      ${version.createdAt ?? new Date().toISOString()},
      ${g?.daily ?? null}, ${g?.unit ?? null}, ${g?.total ?? null}, ${g?.base ?? 0},
      ${g?.startedOn ?? null}, ${g?.planFrom ?? null}, ${g?.doneOn ?? null}
    )
    ON CONFLICT (user_id, client_id) DO NOTHING
    RETURNING *
  `;
  if (rows[0]) return rows[0] as HabitVersionRow;
  const existing = await sql`
    SELECT * FROM habit_versions WHERE user_id = ${version.userId} AND client_id = ${version.clientId}
  `;
  return existing[0] as HabitVersionRow;
}

export async function listHabits(userId: number): Promise<HabitRow[]> {
  const rows = await sql`
    SELECT * FROM habits WHERE user_id = ${userId} AND deleted_at IS NULL
    ORDER BY created_at ASC
  `;
  return rows as HabitRow[];
}

export async function listHabitVersions(userId: number): Promise<HabitVersionRow[]> {
  const rows = await sql`
    SELECT * FROM habit_versions WHERE user_id = ${userId}
    ORDER BY habit_client_id, major, minor, patch
  `;
  return rows as HabitVersionRow[];
}

/**
 * Writes the dragged order. Positions are rewritten wholesale rather than
 * nudged, so there are no gaps to run out of and no clever fractional indexes
 * to go wrong — a habit list is short enough that rewriting it is free.
 */
/**
 * Deleting a habit, versions and all.
 *
 * Archiving is the honest end of a habit you kept and stopped, and it stays
 * the first offer. This is for the one you typed wrong or made up to test
 * with: the record of it is not worth reading, so it goes. The habit row is
 * tombstoned instead of dropped so the phone learns of it and does not push
 * the thing back up; its versions and completions have nothing left to belong
 * to and are removed outright.
 */
export async function deleteHabit(userId: number, clientId: string): Promise<void> {
  await sql`
    UPDATE habits
    SET deleted_at = now(), archived_at = COALESCE(archived_at, now()),
        seq = nextval(pg_get_serial_sequence('habits', 'seq'))
    WHERE user_id = ${userId} AND client_id = ${clientId} AND deleted_at IS NULL
  `;
  await sql`
    DELETE FROM habit_versions WHERE user_id = ${userId} AND habit_client_id = ${clientId}
  `;
  await sql`
    DELETE FROM habit_completions WHERE user_id = ${userId} AND habit_client_id = ${clientId}
  `;
}

export async function setHabitPositions(userId: number, clientIds: string[]): Promise<void> {
  const now = new Date().toISOString();
  for (let i = 0; i < clientIds.length; i++) {
    await sql`
      UPDATE habits SET position = ${i}, position_updated_at = ${now}
      WHERE user_id = ${userId} AND client_id = ${clientIds[i]}
    `;
  }
}

/**
 * Last-write-wins on the arrangement, decided by when the drag happened rather
 * than by which device synced last — otherwise an old order coming up from a
 * phone that had been offline would undo a reorder made since.
 */
export async function setHabitPositionIfNewer(params: {
  userId: number;
  clientId: string;
  position: number;
  updatedAt: string;
}): Promise<void> {
  await sql`
    UPDATE habits SET position = ${params.position}, position_updated_at = ${params.updatedAt}
    WHERE user_id = ${params.userId} AND client_id = ${params.clientId}
      AND (position_updated_at IS NULL OR position_updated_at < ${params.updatedAt})
  `;
}

export async function habitExists(userId: number, clientId: string): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM habits WHERE user_id = ${userId} AND client_id = ${clientId} LIMIT 1
  `;
  return rows.length > 0;
}

/**
 * Checking a habit off. Re-checking a day that was undone revives the existing
 * row by clearing its tombstone rather than inserting a second one, so
 * (habit, day) stays a single record with a single history.
 */
export async function upsertHabitCompletion(completion: {
  userId: number;
  clientId: string;
  habitClientId: string;
  versionClientId?: string | null;
  localDate: string;
  deletedAt?: string | null;
  createdAt?: string;
  amount?: number | null;
}): Promise<HabitCompletionRow> {
  await ensureHabitGoalColumns();
  // A changed day gets a new seq, so the phone pulls an undo or a new amount
  // made here; without it the change never left the server.
  const rows = await sql`
    INSERT INTO habit_completions
      (user_id, client_id, habit_client_id, version_client_id, local_date, deleted_at, created_at, amount)
    VALUES (
      ${completion.userId}, ${completion.clientId}, ${completion.habitClientId},
      ${completion.versionClientId ?? null}, ${completion.localDate},
      ${completion.deletedAt ?? null}, ${completion.createdAt ?? new Date().toISOString()},
      ${completion.amount ?? null}
    )
    ON CONFLICT (user_id, habit_client_id, local_date) DO UPDATE SET
      deleted_at = EXCLUDED.deleted_at,
      amount = EXCLUDED.amount,
      version_client_id = COALESCE(EXCLUDED.version_client_id, habit_completions.version_client_id),
      seq = CASE
        WHEN habit_completions.deleted_at IS DISTINCT FROM EXCLUDED.deleted_at
          OR habit_completions.amount IS DISTINCT FROM EXCLUDED.amount
        THEN nextval(pg_get_serial_sequence('habit_completions', 'seq'))
        ELSE habit_completions.seq
      END
    RETURNING *
  `;
  return rows[0] as HabitCompletionRow;
}

export async function completionFor(
  userId: number,
  habitClientId: string,
  localDate: string,
): Promise<HabitCompletionRow | null> {
  const rows = await sql`
    SELECT * FROM habit_completions
    WHERE user_id = ${userId} AND habit_client_id = ${habitClientId} AND local_date = ${localDate}
  `;
  return (rows[0] as HabitCompletionRow) ?? null;
}

export async function completionsForHabit(userId: number, habitClientId: string): Promise<HabitCompletionRow[]> {
  const rows = await sql`
    SELECT * FROM habit_completions
    WHERE user_id = ${userId} AND habit_client_id = ${habitClientId} AND deleted_at IS NULL
  `;
  return rows as HabitCompletionRow[];
}

export async function completionsForDate(userId: number, localDate: string): Promise<HabitCompletionRow[]> {
  const rows = await sql`
    SELECT * FROM habit_completions
    WHERE user_id = ${userId} AND local_date = ${localDate} AND deleted_at IS NULL
  `;
  return rows as HabitCompletionRow[];
}

export async function listHabitCompletions(userId: number): Promise<HabitCompletionRow[]> {
  const rows = await sql`
    SELECT * FROM habit_completions WHERE user_id = ${userId} ORDER BY local_date ASC
  `;
  return rows as HabitCompletionRow[];
}

export async function habitsAfterSeq(userId: number, seq: number): Promise<HabitRow[]> {
  const rows = await sql`
    SELECT * FROM habits WHERE user_id = ${userId} AND seq > ${seq} ORDER BY seq ASC
  `;
  return rows as HabitRow[];
}

export async function habitVersionsAfterSeq(userId: number, seq: number): Promise<HabitVersionRow[]> {
  const rows = await sql`
    SELECT * FROM habit_versions WHERE user_id = ${userId} AND seq > ${seq} ORDER BY seq ASC
  `;
  return rows as HabitVersionRow[];
}

export async function habitCompletionsAfterSeq(
  userId: number,
  seq: number,
): Promise<HabitCompletionRow[]> {
  const rows = await sql`
    SELECT * FROM habit_completions WHERE user_id = ${userId} AND seq > ${seq} ORDER BY seq ASC
  `;
  return rows as HabitCompletionRow[];
}

// ---- pending review ------------------------------------------------------
// A cache of the phone's queue head, so the website can offer the same review
// without ever recomputing the schedule. The phone is still the only thing
// that decides what is due.

export type PendingReviewRow = {
  user_id: number;
  entry_client_id: string | null;
  appearance_index: number | null;
  written_on: string | null;
  unlocks_at: string | null;
  last_notified_at: string | null;
  updated_at: string;
};

export async function setPendingReview(params: {
  userId: number;
  entryClientId: string | null;
  appearanceIndex: number | null;
  writtenOn: string | null;
  unlocksAt: string | null;
  /** Only true when a reminder was actually delivered, never on a restatement. */
  notified?: boolean;
}): Promise<void> {
  const notifiedAt = params.notified ? new Date().toISOString() : null;
  await sql`
    INSERT INTO pending_review
      (user_id, entry_client_id, appearance_index, written_on, unlocks_at, last_notified_at, updated_at)
    VALUES (
      ${params.userId}, ${params.entryClientId}, ${params.appearanceIndex},
      ${params.writtenOn}, ${params.unlocksAt}, ${notifiedAt}, now()
    )
    ON CONFLICT (user_id) DO UPDATE SET
      entry_client_id = EXCLUDED.entry_client_id,
      appearance_index = EXCLUDED.appearance_index,
      written_on = EXCLUDED.written_on,
      unlocks_at = EXCLUDED.unlocks_at,
      last_notified_at = COALESCE(EXCLUDED.last_notified_at, pending_review.last_notified_at),
      updated_at = now()
  `;
}

export async function getPendingReview(userId: number): Promise<PendingReviewRow | null> {
  const rows = await sql`SELECT * FROM pending_review WHERE user_id = ${userId}`;
  return (rows[0] as PendingReviewRow) ?? null;
}

export async function clearPendingReview(userId: number): Promise<void> {
  await sql`
    UPDATE pending_review
    SET entry_client_id = NULL, appearance_index = NULL, updated_at = now()
    WHERE user_id = ${userId}
  `;
}

// ---- push subscriptions --------------------------------------------------

export type PushSubscriptionRow = {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_id: number | null;
};

export async function savePushSubscription(sub: {
  userId: number;
  endpoint: string;
  p256dh: string;
  auth: string;
}): Promise<void> {
  await sql`
    INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth)
    VALUES (${sub.userId}, ${sub.endpoint}, ${sub.p256dh}, ${sub.auth})
    ON CONFLICT (endpoint) DO UPDATE SET
      p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, user_id = EXCLUDED.user_id
  `;
}

export async function deletePushSubscription(userId: number, endpoint: string): Promise<void> {
  await sql`DELETE FROM push_subscriptions WHERE endpoint = ${endpoint} AND user_id = ${userId}`;
}

export async function pushSubscriptionsForUser(userId: number): Promise<PushSubscriptionRow[]> {
  const rows = await sql`SELECT * FROM push_subscriptions WHERE user_id = ${userId}`;
  return rows as PushSubscriptionRow[];
}

export async function removePushSubscriptionById(id: number): Promise<void> {
  await sql`DELETE FROM push_subscriptions WHERE id = ${id}`;
}

/** Everyone with an account, for the daily promotion run. */
export async function listUserIds(): Promise<number[]> {
  const rows = await sql`SELECT id FROM users ORDER BY id`;
  return rows.map((r) => Number((r as { id: number }).id));
}

// ---- work: projects, goals, daily notes ----------------------------------
// The website is the only writer here. The phone reads this section and never
// pushes it, so none of these carry the dirty flags and tombstone dances the
// habit tables need — with one writer there is no conflict to resolve.

export type ProjectRow = {
  id: number;
  seq: number;
  user_id: number;
  client_id: string;
  name: string;
  position: number | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type WorkGoalRow = {
  id: number;
  seq: number;
  user_id: number;
  client_id: string;
  project_client_id: string;
  parent_client_id: string | null;
  title: string;
  position: number;
  week_start: string | null;
  cleared_at: string | null;
  cleared_on: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type WorkNoteRow = {
  id: number;
  seq: number;
  user_id: number;
  client_id: string;
  project_client_id: string | null;
  local_date: string;
  body: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export async function listProjects(userId: number): Promise<ProjectRow[]> {
  const rows = await sql`
    SELECT * FROM projects WHERE user_id = ${userId} AND deleted_at IS NULL
    ORDER BY COALESCE(position, 0), created_at
  `;
  return rows as ProjectRow[];
}

export async function insertProject(project: {
  userId: number;
  clientId: string;
  name: string;
  position?: number | null;
  createdAt?: string;
}): Promise<ProjectRow> {
  const rows = await sql`
    INSERT INTO projects (user_id, client_id, name, position, created_at)
    VALUES (
      ${project.userId}, ${project.clientId}, ${project.name},
      ${project.position ?? null}, ${project.createdAt ?? new Date().toISOString()}
    )
    ON CONFLICT (user_id, client_id) DO NOTHING
    RETURNING *
  `;
  if (rows[0]) return rows[0] as ProjectRow;
  const existing = await sql`
    SELECT * FROM projects WHERE user_id = ${project.userId} AND client_id = ${project.clientId}
  `;
  return existing[0] as ProjectRow;
}

/**
 * A project is never deleted. Finishing one keeps its goals and its whole
 * daily record readable — the same principle archiving a habit follows — and
 * unfinishing is allowed, because deciding you are not done is not a mistake.
 */
export async function updateProject(params: {
  userId: number;
  clientId: string;
  name?: string;
  finished?: boolean;
}): Promise<void> {
  if (params.name !== undefined) {
    await sql`
      UPDATE projects
      SET name = ${params.name}, updated_at = now(),
          seq = nextval(pg_get_serial_sequence('projects', 'seq'))
      WHERE user_id = ${params.userId} AND client_id = ${params.clientId}
    `;
  }
  if (params.finished !== undefined) {
    await sql`
      UPDATE projects
      SET finished_at = ${params.finished ? new Date().toISOString() : null}, updated_at = now(),
          seq = nextval(pg_get_serial_sequence('projects', 'seq'))
      WHERE user_id = ${params.userId} AND client_id = ${params.clientId}
    `;
  }
}

/**
 * Deleting a project outright, with its goals and its daily notes.
 *
 * Finishing is the ordinary end of a project and stays the recommended one:
 * it keeps the record readable. This is the other case — the project that
 * should not exist at all, a test or a mistyped name — and pretending that
 * case away only trains you to keep rubbish on the page. Everything is
 * tombstoned rather than dropped, so the phone hears about it on its next
 * pull instead of holding a copy nobody can reach.
 */
export async function deleteProject(userId: number, clientId: string): Promise<void> {
  await sql`
    UPDATE projects
    SET deleted_at = now(), updated_at = now(),
        seq = nextval(pg_get_serial_sequence('projects', 'seq'))
    WHERE user_id = ${userId} AND client_id = ${clientId} AND deleted_at IS NULL
  `;
  await sql`
    UPDATE work_goals
    SET deleted_at = now(), updated_at = now(),
        seq = nextval(pg_get_serial_sequence('work_goals', 'seq'))
    WHERE user_id = ${userId} AND project_client_id = ${clientId} AND deleted_at IS NULL
  `;
  await sql`
    UPDATE work_notes
    SET deleted_at = now(), updated_at = now(),
        seq = nextval(pg_get_serial_sequence('work_notes', 'seq'))
    WHERE user_id = ${userId} AND project_client_id = ${clientId} AND deleted_at IS NULL
  `;
}

export async function projectExists(userId: number, clientId: string): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM projects WHERE user_id = ${userId} AND client_id = ${clientId} LIMIT 1
  `;
  return rows.length > 0;
}

export async function listWorkGoals(userId: number): Promise<WorkGoalRow[]> {
  const rows = await sql`
    SELECT * FROM work_goals WHERE user_id = ${userId} AND deleted_at IS NULL
    ORDER BY project_client_id, position, created_at
  `;
  return rows as WorkGoalRow[];
}

/**
 * The outline saves the whole line as it stands: a goal is identified by its
 * client id, so retitling, re-parenting and reordering are all the same write
 * and an autosave mid-sentence can never split one into two rows.
 */
/**
 * Work rows are the one part of the system that is edited in place rather than
 * appended to — a goal gets cleared, renamed, moved between weeks. That breaks
 * the assumption the seq cursor rests on everywhere else: BIGSERIAL is handed
 * out on insert and never again, so an edited row keeps a sequence number the
 * phone has already read past and the change would never arrive. Every write
 * below therefore pushes the row to the end of the sequence, which is what
 * makes "give me everything after N" mean "everything I have not seen" for a
 * mutable table too.
 */
export async function upsertWorkGoal(goal: {
  userId: number;
  clientId: string;
  projectClientId: string;
  parentClientId?: string | null;
  title: string;
  position: number;
  weekStart?: string | null;
}): Promise<WorkGoalRow> {
  const rows = await sql`
    INSERT INTO work_goals
      (user_id, client_id, project_client_id, parent_client_id, title, position, week_start)
    VALUES (
      ${goal.userId}, ${goal.clientId}, ${goal.projectClientId},
      ${goal.parentClientId ?? null}, ${goal.title}, ${goal.position},
      ${goal.weekStart ?? null}
    )
    ON CONFLICT (user_id, client_id) DO UPDATE SET
      parent_client_id = EXCLUDED.parent_client_id,
      title = EXCLUDED.title,
      position = EXCLUDED.position,
      week_start = EXCLUDED.week_start,
      deleted_at = NULL,
      updated_at = now(),
      seq = nextval(pg_get_serial_sequence('work_goals', 'seq'))
    RETURNING *
  `;
  return rows[0] as WorkGoalRow;
}

/**
 * A whole outline saved as one transaction. Writing it line by line meant a
 * save that failed half-way left some lines renamed and others not, and a
 * removed parent could land while its moved children did not.
 */
export async function saveWorkOutline(params: {
  userId: number;
  projectClientId: string;
  goals: {
    clientId: string;
    parentClientId: string | null;
    title: string;
    position: number;
    weekStart: string | null;
  }[];
  removed: string[];
}): Promise<void> {
  const queries = params.goals.map(
    (goal) => sql`
      INSERT INTO work_goals
        (user_id, client_id, project_client_id, parent_client_id, title, position, week_start)
      VALUES (
        ${params.userId}, ${goal.clientId}, ${params.projectClientId},
        ${goal.parentClientId}, ${goal.title}, ${goal.position}, ${goal.weekStart}
      )
      ON CONFLICT (user_id, client_id) DO UPDATE SET
        parent_client_id = EXCLUDED.parent_client_id,
        title = EXCLUDED.title,
        position = EXCLUDED.position,
        week_start = EXCLUDED.week_start,
        deleted_at = NULL,
        updated_at = now(),
        seq = nextval(pg_get_serial_sequence('work_goals', 'seq'))
    `,
  );
  if (params.removed.length > 0) {
    queries.push(sql`
      UPDATE work_goals
      SET deleted_at = now(), updated_at = now(),
          seq = nextval(pg_get_serial_sequence('work_goals', 'seq'))
      WHERE user_id = ${params.userId} AND client_id = ANY(${params.removed}) AND deleted_at IS NULL
    `);
  }
  if (queries.length === 0) return;
  await sql.transaction(queries);
}

/**
 * Reopening goals a note no longer calls. Only a goal cleared on that same day
 * can reopen: deleting today's # line takes back today's clear, while a goal
 * finished last week keeps its day however today's note is edited.
 */
export async function reopenWorkGoals(params: {
  userId: number;
  clientIds: string[];
  clearedOn: string;
}): Promise<void> {
  if (params.clientIds.length === 0) return;
  await sql`
    UPDATE work_goals
    SET cleared_at = NULL, cleared_on = NULL, updated_at = now(),
        seq = nextval(pg_get_serial_sequence('work_goals', 'seq'))
    WHERE user_id = ${params.userId}
      AND client_id = ANY(${params.clientIds})
      AND cleared_on = ${params.clearedOn}
      AND deleted_at IS NULL
  `;
}

/** Removing a line from the outline. Tombstoned so the phone learns about it. */
export async function deleteWorkGoal(userId: number, clientId: string): Promise<void> {
  await sql`
    UPDATE work_goals
    SET deleted_at = now(), updated_at = now(),
        seq = nextval(pg_get_serial_sequence('work_goals', 'seq'))
    WHERE user_id = ${userId} AND client_id = ${clientId} AND deleted_at IS NULL
  `;
}

/**
 * Clearing a goal, which only ever happens by calling it with a # from a
 * daily note. cleared_on is the local date of the note that called it, not
 * the server's day, so the export puts the work in the column you did it in.
 *
 * First write wins: a goal called again on a later day keeps the day it was
 * actually finished on.
 */
export async function clearWorkGoals(params: {
  userId: number;
  clientIds: string[];
  clearedOn: string;
}): Promise<void> {
  if (params.clientIds.length === 0) return;
  await sql`
    UPDATE work_goals
    SET cleared_at = now(), cleared_on = ${params.clearedOn}, updated_at = now(),
        seq = nextval(pg_get_serial_sequence('work_goals', 'seq'))
    WHERE user_id = ${params.userId}
      AND client_id = ANY(${params.clientIds})
      AND cleared_at IS NULL
      AND deleted_at IS NULL
  `;
}

export async function listWorkNotes(params: {
  userId: number;
  from: string;
  to: string;
}): Promise<WorkNoteRow[]> {
  const rows = await sql`
    SELECT * FROM work_notes
    WHERE user_id = ${params.userId} AND deleted_at IS NULL
      AND local_date >= ${params.from} AND local_date <= ${params.to}
    ORDER BY local_date DESC, project_client_id NULLS FIRST
  `;
  return rows as WorkNoteRow[];
}

export async function listAllWorkNotes(userId: number): Promise<WorkNoteRow[]> {
  const rows = await sql`
    SELECT * FROM work_notes WHERE user_id = ${userId} AND deleted_at IS NULL
    ORDER BY local_date ASC
  `;
  return rows as WorkNoteRow[];
}

/**
 * One note per (project, day). The conflict target is the coalesced project
 * id because Postgres treats NULLs as distinct in a unique index, and the
 * project-less section would otherwise gain a new row on every save.
 */
export async function upsertWorkNote(note: {
  userId: number;
  clientId: string;
  projectClientId: string | null;
  localDate: string;
  body: string;
}): Promise<WorkNoteRow> {
  const rows = await sql`
    INSERT INTO work_notes (user_id, client_id, project_client_id, local_date, body)
    VALUES (
      ${note.userId}, ${note.clientId}, ${note.projectClientId},
      ${note.localDate}, ${note.body}
    )
    ON CONFLICT (user_id, COALESCE(project_client_id, ''), local_date) DO UPDATE SET
      body = EXCLUDED.body,
      deleted_at = NULL,
      updated_at = now(),
      seq = nextval(pg_get_serial_sequence('work_notes', 'seq'))
    RETURNING *
  `;
  return rows[0] as WorkNoteRow;
}

export async function projectsAfterSeq(userId: number, seq: number): Promise<ProjectRow[]> {
  const rows = await sql`
    SELECT * FROM projects WHERE user_id = ${userId} AND seq > ${seq} ORDER BY seq ASC
  `;
  return rows as ProjectRow[];
}

export async function workGoalsAfterSeq(userId: number, seq: number): Promise<WorkGoalRow[]> {
  const rows = await sql`
    SELECT * FROM work_goals WHERE user_id = ${userId} AND seq > ${seq} ORDER BY seq ASC
  `;
  return rows as WorkGoalRow[];
}

export async function workNotesAfterSeq(userId: number, seq: number): Promise<WorkNoteRow[]> {
  const rows = await sql`
    SELECT * FROM work_notes WHERE user_id = ${userId} AND seq > ${seq} ORDER BY seq ASC
  `;
  return rows as WorkNoteRow[];
}

// ---- roadmaps --------------------------------------------------------

// NUMERIC columns arrive as strings from the driver; lib/roadmap.ts converts.
export type RoadmapRow = {
  id: number;
  seq: number;
  user_id: number;
  client_id: string;
  title: string;
  note: string | null;
  start_date: string;
  weekly_hours: string;
  speed_factor: string;
  /** Absent until init-db has added the column; read it as 'list'. */
  layout?: string | null;
  /** Absent in the same way; read it as a roadmap without levels. */
  levels?: RoadmapLevel[] | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type RoadmapCategoryRow = {
  id: number;
  seq: number;
  user_id: number;
  client_id: string;
  roadmap_client_id: string;
  title: string;
  source_url: string | null;
  position: number;
  deadline: string;
  original_deadline: string;
  /** Absent until init-db has added them; read as null and false. */
  level_id?: string | null;
  extra_time?: boolean;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type RoadmapNodeRow = {
  id: number;
  seq: number;
  user_id: number;
  client_id: string;
  roadmap_client_id: string;
  category_client_id: string;
  also_category_client_ids: string[];
  title: string;
  source_url: string | null;
  video_count: number;
  base_hours: string;
  hardship: string;
  estimated: boolean;
  prereq_client_ids: string[];
  position: number;
  /** All absent until init-db has added the columns; read them as null or false. */
  detail?: string | null;
  done_when?: string | null;
  bonus?: boolean;
  links?: { label: string; url: string }[] | null;
  due_date?: string | null;
  original_due_date?: string | null;
  started_at: string | null;
  done_at: string | null;
  done_on: string | null;
  done_log_line: string | null;
  state_updated_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type RoadmapTimerSessionRow = {
  id: number;
  seq: number;
  user_id: number;
  client_id: string;
  node_client_id: string;
  started_at: string;
  ended_at: string | null;
  auto_paused: boolean;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type RoadmapData = {
  roadmaps: RoadmapRow[];
  categories: RoadmapCategoryRow[];
  nodes: RoadmapNodeRow[];
  sessions: RoadmapTimerSessionRow[];
};

export async function loadRoadmaps(userId: number): Promise<RoadmapData> {
  const [roadmaps, categories, nodes, sessions] = await Promise.all([
    sql`SELECT * FROM roadmaps WHERE user_id = ${userId} AND deleted_at IS NULL ORDER BY created_at`,
    sql`SELECT * FROM roadmap_categories WHERE user_id = ${userId} AND deleted_at IS NULL ORDER BY position`,
    sql`SELECT * FROM roadmap_nodes WHERE user_id = ${userId} AND deleted_at IS NULL ORDER BY position`,
    sql`SELECT * FROM roadmap_timer_sessions WHERE user_id = ${userId} AND deleted_at IS NULL ORDER BY started_at`,
  ]);
  return {
    roadmaps: roadmaps as RoadmapRow[],
    categories: categories as RoadmapCategoryRow[],
    nodes: nodes as RoadmapNodeRow[],
    sessions: sessions as RoadmapTimerSessionRow[],
  };
}

/**
 * Picking a step up or setting it aside. Only a step that is not done moves,
 * and only when this act is at least as new as the last one, so a phone that
 * syncs late cannot undo a newer click made on the website.
 */
export async function setRoadmapNodeStarted(params: {
  userId: number;
  clientId: string;
  started: boolean;
  actedAt: string;
}): Promise<RoadmapNodeRow | null> {
  const rows = await sql`
    UPDATE roadmap_nodes
    SET started_at = ${params.started ? params.actedAt : null},
        state_updated_at = ${params.actedAt},
        updated_at = now(),
        seq = nextval(pg_get_serial_sequence('roadmap_nodes', 'seq'))
    WHERE user_id = ${params.userId} AND client_id = ${params.clientId}
      AND deleted_at IS NULL AND done_at IS NULL
      AND (state_updated_at IS NULL OR state_updated_at <= ${params.actedAt})
    RETURNING *
  `;
  return (rows[0] as RoadmapNodeRow) ?? null;
}

/**
 * Marking a step done, and writing that into the day's work note, as one
 * statement: the step and its line in the record either both land or neither
 * does. The line goes into the project-less note for that day, appended under
 * whatever is already written there.
 */
export async function markRoadmapNodeDone(params: {
  userId: number;
  clientId: string;
  localDate: string;
  actedAt: string;
  logLine: string;
}): Promise<RoadmapNodeRow | null> {
  const rows = await sql`
    WITH done AS (
      UPDATE roadmap_nodes
      SET done_at = ${params.actedAt},
          done_on = ${params.localDate},
          done_log_line = ${params.logLine},
          started_at = COALESCE(started_at, ${params.actedAt}),
          state_updated_at = ${params.actedAt},
          updated_at = now(),
          seq = nextval(pg_get_serial_sequence('roadmap_nodes', 'seq'))
      WHERE user_id = ${params.userId} AND client_id = ${params.clientId}
        AND deleted_at IS NULL AND done_at IS NULL
        AND (state_updated_at IS NULL OR state_updated_at <= ${params.actedAt})
      RETURNING *
    ),
    note AS (
      INSERT INTO work_notes (user_id, client_id, project_client_id, local_date, body)
      SELECT ${params.userId}, gen_random_uuid()::text, NULL, done.done_on, done.done_log_line
      FROM done
      ON CONFLICT (user_id, COALESCE(project_client_id, ''), local_date) DO UPDATE SET
        body = CASE
          WHEN work_notes.body = '' THEN EXCLUDED.body
          ELSE work_notes.body || E'\n' || EXCLUDED.body
        END,
        deleted_at = NULL,
        updated_at = now(),
        seq = nextval(pg_get_serial_sequence('work_notes', 'seq'))
    )
    SELECT * FROM done
  `;
  return (rows[0] as RoadmapNodeRow) ?? null;
}

/**
 * Undoing a done click. The line that click wrote is taken back out of the
 * note it went into -- that exact line, so anything written around it stays.
 */
export async function undoRoadmapNodeDone(params: {
  userId: number;
  clientId: string;
  actedAt: string;
}): Promise<RoadmapNodeRow | null> {
  const rows = await sql`
    WITH before AS (
      SELECT client_id, done_on, done_log_line FROM roadmap_nodes
      WHERE user_id = ${params.userId} AND client_id = ${params.clientId}
        AND deleted_at IS NULL AND done_at IS NOT NULL
        AND (state_updated_at IS NULL OR state_updated_at <= ${params.actedAt})
      FOR UPDATE
    ),
    undone AS (
      UPDATE roadmap_nodes n
      SET done_at = NULL, done_on = NULL, done_log_line = NULL,
          state_updated_at = ${params.actedAt},
          updated_at = now(),
          seq = nextval(pg_get_serial_sequence('roadmap_nodes', 'seq'))
      FROM before
      WHERE n.user_id = ${params.userId} AND n.client_id = before.client_id
      RETURNING n.*
    ),
    note AS (
      UPDATE work_notes w
      SET body = array_to_string(array_remove(string_to_array(w.body, E'\n'), before.done_log_line), E'\n'),
          updated_at = now(),
          seq = nextval(pg_get_serial_sequence('work_notes', 'seq'))
      FROM before
      WHERE w.user_id = ${params.userId} AND w.project_client_id IS NULL
        AND w.local_date = before.done_on AND before.done_log_line IS NOT NULL
    )
    SELECT * FROM undone
  `;
  return (rows[0] as RoadmapNodeRow) ?? null;
}

/**
 * The shift button: every deadline not yet passed moves by the same number of
 * days, and so does every step's due date. The original dates are left alone,
 * so the delay stays visible. The levels move in the same transaction, or
 * nothing does.
 */
export async function shiftRoadmapDeadlines(params: {
  userId: number;
  roadmapClientId: string;
  days: number;
  today: string;
}): Promise<{ ok: true; shifted: number } | { ok: false; error: string }> {
  const { roadmaps, nodes } = await loadRoadmaps(params.userId);
  const roadmap = roadmaps.find((r) => r.client_id === params.roadmapClientId);
  const levels = roadmap?.levels?.length ? shiftLevels(roadmap.levels, params.days, params.today) : null;
  if (levels && !levels.ok) return levels;

  const queries = [
    sql`
      UPDATE roadmap_categories
      SET deadline = deadline + ${params.days}::int,
          updated_at = now(),
          seq = nextval(pg_get_serial_sequence('roadmap_categories', 'seq'))
      WHERE user_id = ${params.userId} AND roadmap_client_id = ${params.roadmapClientId}
        AND deleted_at IS NULL AND deadline >= ${params.today}
      RETURNING id
    `,
  ];
  // Neither column is touched unless something is in it, so a roadmap that has
  // no use for them can be shifted before init-db has added them.
  if (nodes.some((n) => n.roadmap_client_id === params.roadmapClientId && n.due_date)) {
    queries.push(sql`
      UPDATE roadmap_nodes
      SET due_date = due_date + ${params.days}::int,
          updated_at = now(),
          seq = nextval(pg_get_serial_sequence('roadmap_nodes', 'seq'))
      WHERE user_id = ${params.userId} AND roadmap_client_id = ${params.roadmapClientId}
        AND deleted_at IS NULL AND due_date >= ${params.today}
    `);
  }
  if (levels) {
    queries.push(sql`
      UPDATE roadmaps
      SET levels = ${JSON.stringify(levels.levels)}::jsonb,
          updated_at = now(),
          seq = nextval(pg_get_serial_sequence('roadmaps', 'seq'))
      WHERE user_id = ${params.userId} AND client_id = ${params.roadmapClientId}
    `);
  }
  const [rows] = await sql.transaction(queries);
  return { ok: true, shifted: rows.length };
}

/** Timer sessions come from the phone and are re-sent as they change. */
export async function upsertRoadmapTimerSession(session: {
  userId: number;
  clientId: string;
  nodeClientId: string;
  startedAt: string;
  endedAt: string | null;
  autoPaused: boolean;
  deleted: boolean;
}): Promise<void> {
  await sql`
    INSERT INTO roadmap_timer_sessions
      (user_id, client_id, node_client_id, started_at, ended_at, auto_paused, deleted_at)
    SELECT ${session.userId}, ${session.clientId}, ${session.nodeClientId},
           ${session.startedAt}, ${session.endedAt}, ${session.autoPaused},
           ${session.deleted ? new Date().toISOString() : null}
    WHERE EXISTS (
      SELECT 1 FROM roadmap_nodes
      WHERE user_id = ${session.userId} AND client_id = ${session.nodeClientId}
        -- A step that was removed takes no more time: a phone still running a
        -- timer on it must not bring the session (or the step) back.
        AND deleted_at IS NULL
    )
    ON CONFLICT (user_id, client_id) DO UPDATE SET
      ended_at = EXCLUDED.ended_at,
      auto_paused = EXCLUDED.auto_paused,
      -- A tombstone is final.
      deleted_at = COALESCE(roadmap_timer_sessions.deleted_at, EXCLUDED.deleted_at),
      updated_at = now(),
      seq = nextval(pg_get_serial_sequence('roadmap_timer_sessions', 'seq'))
  `;
}

export async function roadmapsAfterSeq(userId: number, seq: number): Promise<RoadmapRow[]> {
  const rows = await sql`SELECT * FROM roadmaps WHERE user_id = ${userId} AND seq > ${seq} ORDER BY seq ASC`;
  return rows as RoadmapRow[];
}

export async function roadmapCategoriesAfterSeq(userId: number, seq: number): Promise<RoadmapCategoryRow[]> {
  const rows = await sql`SELECT * FROM roadmap_categories WHERE user_id = ${userId} AND seq > ${seq} ORDER BY seq ASC`;
  return rows as RoadmapCategoryRow[];
}

export async function roadmapNodesAfterSeq(userId: number, seq: number): Promise<RoadmapNodeRow[]> {
  const rows = await sql`SELECT * FROM roadmap_nodes WHERE user_id = ${userId} AND seq > ${seq} ORDER BY seq ASC`;
  return rows as RoadmapNodeRow[];
}

export async function roadmapTimerSessionsAfterSeq(
  userId: number,
  seq: number,
): Promise<RoadmapTimerSessionRow[]> {
  const rows = await sql`
    SELECT * FROM roadmap_timer_sessions WHERE user_id = ${userId} AND seq > ${seq} ORDER BY seq ASC
  `;
  return rows as RoadmapTimerSessionRow[];
}

/** One of your own quotes, for the export header. Nothing generic. */
export async function randomQuote(
  userId: number,
): Promise<{ quote: string; author: string | null } | null> {
  const rows = await sql`
    SELECT quote, author FROM entries WHERE user_id = ${userId}
    ORDER BY random() LIMIT 1
  `;
  return (rows[0] as { quote: string; author: string | null }) ?? null;
}

// ---- ideas ---------------------------------------------------------------

export type IdeaRow = {
  id: number;
  seq: number;
  user_id: number;
  client_id: string;
  title: string;
  position: number;
  playlist_url: string;
  notes: string;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type IdeaVideoRow = {
  id: number;
  seq: number;
  user_id: number;
  idea_client_id: string;
  video_id: string;
  title: string;
  channel: string;
  position: number;
  deleted_at: string | null;
  created_at: string;
};

export type IdeaVideoWatchRow = {
  id: number;
  seq: number;
  user_id: number;
  idea_client_id: string;
  video_id: string;
  watched_at: string;
  deleted_at: string | null;
};

export type IdeaQuestionRow = {
  id: number;
  seq: number;
  user_id: number;
  idea_client_id: string;
  client_id: string;
  position: number;
  stem: string;
  options: string[];
  answer_index: number;
  why: string;
  deleted_at: string | null;
  created_at: string;
};

export type IdeaReviewRow = {
  id: number;
  seq: number;
  user_id: number;
  idea_client_id: string;
  client_id: string;
  test_index: number;
  score: number;
  completed_at: string;
};

export type IdeaAnswerRow = {
  id: number;
  seq: number;
  user_id: number;
  idea_client_id: string;
  review_client_id: string;
  question_client_id: string;
  test_index: number;
  correct: boolean;
  answered_at: string;
};

export type IdeaAttemptRow = {
  id: number;
  user_id: number;
  idea_client_id: string;
  review_client_id: string;
  question_client_id: string;
  chosen_index: number;
  correct: boolean;
  answered_at: string;
};

/**
 * Marks one answer of a test in progress and returns the verdict as stored.
 *
 * ON CONFLICT DO NOTHING, then read back: a second tap on the same question
 * gets the same verdict the page has already shown rather than a new one, so
 * a retry cannot turn a wrong answer into a right one.
 */
export async function recordIdeaAttempt(params: {
  userId: number;
  ideaClientId: string;
  reviewClientId: string;
  questionClientId: string;
  chosenIndex: number;
  correct: boolean;
}): Promise<IdeaAttemptRow> {
  const { userId, ideaClientId, reviewClientId, questionClientId, chosenIndex, correct } = params;
  await sql`
    INSERT INTO idea_attempts
      (user_id, idea_client_id, review_client_id, question_client_id, chosen_index, correct)
    VALUES (${userId}, ${ideaClientId}, ${reviewClientId}, ${questionClientId},
            ${chosenIndex}, ${correct})
    ON CONFLICT (user_id, review_client_id, question_client_id) DO NOTHING
  `;
  const rows = await sql`
    SELECT * FROM idea_attempts
    WHERE user_id = ${userId} AND review_client_id = ${reviewClientId}
      AND question_client_id = ${questionClientId}
  `;
  return rows[0] as IdeaAttemptRow;
}

export async function listIdeaAttempts(
  userId: number,
  reviewClientId: string,
): Promise<IdeaAttemptRow[]> {
  const rows = await sql`
    SELECT * FROM idea_attempts
    WHERE user_id = ${userId} AND review_client_id = ${reviewClientId}
    ORDER BY answered_at ASC
  `;
  return rows as IdeaAttemptRow[];
}

/** Ends a sitting without recording it -- on abandon, and once it is filed. */
export async function clearIdeaAttempts(
  userId: number,
  reviewClientId: string,
): Promise<void> {
  await sql`
    DELETE FROM idea_attempts
    WHERE user_id = ${userId} AND review_client_id = ${reviewClientId}
  `;
}

export async function listIdeas(userId: number): Promise<IdeaRow[]> {
  const rows = await sql`
    SELECT * FROM ideas
    WHERE user_id = ${userId} AND deleted_at IS NULL
    ORDER BY position ASC, id ASC
  `;
  return rows as IdeaRow[];
}

export async function getIdea(userId: number, clientId: string): Promise<IdeaRow | null> {
  const rows = await sql`
    SELECT * FROM ideas
    WHERE user_id = ${userId} AND client_id = ${clientId} AND deleted_at IS NULL
  `;
  return (rows[0] as IdeaRow) ?? null;
}

export async function listIdeaVideos(userId: number): Promise<IdeaVideoRow[]> {
  const rows = await sql`
    SELECT * FROM idea_videos
    WHERE user_id = ${userId} AND deleted_at IS NULL
    ORDER BY idea_client_id ASC, position ASC
  `;
  return rows as IdeaVideoRow[];
}

/** Live ticks only. A tombstoned row means the video was unticked. */
export async function listIdeaVideoWatches(userId: number): Promise<IdeaVideoWatchRow[]> {
  const rows = await sql`
    SELECT * FROM idea_video_watches
    WHERE user_id = ${userId} AND deleted_at IS NULL
  `;
  return rows as IdeaVideoWatchRow[];
}

/**
 * Ticking is keyed by (idea, video) rather than by video, because six videos
 * sit in more than one playlist. Watching one where it belongs must not mark
 * it watched somewhere it also happens to appear.
 */
export async function setIdeaVideoWatched(
  userId: number,
  ideaClientId: string,
  videoId: string,
  watched: boolean,
): Promise<void> {
  if (watched) {
    await sql`
      INSERT INTO idea_video_watches (user_id, idea_client_id, video_id)
      VALUES (${userId}, ${ideaClientId}, ${videoId})
    `;
  } else {
    await sql`
      UPDATE idea_video_watches SET deleted_at = now()
      WHERE user_id = ${userId} AND idea_client_id = ${ideaClientId}
        AND video_id = ${videoId} AND deleted_at IS NULL
    `;
  }
}

export async function listIdeaQuestions(
  userId: number,
  ideaClientId: string,
): Promise<IdeaQuestionRow[]> {
  const rows = await sql`
    SELECT * FROM idea_questions
    WHERE user_id = ${userId} AND idea_client_id = ${ideaClientId} AND deleted_at IS NULL
    ORDER BY position ASC
  `;
  return rows as IdeaQuestionRow[];
}

export async function listIdeaReviews(userId: number): Promise<IdeaReviewRow[]> {
  const rows = await sql`
    SELECT * FROM idea_reviews WHERE user_id = ${userId} ORDER BY test_index ASC
  `;
  return rows as IdeaReviewRow[];
}

export async function listIdeaAnswers(
  userId: number,
  ideaClientId: string,
): Promise<IdeaAnswerRow[]> {
  const rows = await sql`
    SELECT * FROM idea_answers
    WHERE user_id = ${userId} AND idea_client_id = ${ideaClientId}
    ORDER BY test_index ASC
  `;
  return rows as IdeaAnswerRow[];
}

/**
 * Records a finished test and the ten answers behind it.
 *
 * ON CONFLICT DO NOTHING on both, so submitting the same test twice -- a
 * retry, a double tap, the same session finished on two devices -- counts
 * once. Counting it twice would move every later due time.
 */
export async function recordIdeaTest(params: {
  userId: number;
  ideaClientId: string;
  reviewClientId: string;
  testIndex: number;
  score: number;
  answers: { questionClientId: string; correct: boolean }[];
}): Promise<void> {
  const { userId, ideaClientId, reviewClientId, testIndex, score, answers } = params;
  await sql`
    INSERT INTO idea_reviews (user_id, idea_client_id, client_id, test_index, score)
    VALUES (${userId}, ${ideaClientId}, ${reviewClientId}, ${testIndex}, ${score})
    ON CONFLICT (user_id, idea_client_id, test_index) DO NOTHING
  `;
  for (const answer of answers) {
    await sql`
      INSERT INTO idea_answers
        (user_id, idea_client_id, review_client_id, question_client_id, test_index, correct)
      VALUES (${userId}, ${ideaClientId}, ${reviewClientId},
              ${answer.questionClientId}, ${testIndex}, ${answer.correct})
      ON CONFLICT (user_id, review_client_id, question_client_id) DO NOTHING
    `;
  }
}

export async function updateIdeaNotes(
  userId: number,
  clientId: string,
  notes: string,
): Promise<void> {
  await sql`
    UPDATE ideas SET notes = ${notes}, updated_at = now()
    WHERE user_id = ${userId} AND client_id = ${clientId}
  `;
}

export async function ideasAfterSeq(userId: number, seq: number): Promise<IdeaRow[]> {
  const rows = await sql`
    SELECT * FROM ideas WHERE user_id = ${userId} AND seq > ${seq} ORDER BY seq ASC
  `;
  return rows as IdeaRow[];
}

export async function ideaReviewsAfterSeq(userId: number, seq: number): Promise<IdeaReviewRow[]> {
  const rows = await sql`
    SELECT * FROM idea_reviews WHERE user_id = ${userId} AND seq > ${seq} ORDER BY seq ASC
  `;
  return rows as IdeaReviewRow[];
}

// ---- books ---------------------------------------------------------------
//
// The curriculum and the record of working through it. A book's client_id is
// its slug, which is stable, readable in a URL, and unique per account without
// a second identifier to carry around.

export type BookRow = {
  id: number;
  seq: number;
  user_id: number;
  client_id: string;
  number: number;
  title: string;
  subtitle: string | null;
  author: string;
  translator: string | null;
  topic: string;
  level: string;
  mode: string;
  unit: string;
  pages: number | null;
  isbn: string | null;
  edition: string | null;
  note: string | null;
  /** Set when the edition's contents are unverified. Such a book cannot start. */
  pending_contents: string | null;
  status: string;
  status_updated_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  notes: string;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type BookSectionRow = {
  id: number;
  seq: number;
  user_id: number;
  book_client_id: string;
  ordinal: number;
  kind: string;
  label: string;
  title: string;
  blurb: string;
  page_start: number | null;
  page_end: number | null;
  mode: string | null;
  deleted_at: string | null;
  created_at: string;
};

export type BookQuestionRow = {
  id: number;
  seq: number;
  user_id: number;
  client_id: string;
  book_client_id: string;
  section_ordinal: number;
  position: number;
  stem: string;
  options: string[];
  answer_index: number;
  rationales: string[];
  deleted_at: string | null;
  created_at: string;
};

export type BookSessionRow = {
  id: number;
  seq: number;
  user_id: number;
  client_id: string;
  book_client_id: string;
  section_ordinal: number;
  local_date: string;
  planned_pages: number | null;
  completed_pages: number | null;
  reading_minutes: number | null;
  difficulty: number | null;
  expectation: string;
  prior_belief: string;
  central_claim: string;
  idea_one: string;
  idea_two: string;
  idea_three: string;
  strongest_passage: string;
  disagreement: string;
  connection: string;
  connection_entry_client_id: string | null;
  practical_application: string;
  carried_question: string;
  entry_client_id: string | null;
  read_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type BookAnswerRow = {
  id: number;
  seq: number;
  user_id: number;
  client_id: string;
  session_client_id: string;
  question_client_id: string;
  chosen_index: number;
  correct: boolean;
  answered_at: string;
};

export type BookCommitRow = {
  id: number;
  seq: number;
  user_id: number;
  client_id: string;
  book_client_id: string;
  section_ordinal: number;
  session_client_id: string | null;
  kind: string;
  cue: string;
  response: string;
  anchor: string;
  habit_client_id: string | null;
  created_at: string;
};

export type BookCompletionRow = {
  id: number;
  seq: number;
  user_id: number;
  client_id: string;
  book_client_id: string;
  closing_note: string;
  finished_at: string;
};

export async function listBooks(userId: number): Promise<BookRow[]> {
  const rows = await sql`
    SELECT * FROM books
    WHERE user_id = ${userId} AND deleted_at IS NULL
    ORDER BY number ASC
  `;
  return rows as BookRow[];
}

export async function getBook(userId: number, slug: string): Promise<BookRow | null> {
  const rows = await sql`
    SELECT * FROM books
    WHERE user_id = ${userId} AND client_id = ${slug} AND deleted_at IS NULL
  `;
  return (rows[0] as BookRow) ?? null;
}

export async function listBookSections(
  userId: number,
  bookClientId: string,
): Promise<BookSectionRow[]> {
  const rows = await sql`
    SELECT * FROM book_sections
    WHERE user_id = ${userId} AND book_client_id = ${bookClientId} AND deleted_at IS NULL
    ORDER BY ordinal ASC
  `;
  return rows as BookSectionRow[];
}

/** Every section of every book, for the shelf's progress counts in one query. */
export async function listAllBookSections(userId: number): Promise<BookSectionRow[]> {
  const rows = await sql`
    SELECT * FROM book_sections
    WHERE user_id = ${userId} AND deleted_at IS NULL
    ORDER BY book_client_id ASC, ordinal ASC
  `;
  return rows as BookSectionRow[];
}

export async function listBookQuestions(
  userId: number,
  bookClientId: string,
  sectionOrdinal: number,
): Promise<BookQuestionRow[]> {
  const rows = await sql`
    SELECT * FROM book_questions
    WHERE user_id = ${userId} AND book_client_id = ${bookClientId}
      AND section_ordinal = ${sectionOrdinal} AND deleted_at IS NULL
    ORDER BY position ASC
  `;
  return rows as BookQuestionRow[];
}

export async function listBookSessions(
  userId: number,
  bookClientId: string,
): Promise<BookSessionRow[]> {
  const rows = await sql`
    SELECT * FROM book_sessions
    WHERE user_id = ${userId} AND book_client_id = ${bookClientId}
    ORDER BY section_ordinal ASC
  `;
  return rows as BookSessionRow[];
}

export async function listAllBookSessions(userId: number): Promise<BookSessionRow[]> {
  const rows = await sql`
    SELECT * FROM book_sessions WHERE user_id = ${userId} ORDER BY section_ordinal ASC
  `;
  return rows as BookSessionRow[];
}

export async function getBookSession(
  userId: number,
  bookClientId: string,
  sectionOrdinal: number,
): Promise<BookSessionRow | null> {
  const rows = await sql`
    SELECT * FROM book_sessions
    WHERE user_id = ${userId} AND book_client_id = ${bookClientId}
      AND section_ordinal = ${sectionOrdinal}
  `;
  return (rows[0] as BookSessionRow) ?? null;
}

/**
 * Opens the session for a section, or returns the one already open.
 *
 * One session per section, by unique index: a section read across three
 * evenings fills in one record rather than starting a new one each time you
 * come back to it.
 */
export async function openBookSession(params: {
  userId: number;
  clientId: string;
  bookClientId: string;
  sectionOrdinal: number;
  localDate: string;
}): Promise<BookSessionRow> {
  const rows = await sql`
    INSERT INTO book_sessions (user_id, client_id, book_client_id, section_ordinal, local_date)
    VALUES (${params.userId}, ${params.clientId}, ${params.bookClientId},
            ${params.sectionOrdinal}, ${params.localDate})
    ON CONFLICT (user_id, book_client_id, section_ordinal) DO NOTHING
    RETURNING *
  `;
  if (rows[0]) return rows[0] as BookSessionRow;
  const existing = await sql`
    SELECT * FROM book_sessions
    WHERE user_id = ${params.userId} AND book_client_id = ${params.bookClientId}
      AND section_ordinal = ${params.sectionOrdinal}
  `;
  return existing[0] as BookSessionRow;
}

/**
 * Saves whatever part of the workout has been written so far.
 *
 * Every field is optional and an omitted one is left alone, so the prime step
 * can save without clearing the recall fields the reader has not reached yet.
 * This is the one part of a session that is edited in place: it is a form
 * being filled in, not a record of something that already happened, until
 * completed_at is set.
 */
export async function updateBookSession(params: {
  userId: number;
  clientId: string;
  plannedPages?: number | null;
  completedPages?: number | null;
  readingMinutes?: number | null;
  difficulty?: number | null;
  expectation?: string;
  priorBelief?: string;
  centralClaim?: string;
  ideaOne?: string;
  ideaTwo?: string;
  ideaThree?: string;
  strongestPassage?: string;
  disagreement?: string;
  connection?: string;
  connectionEntryClientId?: string | null;
  practicalApplication?: string;
  carriedQuestion?: string;
}): Promise<BookSessionRow | null> {
  const p = params;
  const rows = await sql`
    UPDATE book_sessions SET
      planned_pages = COALESCE(${p.plannedPages ?? null}, planned_pages),
      completed_pages = COALESCE(${p.completedPages ?? null}, completed_pages),
      reading_minutes = COALESCE(${p.readingMinutes ?? null}, reading_minutes),
      difficulty = COALESCE(${p.difficulty ?? null}, difficulty),
      expectation = COALESCE(${p.expectation ?? null}, expectation),
      prior_belief = COALESCE(${p.priorBelief ?? null}, prior_belief),
      central_claim = COALESCE(${p.centralClaim ?? null}, central_claim),
      idea_one = COALESCE(${p.ideaOne ?? null}, idea_one),
      idea_two = COALESCE(${p.ideaTwo ?? null}, idea_two),
      idea_three = COALESCE(${p.ideaThree ?? null}, idea_three),
      strongest_passage = COALESCE(${p.strongestPassage ?? null}, strongest_passage),
      disagreement = COALESCE(${p.disagreement ?? null}, disagreement),
      connection = COALESCE(${p.connection ?? null}, connection),
      connection_entry_client_id =
        COALESCE(${p.connectionEntryClientId ?? null}, connection_entry_client_id),
      practical_application = COALESCE(${p.practicalApplication ?? null}, practical_application),
      carried_question = COALESCE(${p.carriedQuestion ?? null}, carried_question),
      updated_at = now()
    WHERE user_id = ${p.userId} AND client_id = ${p.clientId}
    RETURNING *
  `;
  return (rows[0] as BookSessionRow) ?? null;
}

/**
 * Marks the reading done. Written once and never revised, like retirement:
 * the moment you closed the book is a fact about a particular evening, and a
 * re-tap days later must not move it.
 */
export async function markSectionRead(
  userId: number,
  clientId: string,
  readAt = new Date().toISOString(),
): Promise<void> {
  await sql`
    UPDATE book_sessions SET read_at = COALESCE(read_at, ${readAt}), updated_at = now()
    WHERE user_id = ${userId} AND client_id = ${clientId}
  `;
}

/** Attaches the entry this section produced. First write wins. */
export async function setSessionEntry(
  userId: number,
  clientId: string,
  entryClientId: string,
): Promise<void> {
  await sql`
    UPDATE book_sessions
    SET entry_client_id = COALESCE(entry_client_id, ${entryClientId}), updated_at = now()
    WHERE user_id = ${userId} AND client_id = ${clientId}
  `;
}

export async function completeBookSession(
  userId: number,
  clientId: string,
  completedAt = new Date().toISOString(),
): Promise<void> {
  await sql`
    UPDATE book_sessions
    SET completed_at = COALESCE(completed_at, ${completedAt}), updated_at = now()
    WHERE user_id = ${userId} AND client_id = ${clientId}
  `;
}

export async function listBookAnswers(
  userId: number,
  sessionClientIds: string[],
): Promise<BookAnswerRow[]> {
  if (sessionClientIds.length === 0) return [];
  const rows = await sql`
    SELECT * FROM book_answers
    WHERE user_id = ${userId} AND session_client_id = ANY(${sessionClientIds})
    ORDER BY answered_at ASC
  `;
  return rows as BookAnswerRow[];
}

/**
 * One answer, appended. Answering the same question twice in a session counts
 * once, whichever landed first -- the same first-write-wins rule a rating
 * follows, and the reason the record keeps what you first believed rather than
 * what you settled on after seeing the rationale.
 */
export async function recordBookAnswer(params: {
  userId: number;
  clientId: string;
  sessionClientId: string;
  questionClientId: string;
  chosenIndex: number;
  correct: boolean;
}): Promise<void> {
  await sql`
    INSERT INTO book_answers
      (user_id, client_id, session_client_id, question_client_id, chosen_index, correct)
    VALUES (${params.userId}, ${params.clientId}, ${params.sessionClientId},
            ${params.questionClientId}, ${params.chosenIndex}, ${params.correct})
    ON CONFLICT (user_id, session_client_id, question_client_id) DO NOTHING
  `;
}

export async function listBookCommits(
  userId: number,
  bookClientId?: string,
): Promise<BookCommitRow[]> {
  const rows = bookClientId
    ? await sql`
        SELECT * FROM book_commits
        WHERE user_id = ${userId} AND book_client_id = ${bookClientId}
        ORDER BY section_ordinal ASC
      `
    : await sql`SELECT * FROM book_commits WHERE user_id = ${userId} ORDER BY created_at ASC`;
  return rows as BookCommitRow[];
}

export async function insertBookCommit(params: {
  userId: number;
  clientId: string;
  bookClientId: string;
  sectionOrdinal: number;
  sessionClientId?: string | null;
  kind: string;
  cue: string;
  response: string;
  anchor?: string;
  habitClientId?: string | null;
}): Promise<BookCommitRow> {
  const rows = await sql`
    INSERT INTO book_commits
      (user_id, client_id, book_client_id, section_ordinal, session_client_id,
       kind, cue, response, anchor, habit_client_id)
    VALUES (${params.userId}, ${params.clientId}, ${params.bookClientId},
            ${params.sectionOrdinal}, ${params.sessionClientId ?? null}, ${params.kind},
            ${params.cue}, ${params.response}, ${params.anchor ?? ""},
            ${params.habitClientId ?? null})
    ON CONFLICT DO NOTHING
    RETURNING *
  `;
  if (rows[0]) return rows[0] as BookCommitRow;
  // Lost to a row with the same id, or to the session's one commitment
  // (book_commits_session_idx) written by a press racing this one: either
  // way the row already there is the commitment, and the caller carries on
  // with its habit rather than failing.
  const existing = await sql`
    SELECT * FROM book_commits
    WHERE user_id = ${params.userId}
      AND (client_id = ${params.clientId} OR session_client_id = ${params.sessionClientId ?? null})
    LIMIT 1
  `;
  return existing[0] as BookCommitRow;
}

/**
 * Moves a book between unread, reading, finished and set_aside.
 *
 * Status is current state rather than history, so it is written in place --
 * the same exception habits.position takes, and for the same reason: an
 * arrangement is not a promise. What a book actually did to you lives in its
 * sessions, commitments and entries, none of which this touches.
 */
export async function setBookStatus(params: {
  userId: number;
  slug: string;
  status: string;
  at?: string;
}): Promise<BookRow | null> {
  const at = params.at ?? new Date().toISOString();
  const rows = await sql`
    UPDATE books SET
      status = ${params.status},
      status_updated_at = ${at},
      started_at = CASE
        WHEN ${params.status} = 'reading' THEN COALESCE(started_at, ${at})
        ELSE started_at
      END,
      finished_at = CASE
        WHEN ${params.status} = 'finished' THEN COALESCE(finished_at, ${at})
        ELSE finished_at
      END,
      updated_at = now()
    WHERE user_id = ${params.userId} AND client_id = ${params.slug}
    RETURNING *
  `;
  return (rows[0] as BookRow) ?? null;
}

/** The book currently being read, if any. At most one, enforced on the way in. */
export async function activeBookRow(userId: number): Promise<BookRow | null> {
  const rows = await sql`
    SELECT * FROM books
    WHERE user_id = ${userId} AND status = 'reading' AND deleted_at IS NULL
    ORDER BY status_updated_at DESC NULLS LAST
    LIMIT 1
  `;
  return (rows[0] as BookRow) ?? null;
}

export async function updateBookNotes(
  userId: number,
  slug: string,
  notes: string,
): Promise<void> {
  await sql`
    UPDATE books SET notes = ${notes}, updated_at = now()
    WHERE user_id = ${userId} AND client_id = ${slug}
  `;
}

export async function insertBookCompletion(params: {
  userId: number;
  clientId: string;
  bookClientId: string;
  closingNote: string;
}): Promise<void> {
  await sql`
    INSERT INTO book_completions (user_id, client_id, book_client_id, closing_note)
    VALUES (${params.userId}, ${params.clientId}, ${params.bookClientId}, ${params.closingNote})
    ON CONFLICT (user_id, client_id) DO NOTHING
  `;
}

export async function getBookCompletion(
  userId: number,
  bookClientId: string,
): Promise<BookCompletionRow | null> {
  const rows = await sql`
    SELECT * FROM book_completions
    WHERE user_id = ${userId} AND book_client_id = ${bookClientId}
    ORDER BY finished_at DESC LIMIT 1
  `;
  return (rows[0] as BookCompletionRow) ?? null;
}

/** Reviews for a set of entries, for the fired evidence a book page reports. */
export async function reviewsForEntries(
  userId: number,
  entryClientIds: string[],
): Promise<ReviewRow[]> {
  if (entryClientIds.length === 0) return [];
  const rows = await sql`
    SELECT * FROM reviews
    WHERE user_id = ${userId} AND entry_client_id = ANY(${entryClientIds})
    ORDER BY created_at ASC
  `;
  return rows as ReviewRow[];
}

/** Entries by client id, for the harvest list on a book's page. */
export async function entriesByClientIds(
  userId: number,
  clientIds: string[],
): Promise<EntryRow[]> {
  if (clientIds.length === 0) return [];
  const rows = await sql`
    SELECT * FROM entries
    WHERE user_id = ${userId} AND client_id = ANY(${clientIds})
    ORDER BY created_at ASC
  `;
  return rows as EntryRow[];
}

// ---- people: the map, its lines, and the reminders delivered -------------
// The website is the only writer of people and person_notes, exactly as in
// Work. The phone is the only writer of person_reminders, because the phone
// is what fires the daily reminder at a local hour the server cannot know.
//
// The same rule as the Work tables applies to every write here: a row edited
// in place is pushed to the end of the seq sequence, because BIGSERIAL is
// handed out on insert and never again, and a row the phone has already read
// past would otherwise never arrive.

export type PersonRow = {
  id: number;
  seq: number;
  user_id: number;
  client_id: string;
  name: string;
  photo_url: string | null;
  position: number | null;
  archived_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type PersonNoteRow = {
  id: number;
  seq: number;
  user_id: number;
  client_id: string;
  person_client_id: string;
  parent_client_id: string | null;
  title: string;
  position: number;
  reminder: boolean;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type PersonReminderRow = {
  id: number;
  seq: number;
  user_id: number;
  client_id: string;
  person_client_id: string;
  note_client_id: string;
  sent_on: string;
  created_at: string;
};

export async function listPeople(userId: number): Promise<PersonRow[]> {
  const rows = await sql`
    SELECT * FROM people WHERE user_id = ${userId} AND deleted_at IS NULL
    ORDER BY COALESCE(position, 0), created_at
  `;
  return rows as PersonRow[];
}

export async function insertPerson(person: {
  userId: number;
  clientId: string;
  name: string;
  position?: number | null;
}): Promise<PersonRow> {
  const rows = await sql`
    INSERT INTO people (user_id, client_id, name, position)
    VALUES (${person.userId}, ${person.clientId}, ${person.name}, ${person.position ?? null})
    ON CONFLICT (user_id, client_id) DO NOTHING
    RETURNING *
  `;
  if (rows[0]) return rows[0] as PersonRow;
  const existing = await sql`
    SELECT * FROM people WHERE user_id = ${person.userId} AND client_id = ${person.clientId}
  `;
  return existing[0] as PersonRow;
}

/**
 * Renaming, archiving, and setting the photo.
 *
 * Archiving is the ordinary end: the map stays readable and the person stops
 * appearing in the reminder rotation. Un-archiving is allowed, because
 * deciding someone matters again is not a mistake.
 */
export async function updatePerson(params: {
  userId: number;
  clientId: string;
  name?: string;
  archived?: boolean;
  photoUrl?: string | null;
}): Promise<void> {
  if (params.name !== undefined) {
    await sql`
      UPDATE people
      SET name = ${params.name}, updated_at = now(),
          seq = nextval(pg_get_serial_sequence('people', 'seq'))
      WHERE user_id = ${params.userId} AND client_id = ${params.clientId}
    `;
  }
  if (params.archived !== undefined) {
    await sql`
      UPDATE people
      SET archived_at = ${params.archived ? new Date().toISOString() : null}, updated_at = now(),
          seq = nextval(pg_get_serial_sequence('people', 'seq'))
      WHERE user_id = ${params.userId} AND client_id = ${params.clientId}
    `;
  }
  if (params.photoUrl !== undefined) {
    await sql`
      UPDATE people
      SET photo_url = ${params.photoUrl}, updated_at = now(),
          seq = nextval(pg_get_serial_sequence('people', 'seq'))
      WHERE user_id = ${params.userId} AND client_id = ${params.clientId}
    `;
  }
}

/**
 * Deleting a person and their whole map.
 *
 * Archiving is the ordinary end and stays the recommended one. This is for
 * the entry that should not exist -- a duplicate, a mistyped name.
 * Tombstoned rather than dropped, so the phone hears about it on the next
 * pull instead of holding a copy nobody can reach.
 */
export async function deletePerson(userId: number, clientId: string): Promise<void> {
  await sql`
    UPDATE people
    SET deleted_at = now(), updated_at = now(),
        seq = nextval(pg_get_serial_sequence('people', 'seq'))
    WHERE user_id = ${userId} AND client_id = ${clientId} AND deleted_at IS NULL
  `;
  await sql`
    UPDATE person_notes
    SET deleted_at = now(), updated_at = now(),
        seq = nextval(pg_get_serial_sequence('person_notes', 'seq'))
    WHERE user_id = ${userId} AND person_client_id = ${clientId} AND deleted_at IS NULL
  `;
}

export async function personExists(userId: number, clientId: string): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM people WHERE user_id = ${userId} AND client_id = ${clientId} LIMIT 1
  `;
  return rows.length > 0;
}

export async function getPerson(userId: number, clientId: string): Promise<PersonRow | null> {
  const rows = await sql`
    SELECT * FROM people
    WHERE user_id = ${userId} AND client_id = ${clientId} AND deleted_at IS NULL
  `;
  return (rows[0] as PersonRow) ?? null;
}

export async function listPersonNotes(userId: number): Promise<PersonNoteRow[]> {
  const rows = await sql`
    SELECT * FROM person_notes WHERE user_id = ${userId} AND deleted_at IS NULL
    ORDER BY person_client_id, position, created_at
  `;
  return rows as PersonNoteRow[];
}

/**
 * The outline saves whole. A line is identified by a client id minted in the
 * browser, so retitling, re-parenting, marking with # and reordering are all
 * the same write, and an autosave mid-sentence cannot split one line in two.
 */
export async function upsertPersonNote(note: {
  userId: number;
  clientId: string;
  personClientId: string;
  parentClientId?: string | null;
  title: string;
  position: number;
  reminder: boolean;
}): Promise<PersonNoteRow> {
  const rows = await sql`
    INSERT INTO person_notes
      (user_id, client_id, person_client_id, parent_client_id, title, position, reminder)
    VALUES (
      ${note.userId}, ${note.clientId}, ${note.personClientId},
      ${note.parentClientId ?? null}, ${note.title}, ${note.position}, ${note.reminder}
    )
    ON CONFLICT (user_id, client_id) DO UPDATE SET
      parent_client_id = EXCLUDED.parent_client_id,
      title = EXCLUDED.title,
      position = EXCLUDED.position,
      reminder = EXCLUDED.reminder,
      deleted_at = NULL,
      updated_at = now(),
      seq = nextval(pg_get_serial_sequence('person_notes', 'seq'))
    RETURNING *
  `;
  return rows[0] as PersonNoteRow;
}

export async function deletePersonNote(userId: number, clientId: string): Promise<void> {
  await sql`
    UPDATE person_notes
    SET deleted_at = now(), updated_at = now(),
        seq = nextval(pg_get_serial_sequence('person_notes', 'seq'))
    WHERE user_id = ${userId} AND client_id = ${clientId} AND deleted_at IS NULL
  `;
}

export async function listPersonReminders(userId: number): Promise<PersonReminderRow[]> {
  const rows = await sql`
    SELECT * FROM person_reminders WHERE user_id = ${userId}
    ORDER BY sent_on ASC, created_at ASC
  `;
  return rows as PersonReminderRow[];
}

/**
 * Recording a delivered reminder. One a day: the unique index on (user, day)
 * means a second device waking up, or a retry after a lost response, lands on
 * the row already there rather than moving the rotation twice.
 */
export async function insertPersonReminder(reminder: {
  userId: number;
  clientId: string;
  personClientId: string;
  noteClientId: string;
  sentOn: string;
}): Promise<void> {
  await sql`
    INSERT INTO person_reminders
      (user_id, client_id, person_client_id, note_client_id, sent_on)
    VALUES (
      ${reminder.userId}, ${reminder.clientId}, ${reminder.personClientId},
      ${reminder.noteClientId}, ${reminder.sentOn}
    )
    ON CONFLICT DO NOTHING
  `;
}

export async function peopleAfterSeq(userId: number, seq: number): Promise<PersonRow[]> {
  const rows = await sql`
    SELECT * FROM people WHERE user_id = ${userId} AND seq > ${seq} ORDER BY seq ASC LIMIT 500
  `;
  return rows as PersonRow[];
}

export async function personNotesAfterSeq(userId: number, seq: number): Promise<PersonNoteRow[]> {
  const rows = await sql`
    SELECT * FROM person_notes WHERE user_id = ${userId} AND seq > ${seq} ORDER BY seq ASC LIMIT 500
  `;
  return rows as PersonNoteRow[];
}

// ---- goals: the ladder's state, and the problems that beat you -----------
// The ladder itself is content, seeded from content/goals. Nothing here
// stores a status that could be derived: which group is open and whether a
// step has passed are read off these rows by lib/goals.ts.

export type GoalRow = {
  id: number;
  seq: number;
  user_id: number;
  slug: string;
  title: string;
  subtitle: string | null;
  /** The whole ladder, as seeded from content/goals. */
  ladder: unknown;
  placed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type GoalStepRow = {
  id: number;
  seq: number;
  user_id: number;
  goal_slug: string;
  step_number: number;
  started_at: string | null;
  passed_at: string | null;
  placed: boolean;
  created_at: string;
  updated_at: string;
};

export type GoalCriterionRow = {
  id: number;
  seq: number;
  user_id: number;
  goal_slug: string;
  step_number: number;
  criterion_index: number;
  met_at: string;
  created_at: string;
};

export type GoalStarredRow = {
  id: number;
  seq: number;
  user_id: number;
  client_id: string;
  goal_slug: string;
  step_number: number;
  label: string;
  attempts: number;
  last_tried_on: string | null;
  cleared_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type GoalSourceRow = {
  id: number;
  seq: number;
  user_id: number;
  goal_slug: string;
  kind: string;
  ref_client_id: string;
  deleted_at: string | null;
  created_at: string;
};

export async function listGoals(userId: number): Promise<GoalRow[]> {
  const rows = await sql`SELECT * FROM goals WHERE user_id = ${userId} ORDER BY created_at`;
  return rows as GoalRow[];
}

export async function getGoal(userId: number, slug: string): Promise<GoalRow | null> {
  const rows = await sql`SELECT * FROM goals WHERE user_id = ${userId} AND slug = ${slug}`;
  return (rows[0] as GoalRow) ?? null;
}

/** Seeding. Title and subtitle are reference material and may be corrected. */
export async function upsertGoal(goal: {
  userId: number;
  slug: string;
  title: string;
  subtitle: string | null;
  ladder: unknown;
}): Promise<void> {
  await sql`
    INSERT INTO goals (user_id, slug, title, subtitle, ladder)
    VALUES (
      ${goal.userId}, ${goal.slug}, ${goal.title}, ${goal.subtitle},
      ${JSON.stringify(goal.ladder)}
    )
    ON CONFLICT (user_id, slug) DO UPDATE SET
      title = EXCLUDED.title,
      subtitle = EXCLUDED.subtitle,
      ladder = EXCLUDED.ladder,
      updated_at = now(),
      seq = nextval(pg_get_serial_sequence('goals', 'seq'))
  `;
}

export async function markGoalPlaced(userId: number, slug: string): Promise<void> {
  await sql`
    UPDATE goals SET placed_at = now(), updated_at = now(),
      seq = nextval(pg_get_serial_sequence('goals', 'seq'))
    WHERE user_id = ${userId} AND slug = ${slug} AND placed_at IS NULL
  `;
}

export async function listGoalSteps(userId: number, slug: string): Promise<GoalStepRow[]> {
  const rows = await sql`
    SELECT * FROM goal_steps WHERE user_id = ${userId} AND goal_slug = ${slug}
    ORDER BY step_number
  `;
  return rows as GoalStepRow[];
}

/**
 * Starting a step, passing it, or claiming it during placement.
 *
 * Passing is one-way. Nothing in the app un-passes a step, because the proof
 * that closed it was either true or it was not, and re-opening it would make
 * the record a description of how you feel about the step today.
 */
export async function upsertGoalStep(step: {
  userId: number;
  goalSlug: string;
  stepNumber: number;
  started?: boolean;
  passed?: boolean;
  placed?: boolean;
}): Promise<void> {
  await sql`
    INSERT INTO goal_steps (user_id, goal_slug, step_number, started_at, passed_at, placed)
    VALUES (
      ${step.userId}, ${step.goalSlug}, ${step.stepNumber},
      ${step.started ? new Date().toISOString() : null},
      ${step.passed ? new Date().toISOString() : null},
      ${step.placed ?? false}
    )
    ON CONFLICT (user_id, goal_slug, step_number) DO UPDATE SET
      started_at = COALESCE(goal_steps.started_at, EXCLUDED.started_at),
      passed_at = COALESCE(goal_steps.passed_at, EXCLUDED.passed_at),
      placed = goal_steps.placed OR EXCLUDED.placed,
      updated_at = now(),
      seq = nextval(pg_get_serial_sequence('goal_steps', 'seq'))
  `;
}

/** Giving a step back. Only ever an unstarted one — a pass is not undone. */
export async function abandonGoalStep(
  userId: number,
  slug: string,
  stepNumber: number,
): Promise<void> {
  await sql`
    DELETE FROM goal_steps
    WHERE user_id = ${userId} AND goal_slug = ${slug} AND step_number = ${stepNumber}
      AND passed_at IS NULL AND placed = FALSE
  `;
}

export async function listGoalCriteria(
  userId: number,
  slug: string,
): Promise<GoalCriterionRow[]> {
  const rows = await sql`
    SELECT * FROM goal_criteria WHERE user_id = ${userId} AND goal_slug = ${slug}
    ORDER BY step_number, criterion_index
  `;
  return rows as GoalCriterionRow[];
}

export async function setGoalCriterion(params: {
  userId: number;
  goalSlug: string;
  stepNumber: number;
  criterionIndex: number;
  met: boolean;
}): Promise<void> {
  if (params.met) {
    await sql`
      INSERT INTO goal_criteria (user_id, goal_slug, step_number, criterion_index)
      VALUES (${params.userId}, ${params.goalSlug}, ${params.stepNumber}, ${params.criterionIndex})
      ON CONFLICT DO NOTHING
    `;
  } else {
    await sql`
      DELETE FROM goal_criteria
      WHERE user_id = ${params.userId} AND goal_slug = ${params.goalSlug}
        AND step_number = ${params.stepNumber} AND criterion_index = ${params.criterionIndex}
    `;
  }
}

export async function listGoalStarred(userId: number): Promise<GoalStarredRow[]> {
  const rows = await sql`
    SELECT * FROM goal_starred WHERE user_id = ${userId} AND deleted_at IS NULL
    ORDER BY created_at
  `;
  return rows as GoalStarredRow[];
}

export async function insertGoalStarred(star: {
  userId: number;
  clientId: string;
  goalSlug: string;
  stepNumber: number;
  label: string;
}): Promise<void> {
  await sql`
    INSERT INTO goal_starred (user_id, client_id, goal_slug, step_number, label)
    VALUES (
      ${star.userId}, ${star.clientId}, ${star.goalSlug}, ${star.stepNumber}, ${star.label}
    )
    ON CONFLICT (user_id, client_id) DO NOTHING
  `;
}

/**
 * What happened when a starred problem came back.
 *
 * Clearing it means you produced it cold. Failing again counts an attempt and
 * leaves the star where it is, which is the point: the list is a record of
 * what you cannot do, and a star that cleared on a second look would make it a
 * record of what you have seen.
 */
export async function recordStarredAttempt(params: {
  userId: number;
  clientId: string;
  cleared: boolean;
  triedOn: string;
}): Promise<void> {
  await sql`
    UPDATE goal_starred
    SET attempts = attempts + 1,
        last_tried_on = ${params.triedOn},
        cleared_at = ${params.cleared ? new Date().toISOString() : null},
        updated_at = now(),
        seq = nextval(pg_get_serial_sequence('goal_starred', 'seq'))
    WHERE user_id = ${params.userId} AND client_id = ${params.clientId}
      AND cleared_at IS NULL AND deleted_at IS NULL
  `;
}

export async function deleteGoalStarred(userId: number, clientId: string): Promise<void> {
  await sql`
    UPDATE goal_starred
    SET deleted_at = now(), updated_at = now(),
        seq = nextval(pg_get_serial_sequence('goal_starred', 'seq'))
    WHERE user_id = ${userId} AND client_id = ${clientId} AND deleted_at IS NULL
  `;
}

export async function listGoalSources(userId: number, slug: string): Promise<GoalSourceRow[]> {
  const rows = await sql`
    SELECT * FROM goal_sources
    WHERE user_id = ${userId} AND goal_slug = ${slug} AND deleted_at IS NULL
    ORDER BY created_at
  `;
  return rows as GoalSourceRow[];
}

export async function setGoalSource(params: {
  userId: number;
  goalSlug: string;
  kind: "habit" | "project";
  refClientId: string;
  serving: boolean;
}): Promise<void> {
  if (params.serving) {
    await sql`
      INSERT INTO goal_sources (user_id, goal_slug, kind, ref_client_id)
      VALUES (${params.userId}, ${params.goalSlug}, ${params.kind}, ${params.refClientId})
      ON CONFLICT (user_id, goal_slug, kind, ref_client_id) DO UPDATE SET deleted_at = NULL
    `;
  } else {
    await sql`
      UPDATE goal_sources SET deleted_at = now()
      WHERE user_id = ${params.userId} AND goal_slug = ${params.goalSlug}
        AND kind = ${params.kind} AND ref_client_id = ${params.refClientId}
    `;
  }
}

export async function goalStarredAfterSeq(
  userId: number,
  seq: number,
): Promise<GoalStarredRow[]> {
  const rows = await sql`
    SELECT * FROM goal_starred WHERE user_id = ${userId} AND seq > ${seq}
    ORDER BY seq ASC LIMIT 500
  `;
  return rows as GoalStarredRow[];
}

// ---- admin -------------------------------------------------------------

export type StatusReport = { source: string; payload: Record<string, unknown>; reported_at: string };

/**
 * Overwrites the latest report for one source. Never throws: a health report
 * that fails must not take down the push or sync it describes.
 */
export async function recordStatus(
  userId: number,
  source: "phone" | "push" | "cron",
  payload: Record<string, unknown>,
): Promise<void> {
  try {
    await sql`
      INSERT INTO status_reports (user_id, source, payload, reported_at)
      VALUES (${userId}, ${source}, ${JSON.stringify(payload)}::jsonb, now())
      ON CONFLICT (user_id, source)
      DO UPDATE SET payload = EXCLUDED.payload, reported_at = EXCLUDED.reported_at
    `;
  } catch {
    // ponytail: silently dropped if the table is missing (init-db not run yet).
  }
}

export async function statusReports(userId: number): Promise<StatusReport[]> {
  try {
    const rows = await sql`SELECT source, payload, reported_at FROM status_reports WHERE user_id = ${userId}`;
    return rows as StatusReport[];
  } catch {
    return [];
  }
}

export type AdminTotals = {
  entries: number;
  borrowed: number;
  retired: number;
  reviews: number;
  ideas: number;
  ideas_tested: number;
  idea_tests: number;
  books: number;
  books_finished: number;
  sections_done: number;
  habit_checks: number;
};

export async function adminTotals(userId: number): Promise<AdminTotals> {
  const rows = await sql`
    SELECT
      (SELECT count(*) FROM entries WHERE user_id = ${userId} AND committed_at IS NOT NULL)::int AS entries,
      (SELECT count(*) FROM entries WHERE user_id = ${userId} AND committed_at IS NOT NULL AND source <> 'lived')::int AS borrowed,
      (SELECT count(*) FROM entries WHERE user_id = ${userId} AND retired)::int AS retired,
      (SELECT count(*) FROM reviews WHERE user_id = ${userId})::int AS reviews,
      (SELECT count(*) FROM ideas WHERE user_id = ${userId} AND deleted_at IS NULL)::int AS ideas,
      (SELECT count(DISTINCT idea_client_id) FROM idea_reviews WHERE user_id = ${userId})::int AS ideas_tested,
      (SELECT count(*) FROM idea_reviews WHERE user_id = ${userId})::int AS idea_tests,
      (SELECT count(*) FROM books WHERE user_id = ${userId} AND deleted_at IS NULL)::int AS books,
      (SELECT count(*) FROM book_completions WHERE user_id = ${userId})::int AS books_finished,
      (SELECT count(*) FROM book_sessions WHERE user_id = ${userId} AND completed_at IS NOT NULL)::int AS sections_done,
      (SELECT count(*) FROM habit_completions WHERE user_id = ${userId} AND deleted_at IS NULL)::int AS habit_checks
  `;
  return rows[0] as AdminTotals;
}

/** One row per month that had anything: count, and an average where one makes sense. */
export type MonthRow = { month: string; n: number; avg: number | null };

export async function adminMonthly(userId: number) {
  const [entries, retired, reviews, ideaTests, sections, habits] = await Promise.all([
    sql`SELECT to_char(date_trunc('month', created_at), 'YYYY-MM') AS month, count(*)::int AS n, NULL::float AS avg
        FROM entries WHERE user_id = ${userId} AND committed_at IS NOT NULL GROUP BY 1`,
    sql`SELECT to_char(date_trunc('month', retired_at), 'YYYY-MM') AS month, count(*)::int AS n, NULL::float AS avg
        FROM entries WHERE user_id = ${userId} AND retired AND retired_at IS NOT NULL GROUP BY 1`,
    sql`SELECT to_char(date_trunc('month', created_at), 'YYYY-MM') AS month, count(*)::int AS n, avg(rating)::float AS avg
        FROM reviews WHERE user_id = ${userId} GROUP BY 1`,
    sql`SELECT to_char(date_trunc('month', completed_at), 'YYYY-MM') AS month, count(*)::int AS n, avg(score)::float AS avg
        FROM idea_reviews WHERE user_id = ${userId} GROUP BY 1`,
    sql`SELECT to_char(date_trunc('month', completed_at), 'YYYY-MM') AS month, count(*)::int AS n, NULL::float AS avg
        FROM book_sessions WHERE user_id = ${userId} AND completed_at IS NOT NULL GROUP BY 1`,
    sql`SELECT to_char(date_trunc('month', local_date), 'YYYY-MM') AS month, count(*)::int AS n, NULL::float AS avg
        FROM habit_completions WHERE user_id = ${userId} AND deleted_at IS NULL GROUP BY 1`,
  ]);
  return {
    entries: entries as MonthRow[],
    retired: retired as MonthRow[],
    reviews: reviews as MonthRow[],
    ideaTests: ideaTests as MonthRow[],
    sections: sections as MonthRow[],
    habits: habits as MonthRow[],
  };
}

/** Current wording and time of every active habit that has a time. */
export async function timedHabits(userId: number): Promise<{ title: string; at_time: string }[]> {
  const rows = await sql`
    SELECT DISTINCT ON (v.habit_client_id) v.title, v.at_time
    FROM habit_versions v
    JOIN habits h ON h.user_id = v.user_id AND h.client_id = v.habit_client_id
    WHERE v.user_id = ${userId} AND h.archived_at IS NULL
    ORDER BY v.habit_client_id, v.major DESC, v.minor DESC, v.patch DESC
  `;
  return (rows as { title: string; at_time: string | null }[])
    .filter((r): r is { title: string; at_time: string } => Boolean(r.at_time))
    .sort((a, b) => a.at_time.localeCompare(b.at_time));
}

// ---- money -----------------------------------------------------------------
// Edited from the phone and from the website, so every write is last write
// wins on updated_at (the time of the edit as its device saw it), and a
// removal is a tombstone. An accepted write moves the row to the end of the
// sequence so the phone's cursor sees it. See the money block in schema.sql.
//
// bigint comes back from the driver as a string; the row types below are the
// numbers the rest of the code wants, converted once, here.

export type MoneyEntryRow = {
  id: number;
  seq: number;
  client_id: string;
  amount_minor: number;
  income: boolean;
  category: string;
  account: string;
  /** Set on a transfer: the account the money went to. */
  to_account: string | null;
  note: string | null;
  local_date: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type MoneySubscriptionRow = {
  id: number;
  seq: number;
  client_id: string;
  name: string;
  amount_minor: number;
  cadence: string;
  start_date: string;
  account: string;
  ended_at: string | null;
  updated_at: string;
  deleted_at: string | null;
};

export type MoneyAccountRow = {
  id: number;
  seq: number;
  client_id: string;
  name: string;
  /** CASH, BANK or CARD. */
  kind: string;
  opening_minor: number;
  cashback_percent: number;
  /** The card's colour, "#rrggbb", or null for the default. Added 2027-01 (see ensureMoneyAccountColor). */
  color: string | null;
  updated_at: string;
  deleted_at: string | null;
};

/**
 * The colour column (2027-01), added on first use so accounts keep saving on a
 * database init-db has not been re-run on since.
 */
let moneyAccountColor: Promise<void> | null = null;

export function ensureMoneyAccountColor(): Promise<void> {
  moneyAccountColor ??= (async () => {
    await sql`ALTER TABLE money_accounts ADD COLUMN IF NOT EXISTS color TEXT`;
  })().catch((e) => {
    moneyAccountColor = null;
    throw e;
  });
  return moneyAccountColor;
}

export type MoneySettingsRow = { weekly_budget_minor: number; monthly_budget_minor: number; updated_at: string };

const asMoney = <T extends { seq: unknown; amount_minor?: unknown; opening_minor?: unknown }>(row: T) => ({
  ...row,
  seq: Number(row.seq),
  ...(row.amount_minor === undefined ? {} : { amount_minor: Number(row.amount_minor) }),
  ...(row.opening_minor === undefined ? {} : { opening_minor: Number(row.opening_minor) }),
});

export async function upsertMoneyEntry(e: {
  userId: number;
  clientId: string;
  amountMinor: number;
  income: boolean;
  category: string;
  account: string;
  toAccount: string | null;
  note: string | null;
  localDate: string;
  createdAt?: string;
  updatedAt: string;
  deletedAt: string | null;
}): Promise<void> {
  await sql`
    INSERT INTO money_entries
      (user_id, client_id, amount_minor, income, category, account, to_account, note, local_date,
       created_at, updated_at, deleted_at)
    VALUES (
      ${e.userId}, ${e.clientId}, ${e.amountMinor}, ${e.income}, ${e.category}, ${e.account},
      ${e.toAccount}, ${e.note}, ${e.localDate}, ${e.createdAt ?? e.updatedAt}, ${e.updatedAt}, ${e.deletedAt}
    )
    ON CONFLICT (user_id, client_id) DO UPDATE SET
      amount_minor = EXCLUDED.amount_minor,
      income = EXCLUDED.income,
      category = EXCLUDED.category,
      account = EXCLUDED.account,
      to_account = EXCLUDED.to_account,
      note = EXCLUDED.note,
      local_date = EXCLUDED.local_date,
      updated_at = EXCLUDED.updated_at,
      deleted_at = EXCLUDED.deleted_at,
      seq = nextval(pg_get_serial_sequence('money_entries', 'seq'))
    WHERE EXCLUDED.updated_at > money_entries.updated_at
  `;
}

export async function upsertMoneySubscription(s: {
  userId: number;
  clientId: string;
  name: string;
  amountMinor: number;
  cadence: string;
  startDate: string;
  account: string;
  endedAt: string | null;
  updatedAt: string;
  deletedAt: string | null;
}): Promise<void> {
  await sql`
    INSERT INTO money_subscriptions
      (user_id, client_id, name, amount_minor, cadence, start_date, account, ended_at,
       updated_at, deleted_at)
    VALUES (
      ${s.userId}, ${s.clientId}, ${s.name}, ${s.amountMinor}, ${s.cadence}, ${s.startDate},
      ${s.account}, ${s.endedAt}, ${s.updatedAt}, ${s.deletedAt}
    )
    ON CONFLICT (user_id, client_id) DO UPDATE SET
      name = EXCLUDED.name,
      amount_minor = EXCLUDED.amount_minor,
      cadence = EXCLUDED.cadence,
      start_date = EXCLUDED.start_date,
      account = EXCLUDED.account,
      ended_at = EXCLUDED.ended_at,
      updated_at = EXCLUDED.updated_at,
      deleted_at = EXCLUDED.deleted_at,
      seq = nextval(pg_get_serial_sequence('money_subscriptions', 'seq'))
    WHERE EXCLUDED.updated_at > money_subscriptions.updated_at
  `;
}

export async function upsertMoneyAccount(a: {
  userId: number;
  clientId: string;
  name: string;
  kind: string;
  openingMinor: number;
  cashbackPercent: number;
  /** Undefined from an older phone that does not know colours: the stored one is kept. */
  color?: string | null;
  updatedAt: string;
  deletedAt: string | null;
}): Promise<void> {
  await ensureMoneyAccountColor();
  const keepColor = a.color === undefined;
  await sql`
    INSERT INTO money_accounts
      (user_id, client_id, name, kind, opening_minor, cashback_percent, color, updated_at, deleted_at)
    VALUES (
      ${a.userId}, ${a.clientId}, ${a.name}, ${a.kind}, ${a.openingMinor}, ${a.cashbackPercent},
      ${a.color ?? null}, ${a.updatedAt}, ${a.deletedAt}
    )
    ON CONFLICT (user_id, client_id) DO UPDATE SET
      name = EXCLUDED.name,
      kind = EXCLUDED.kind,
      opening_minor = EXCLUDED.opening_minor,
      cashback_percent = EXCLUDED.cashback_percent,
      color = CASE WHEN ${keepColor} THEN money_accounts.color ELSE EXCLUDED.color END,
      updated_at = EXCLUDED.updated_at,
      deleted_at = EXCLUDED.deleted_at,
      seq = nextval(pg_get_serial_sequence('money_accounts', 'seq'))
    WHERE EXCLUDED.updated_at > money_accounts.updated_at
  `;
}

export async function upsertMoneySettings(s: {
  userId: number;
  weeklyBudgetMinor: number;
  monthlyBudgetMinor: number;
  updatedAt: string;
}): Promise<void> {
  await sql`
    INSERT INTO money_settings (user_id, weekly_budget_minor, monthly_budget_minor, updated_at)
    VALUES (${s.userId}, ${s.weeklyBudgetMinor}, ${s.monthlyBudgetMinor}, ${s.updatedAt})
    ON CONFLICT (user_id) DO UPDATE SET
      weekly_budget_minor = EXCLUDED.weekly_budget_minor,
      monthly_budget_minor = EXCLUDED.monthly_budget_minor,
      updated_at = EXCLUDED.updated_at
    WHERE EXCLUDED.updated_at > money_settings.updated_at
  `;
}

export async function getMoneySettings(userId: number): Promise<MoneySettingsRow | null> {
  const rows = await sql`
    SELECT weekly_budget_minor, monthly_budget_minor, updated_at FROM money_settings WHERE user_id = ${userId}
  `;
  const row = rows[0];
  return row
    ? {
        weekly_budget_minor: Number(row.weekly_budget_minor),
        monthly_budget_minor: Number(row.monthly_budget_minor),
        updated_at: row.updated_at as string,
      }
    : null;
}

// The website lists what is alive; the phone's pull asks for everything after a
// cursor, tombstones included, because a device that never hears about a
// removal keeps pushing the row it believes is still there.

export async function listMoneyEntries(userId: number): Promise<MoneyEntryRow[]> {
  const rows = await sql`
    SELECT * FROM money_entries WHERE user_id = ${userId} AND deleted_at IS NULL
    ORDER BY local_date DESC, created_at DESC, id DESC
  `;
  return rows.map((r) => asMoney(r as MoneyEntryRow));
}

export async function listMoneySubscriptions(userId: number): Promise<MoneySubscriptionRow[]> {
  const rows = await sql`
    SELECT * FROM money_subscriptions WHERE user_id = ${userId} AND deleted_at IS NULL ORDER BY name ASC
  `;
  return rows.map((r) => asMoney(r as MoneySubscriptionRow));
}

export async function listMoneyAccounts(userId: number): Promise<MoneyAccountRow[]> {
  await ensureMoneyAccountColor();
  const rows = await sql`
    SELECT * FROM money_accounts WHERE user_id = ${userId} AND deleted_at IS NULL ORDER BY id ASC
  `;
  return rows.map((r) => asMoney(r as MoneyAccountRow));
}

export async function moneyEntriesAfterSeq(userId: number, seq: number): Promise<MoneyEntryRow[]> {
  const rows = await sql`SELECT * FROM money_entries WHERE user_id = ${userId} AND seq > ${seq} ORDER BY seq ASC`;
  return rows.map((r) => asMoney(r as MoneyEntryRow));
}

export async function moneySubscriptionsAfterSeq(userId: number, seq: number): Promise<MoneySubscriptionRow[]> {
  const rows = await sql`SELECT * FROM money_subscriptions WHERE user_id = ${userId} AND seq > ${seq} ORDER BY seq ASC`;
  return rows.map((r) => asMoney(r as MoneySubscriptionRow));
}

export async function moneyAccountsAfterSeq(userId: number, seq: number): Promise<MoneyAccountRow[]> {
  await ensureMoneyAccountColor();
  const rows = await sql`SELECT * FROM money_accounts WHERE user_id = ${userId} AND seq > ${seq} ORDER BY seq ASC`;
  return rows.map((r) => asMoney(r as MoneyAccountRow));
}

/**
 * An account renamed on the website. Entries (both ends of a transfer) and
 * subscriptions name their account as text, so the rename has to carry them, and each carried row is a real edit:
 * it moves to the end of the sequence and takes the new time, or the phone
 * would keep showing the old name on every one of them.
 */
export async function renameMoneyAccount(userId: number, from: string, to: string, updatedAt: string): Promise<void> {
  await sql`
    UPDATE money_entries
    SET account = CASE WHEN account = ${from} THEN ${to} ELSE account END,
        to_account = CASE WHEN to_account = ${from} THEN ${to} ELSE to_account END,
        updated_at = ${updatedAt},
        seq = nextval(pg_get_serial_sequence('money_entries', 'seq'))
    WHERE user_id = ${userId} AND (account = ${from} OR to_account = ${from}) AND deleted_at IS NULL
  `;
  await sql`
    UPDATE money_subscriptions
    SET account = ${to}, updated_at = ${updatedAt},
        seq = nextval(pg_get_serial_sequence('money_subscriptions', 'seq'))
    WHERE user_id = ${userId} AND account = ${from} AND deleted_at IS NULL
  `;
}

// Removals made on the website. Each is an edit like any other: stamped, and
// moved to the end of the sequence so the phone hears about it.

export async function tombstoneMoneyEntry(userId: number, clientId: string, at: string): Promise<void> {
  await sql`
    UPDATE money_entries
    SET deleted_at = ${at}, updated_at = ${at},
        seq = nextval(pg_get_serial_sequence('money_entries', 'seq'))
    WHERE user_id = ${userId} AND client_id = ${clientId} AND deleted_at IS NULL
  `;
}

export async function tombstoneMoneyAccount(userId: number, clientId: string, at: string): Promise<void> {
  await sql`
    UPDATE money_accounts
    SET deleted_at = ${at}, updated_at = ${at},
        seq = nextval(pg_get_serial_sequence('money_accounts', 'seq'))
    WHERE user_id = ${userId} AND client_id = ${clientId} AND deleted_at IS NULL
  `;
}

/** Ending keeps the past payments on the calendar; the row stays. */
export async function endMoneySubscription(userId: number, clientId: string, at: string): Promise<void> {
  await sql`
    UPDATE money_subscriptions
    SET ended_at = ${at}, updated_at = ${at},
        seq = nextval(pg_get_serial_sequence('money_subscriptions', 'seq'))
    WHERE user_id = ${userId} AND client_id = ${clientId} AND deleted_at IS NULL AND ended_at IS NULL
  `;
}

// Undo for the three above. Stamped later than the removal it reverses, so it
// wins on the phone too, by the same newer-edit rule.

export async function restoreMoneyEntry(userId: number, clientId: string, at: string): Promise<void> {
  await sql`
    UPDATE money_entries
    SET deleted_at = NULL, updated_at = ${at},
        seq = nextval(pg_get_serial_sequence('money_entries', 'seq'))
    WHERE user_id = ${userId} AND client_id = ${clientId} AND deleted_at IS NOT NULL
  `;
}

/** Not if a live account has taken the name meanwhile: entries find their account by name. */
export async function restoreMoneyAccount(userId: number, clientId: string, at: string): Promise<void> {
  await sql`
    UPDATE money_accounts AS a
    SET deleted_at = NULL, updated_at = ${at},
        seq = nextval(pg_get_serial_sequence('money_accounts', 'seq'))
    WHERE a.user_id = ${userId} AND a.client_id = ${clientId} AND a.deleted_at IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM money_accounts b
        WHERE b.user_id = ${userId} AND b.deleted_at IS NULL AND b.name = a.name
      )
  `;
}

export async function reopenMoneySubscription(userId: number, clientId: string, at: string): Promise<void> {
  await sql`
    UPDATE money_subscriptions
    SET ended_at = NULL, updated_at = ${at},
        seq = nextval(pg_get_serial_sequence('money_subscriptions', 'seq'))
    WHERE user_id = ${userId} AND client_id = ${clientId} AND deleted_at IS NULL AND ended_at IS NOT NULL
  `;
}

// ---- calendar --------------------------------------------------------------

export type CalendarSlotRow = {
  id: number;
  seq: number;
  user_id: number;
  client_id: string;
  local_date: string;
  /** 9 to 23 for an hour, null for the line about the whole day. */
  hour: number | null;
  plan: string;
  actual: string;
  /** The plan happened as planned: the one-tap tick. */
  done: boolean;
  updated_at: string;
};

export async function calendarSlotsBetween(userId: number, from: string, to: string): Promise<CalendarSlotRow[]> {
  const rows = await sql`
    SELECT * FROM calendar_slots
    WHERE user_id = ${userId} AND local_date >= ${from} AND local_date <= ${to}
    ORDER BY local_date, hour NULLS LAST
  `;
  return rows as CalendarSlotRow[];
}

export async function calendarSlotsAfterSeq(userId: number, seq: number): Promise<CalendarSlotRow[]> {
  const rows = await sql`SELECT * FROM calendar_slots WHERE user_id = ${userId} AND seq > ${seq} ORDER BY seq ASC`;
  return rows as CalendarSlotRow[];
}

/** Keeps whichever side's edit is newer, as money does. */
export async function upsertCalendarSlot(s: {
  userId: number;
  clientId: string;
  localDate: string;
  hour: number | null;
  plan: string;
  actual: string;
  done: boolean;
  updatedAt: string;
}): Promise<void> {
  await sql`
    INSERT INTO calendar_slots (user_id, client_id, local_date, hour, plan, actual, done, updated_at)
    VALUES (${s.userId}, ${s.clientId}, ${s.localDate}, ${s.hour}, ${s.plan}, ${s.actual}, ${s.done}, ${s.updatedAt})
    ON CONFLICT (user_id, client_id) DO UPDATE SET
      plan = EXCLUDED.plan,
      actual = EXCLUDED.actual,
      done = EXCLUDED.done,
      updated_at = EXCLUDED.updated_at,
      seq = nextval(pg_get_serial_sequence('calendar_slots', 'seq'))
    WHERE EXCLUDED.updated_at > calendar_slots.updated_at
  `;
}

// ---- calendar morning summary ----------------------------------------------
// One row per account: whether the morning summary is on, at what local
// minute, in which timezone (the browser's, noted when the calendar opens or
// the setting is saved), and the local day it last went out, so a cron that
// runs more than once a day still sends once.

export type CalendarMorningRow = {
  user_id: number;
  enabled: boolean;
  minute: number;
  time_zone: string;
  last_sent_on: string | null;
};

let calendarMorningTable: Promise<void> | null = null;

/** Created on first use, like ensureHabitGoalColumns, so the live site never waits on init-db. */
export function ensureCalendarMorningTable(): Promise<void> {
  calendarMorningTable ??= (async () => {
    await sql`
      CREATE TABLE IF NOT EXISTS calendar_morning (
        user_id INTEGER PRIMARY KEY REFERENCES users(id),
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        minute INTEGER NOT NULL DEFAULT 450,
        time_zone TEXT NOT NULL DEFAULT 'UTC',
        last_sent_on TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;
  })().catch((e) => {
    calendarMorningTable = null;
    throw e;
  });
  return calendarMorningTable;
}

/** Every account, with the defaults (on, 07:30, UTC) for one that never chose. */
export async function listCalendarMorning(): Promise<CalendarMorningRow[]> {
  await ensureCalendarMorningTable();
  const rows = await sql`
    SELECT u.id AS user_id,
           COALESCE(m.enabled, TRUE) AS enabled,
           COALESCE(m.minute, 450) AS minute,
           COALESCE(m.time_zone, 'UTC') AS time_zone,
           m.last_sent_on
    FROM users u LEFT JOIN calendar_morning m ON m.user_id = u.id
    ORDER BY u.id
  `;
  return rows as CalendarMorningRow[];
}

export async function getCalendarMorning(userId: number): Promise<CalendarMorningRow> {
  await ensureCalendarMorningTable();
  const rows = await sql`SELECT user_id, enabled, minute, time_zone, last_sent_on FROM calendar_morning WHERE user_id = ${userId}`;
  return (rows[0] as CalendarMorningRow | undefined) ?? { user_id: userId, enabled: true, minute: 450, time_zone: "UTC", last_sent_on: null };
}

export async function saveCalendarMorning(userId: number, s: { enabled: boolean; minute: number; timeZone: string }): Promise<void> {
  await ensureCalendarMorningTable();
  await sql`
    INSERT INTO calendar_morning (user_id, enabled, minute, time_zone, updated_at)
    VALUES (${userId}, ${s.enabled}, ${s.minute}, ${s.timeZone}, now())
    ON CONFLICT (user_id) DO UPDATE SET
      enabled = EXCLUDED.enabled, minute = EXCLUDED.minute, time_zone = EXCLUDED.time_zone, updated_at = now()
  `;
}

/** The browser's zone, written only when it changed. */
export async function noteCalendarTimeZone(userId: number, timeZone: string): Promise<void> {
  await ensureCalendarMorningTable();
  await sql`
    INSERT INTO calendar_morning (user_id, time_zone) VALUES (${userId}, ${timeZone})
    ON CONFLICT (user_id) DO UPDATE SET time_zone = EXCLUDED.time_zone, updated_at = now()
    WHERE calendar_morning.time_zone IS DISTINCT FROM EXCLUDED.time_zone
  `;
}

/**
 * Claims today's summary before it is sent: true only for the run that moved
 * last_sent_on, so two overlapping runs cannot both send.
 */
export async function claimCalendarMorning(userId: number, localDate: string): Promise<boolean> {
  await ensureCalendarMorningTable();
  const rows = await sql`
    INSERT INTO calendar_morning (user_id, last_sent_on) VALUES (${userId}, ${localDate})
    ON CONFLICT (user_id) DO UPDATE SET last_sent_on = EXCLUDED.last_sent_on
    WHERE calendar_morning.last_sent_on IS DISTINCT FROM EXCLUDED.last_sent_on
    RETURNING user_id
  `;
  return rows.length > 0;
}

// ---- book exams ------------------------------------------------------------
// The same shape as an idea's test rows (idea_reviews, idea_answers,
// idea_attempts), keyed by book. Questions are book_questions at ordinal 0.

/** The section_ordinal that marks a question as the book's exam, not a chapter's. */
export const BOOK_EXAM_ORDINAL = 0;

export type BookExamRow = {
  id: number;
  seq: number;
  user_id: number;
  book_client_id: string;
  client_id: string;
  test_index: number;
  score: number;
  completed_at: string;
};

export type BookExamAttemptRow = {
  id: number;
  user_id: number;
  book_client_id: string;
  review_client_id: string;
  question_client_id: string;
  chosen_index: number;
  correct: boolean;
  answered_at: string;
};

export async function listBookExams(userId: number): Promise<BookExamRow[]> {
  const rows = await sql`SELECT * FROM book_exams WHERE user_id = ${userId} ORDER BY completed_at ASC`;
  return rows as BookExamRow[];
}

/** How many exam questions each book has, by slug. */
export async function bookExamQuestionCounts(userId: number): Promise<Map<string, number>> {
  const rows = await sql`
    SELECT book_client_id, count(*)::int AS n FROM book_questions
    WHERE user_id = ${userId} AND section_ordinal = ${BOOK_EXAM_ORDINAL} AND deleted_at IS NULL
    GROUP BY book_client_id
  `;
  return new Map((rows as { book_client_id: string; n: number }[]).map((r) => [r.book_client_id, r.n]));
}

export async function listBookExamAnswers(
  userId: number,
  bookClientId: string,
): Promise<{ question_client_id: string; correct: boolean; test_index: number }[]> {
  const rows = await sql`
    SELECT question_client_id, correct, test_index FROM book_exam_answers
    WHERE user_id = ${userId} AND book_client_id = ${bookClientId}
  `;
  return rows as { question_client_id: string; correct: boolean; test_index: number }[];
}

/** First tap wins, as with an idea's test. */
export async function recordBookExamAttempt(params: {
  userId: number;
  bookClientId: string;
  reviewClientId: string;
  questionClientId: string;
  chosenIndex: number;
  correct: boolean;
}): Promise<BookExamAttemptRow> {
  const { userId, bookClientId, reviewClientId, questionClientId, chosenIndex, correct } = params;
  await sql`
    INSERT INTO book_exam_attempts
      (user_id, book_client_id, review_client_id, question_client_id, chosen_index, correct)
    VALUES (${userId}, ${bookClientId}, ${reviewClientId}, ${questionClientId}, ${chosenIndex}, ${correct})
    ON CONFLICT (user_id, review_client_id, question_client_id) DO NOTHING
  `;
  const rows = await sql`
    SELECT * FROM book_exam_attempts
    WHERE user_id = ${userId} AND review_client_id = ${reviewClientId} AND question_client_id = ${questionClientId}
  `;
  return rows[0] as BookExamAttemptRow;
}

export async function listBookExamAttempts(userId: number, reviewClientId: string): Promise<BookExamAttemptRow[]> {
  const rows = await sql`
    SELECT * FROM book_exam_attempts
    WHERE user_id = ${userId} AND review_client_id = ${reviewClientId}
    ORDER BY answered_at ASC
  `;
  return rows as BookExamAttemptRow[];
}

export async function clearBookExamAttempts(userId: number, reviewClientId: string): Promise<void> {
  await sql`DELETE FROM book_exam_attempts WHERE user_id = ${userId} AND review_client_id = ${reviewClientId}`;
}

export async function recordBookExam(params: {
  userId: number;
  bookClientId: string;
  reviewClientId: string;
  testIndex: number;
  score: number;
  answers: { questionClientId: string; correct: boolean }[];
}): Promise<void> {
  const { userId, bookClientId, reviewClientId, testIndex, score, answers } = params;
  await sql`
    INSERT INTO book_exams (user_id, book_client_id, client_id, test_index, score)
    VALUES (${userId}, ${bookClientId}, ${reviewClientId}, ${testIndex}, ${score})
    ON CONFLICT (user_id, book_client_id, test_index) DO NOTHING
  `;
  for (const answer of answers) {
    await sql`
      INSERT INTO book_exam_answers
        (user_id, book_client_id, review_client_id, question_client_id, test_index, correct)
      VALUES (${userId}, ${bookClientId}, ${reviewClientId}, ${answer.questionClientId}, ${testIndex}, ${answer.correct})
      ON CONFLICT (user_id, review_client_id, question_client_id) DO NOTHING
    `;
  }
}

// ---- the jar ---------------------------------------------------------------

export type JarGoalRow = {
  seq: number;
  client_id: string;
  slot: number;
  name: string;
  price_minor: number;
  link: string | null;
  photo_url: string | null;
  current_price_minor: number | null;
  price_checked_at: string | null;
  price_error: string | null;
  claimed_at: string | null;
  claimed_price_minor: number | null;
  retired_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

const asJarGoal = (r: Record<string, unknown>): JarGoalRow => ({
  seq: Number(r.seq),
  client_id: r.client_id as string,
  slot: Number(r.slot),
  name: r.name as string,
  price_minor: Number(r.price_minor),
  link: (r.link as string | null) ?? null,
  photo_url: (r.photo_url as string | null) ?? null,
  current_price_minor: num(r.current_price_minor),
  price_checked_at: (r.price_checked_at as string | null) ?? null,
  price_error: (r.price_error as string | null) ?? null,
  claimed_at: (r.claimed_at as string | null) ?? null,
  claimed_price_minor: num(r.claimed_price_minor),
  retired_at: (r.retired_at as string | null) ?? null,
  created_at: r.created_at as string,
  updated_at: r.updated_at as string,
  deleted_at: (r.deleted_at as string | null) ?? null,
});

const JAR_COLUMNS = `seq, client_id, slot, name, price_minor, link, photo_url, current_price_minor, price_checked_at,
  price_error, claimed_at, claimed_price_minor, retired_at, created_at, updated_at, deleted_at`;

/**
 * The newer edit wins. The watched price is the server's and survives an edit,
 * unless the edit changed the typed price: then it was a price for something
 * else, and the next check starts over.
 */
/**
 * The Jar's tables, created on first use so the Jar works on a database
 * init-db has not been re-run on since it shipped. Once per server instance.
 */
let jarTables: Promise<void> | null = null;

export function ensureJarTables(): Promise<void> {
  jarTables ??= (async () => {
    await sql`
      CREATE TABLE IF NOT EXISTS jar_goals (
        id SERIAL PRIMARY KEY,
        seq BIGSERIAL,
        user_id INTEGER NOT NULL REFERENCES users(id),
        client_id TEXT NOT NULL,
        slot SMALLINT NOT NULL,
        name TEXT NOT NULL,
        price_minor BIGINT NOT NULL,
        link TEXT,
        photo_url TEXT,
        current_price_minor BIGINT,
        notified_price_minor BIGINT,
        price_checked_at TIMESTAMPTZ,
        price_error TEXT,
        claimed_at TIMESTAMPTZ,
        claimed_price_minor BIGINT,
        retired_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        deleted_at TIMESTAMPTZ
      )`;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS jar_goals_user_client_idx ON jar_goals (user_id, client_id)`;
    await sql`CREATE INDEX IF NOT EXISTS jar_goals_seq_idx ON jar_goals (user_id, seq)`;
    await sql`
      CREATE TABLE IF NOT EXISTS jar_weeks (
        user_id INTEGER NOT NULL REFERENCES users(id),
        week_start TEXT NOT NULL,
        limit_minor BIGINT NOT NULL,
        PRIMARY KEY (user_id, week_start)
      )`;
    await sql`
      CREATE TABLE IF NOT EXISTS jar_settings (
        user_id INTEGER PRIMARY KEY REFERENCES users(id),
        start_date TEXT NOT NULL
      )`;
  })().catch((e) => {
    jarTables = null;
    throw e;
  });
  return jarTables;
}

export async function upsertJarGoal(g: {
  userId: number;
  clientId: string;
  slot: number;
  name: string;
  priceMinor: number;
  link: string | null;
  photoUrl: string | null;
  createdAt: string | null;
  claimedAt: string | null;
  claimedPriceMinor: number | null;
  retiredAt: string | null;
  updatedAt: string;
  deletedAt: string | null;
}): Promise<void> {
  await sql`
    INSERT INTO jar_goals
      (user_id, client_id, slot, name, price_minor, link, photo_url, claimed_at, claimed_price_minor,
       retired_at, created_at, updated_at, deleted_at)
    VALUES (
      ${g.userId}, ${g.clientId}, ${g.slot}, ${g.name}, ${g.priceMinor}, ${g.link}, ${g.photoUrl},
      ${g.claimedAt}, ${g.claimedPriceMinor}, ${g.retiredAt}, ${g.createdAt ?? g.updatedAt}, ${g.updatedAt}, ${g.deletedAt}
    )
    ON CONFLICT (user_id, client_id) DO UPDATE SET
      slot = EXCLUDED.slot,
      name = EXCLUDED.name,
      link = EXCLUDED.link,
      photo_url = COALESCE(EXCLUDED.photo_url, jar_goals.photo_url),
      current_price_minor = CASE WHEN EXCLUDED.price_minor = jar_goals.price_minor AND EXCLUDED.link IS NOT DISTINCT FROM jar_goals.link
        THEN jar_goals.current_price_minor END,
      notified_price_minor = CASE WHEN EXCLUDED.price_minor = jar_goals.price_minor AND EXCLUDED.link IS NOT DISTINCT FROM jar_goals.link
        THEN jar_goals.notified_price_minor END,
      price_error = CASE WHEN EXCLUDED.link IS NOT DISTINCT FROM jar_goals.link THEN jar_goals.price_error END,
      price_minor = EXCLUDED.price_minor,
      claimed_at = EXCLUDED.claimed_at,
      claimed_price_minor = EXCLUDED.claimed_price_minor,
      retired_at = EXCLUDED.retired_at,
      updated_at = EXCLUDED.updated_at,
      deleted_at = EXCLUDED.deleted_at,
      seq = nextval(pg_get_serial_sequence('jar_goals', 'seq'))
    WHERE EXCLUDED.updated_at > jar_goals.updated_at
  `;
}

export async function getJarGoal(userId: number, clientId: string): Promise<JarGoalRow | null> {
  const rows = await sql(`SELECT ${JAR_COLUMNS} FROM jar_goals WHERE user_id = $1 AND client_id = $2`, [userId, clientId]);
  return rows[0] ? asJarGoal(rows[0]) : null;
}

/** Every goal not deleted: the live path and the trophy shelf both come from these. */
export async function listJarGoals(userId: number): Promise<JarGoalRow[]> {
  const rows = await sql(`SELECT ${JAR_COLUMNS} FROM jar_goals WHERE user_id = $1 AND deleted_at IS NULL ORDER BY slot, created_at`, [userId]);
  return rows.map(asJarGoal);
}

export async function jarGoalsAfterSeq(userId: number, seq: number): Promise<JarGoalRow[]> {
  const rows = await sql(`SELECT ${JAR_COLUMNS} FROM jar_goals WHERE user_id = $1 AND seq > $2 ORDER BY seq ASC`, [userId, seq]);
  return rows.map(asJarGoal);
}

/** Moves a goal on (claimed, unclaimed, retired, deleted) as an edit, so the phone hears of it. */
export async function patchJarGoal(
  userId: number,
  clientId: string,
  at: string,
  patch: { claimedAt?: string | null; claimedPriceMinor?: number | null; retiredAt?: string | null; deletedAt?: string | null },
): Promise<void> {
  const has = (k: keyof typeof patch) => (k in patch ? 1 : 0);
  await sql`
    UPDATE jar_goals SET
      claimed_at = CASE WHEN ${has("claimedAt")} = 1 THEN ${patch.claimedAt ?? null}::timestamptz ELSE claimed_at END,
      claimed_price_minor = CASE WHEN ${has("claimedPriceMinor")} = 1 THEN ${patch.claimedPriceMinor ?? null}::bigint ELSE claimed_price_minor END,
      retired_at = CASE WHEN ${has("retiredAt")} = 1 THEN ${patch.retiredAt ?? null}::timestamptz ELSE retired_at END,
      deleted_at = CASE WHEN ${has("deletedAt")} = 1 THEN ${patch.deletedAt ?? null}::timestamptz ELSE deleted_at END,
      updated_at = ${at},
      seq = nextval(pg_get_serial_sequence('jar_goals', 'seq'))
    WHERE user_id = ${userId} AND client_id = ${clientId}
  `;
}

/** "New goals": every live goal leaves the path. Claimed ones stay on the shelf. */
export async function retireJarGoals(userId: number, at: string): Promise<void> {
  await sql`
    UPDATE jar_goals SET retired_at = ${at}, updated_at = ${at}, seq = nextval(pg_get_serial_sequence('jar_goals', 'seq'))
    WHERE user_id = ${userId} AND retired_at IS NULL AND deleted_at IS NULL
  `;
}

export async function setJarPhoto(userId: number, clientId: string, url: string, at: string): Promise<void> {
  await sql`
    UPDATE jar_goals SET photo_url = ${url}, updated_at = GREATEST(updated_at, ${at}::timestamptz),
      seq = nextval(pg_get_serial_sequence('jar_goals', 'seq'))
    WHERE user_id = ${userId} AND client_id = ${clientId}
  `;
}

export async function listJarWeeks(userId: number): Promise<Record<string, number>> {
  const rows = await sql`SELECT week_start, limit_minor FROM jar_weeks WHERE user_id = ${userId}`;
  return Object.fromEntries(rows.map((r) => [r.week_start as string, Number(r.limit_minor)]));
}

/** First write wins: a week's limit, once written, is what the Jar was paid on. */
export async function insertJarWeeks(userId: number, weeks: { weekStart: string; limitMinor: number }[]): Promise<void> {
  if (weeks.length === 0) return;
  await sql.transaction(
    weeks.map((w) => sql`
      INSERT INTO jar_weeks (user_id, week_start, limit_minor) VALUES (${userId}, ${w.weekStart}, ${w.limitMinor})
      ON CONFLICT (user_id, week_start) DO NOTHING
    `),
  );
}

export async function getJarStart(userId: number): Promise<string | null> {
  const rows = await sql`SELECT start_date FROM jar_settings WHERE user_id = ${userId}`;
  return (rows[0]?.start_date as string | undefined) ?? null;
}

/** The earlier day wins, so two devices that started apart agree on the first. */
export async function startJar(userId: number, day: string): Promise<void> {
  await sql`
    INSERT INTO jar_settings (user_id, start_date) VALUES (${userId}, ${day})
    ON CONFLICT (user_id) DO UPDATE SET start_date = LEAST(jar_settings.start_date, EXCLUDED.start_date)
  `;
}

// ---- the price watcher -------------------------------------------------------

export type WatchedGoal = JarGoalRow & { user_id: number; notified_price_minor: number | null };

/** Live, unclaimed goals with a link, least recently checked first. */
export async function goalsToWatch(limit: number): Promise<WatchedGoal[]> {
  const rows = await sql(
    `SELECT user_id, notified_price_minor, ${JAR_COLUMNS} FROM jar_goals
     WHERE link IS NOT NULL AND claimed_at IS NULL AND retired_at IS NULL AND deleted_at IS NULL
     ORDER BY price_checked_at ASC NULLS FIRST LIMIT $1`,
    [limit],
  );
  return rows.map((r) => ({ ...asJarGoal(r), user_id: Number(r.user_id), notified_price_minor: num(r.notified_price_minor) }));
}

/**
 * A check's result. Moves seq only when the price changed, so the phone pulls
 * a new price and not every quiet check. The link is matched too: an edit that
 * changed the link while the shop was being read wins over this.
 */
export async function recordPriceCheck(r: {
  userId: number;
  clientId: string;
  link: string;
  priceMinor: number | null;
  error: string | null;
  notifiedPriceMinor?: number;
}): Promise<void> {
  await sql`
    UPDATE jar_goals SET
      current_price_minor = COALESCE(${r.priceMinor}::bigint, current_price_minor),
      notified_price_minor = COALESCE(${r.notifiedPriceMinor ?? null}::bigint, notified_price_minor),
      price_error = ${r.error},
      price_checked_at = now(),
      seq = CASE WHEN ${r.priceMinor}::bigint IS DISTINCT FROM current_price_minor AND ${r.priceMinor}::bigint IS NOT NULL
        THEN nextval(pg_get_serial_sequence('jar_goals', 'seq')) ELSE seq END
    WHERE user_id = ${r.userId} AND client_id = ${r.clientId} AND link = ${r.link}
  `;
}

/** Every goal, removed ones too: the phone has to hear about a removal to stop showing it. */
export async function allJarGoals(userId: number): Promise<JarGoalRow[]> {
  const rows = await sql(`SELECT ${JAR_COLUMNS} FROM jar_goals WHERE user_id = $1 ORDER BY slot, created_at`, [userId]);
  return rows.map(asJarGoal);
}

import { neon } from "@neondatabase/serverless";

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
 * A candidate is a quote you wrote down, not a lesson you took on, and every
 * caller of this wants the second thing: the browse pages, the stats, the
 * habits that hang off a lesson, the review that has to find the announced
 * one. Filtering here rather than at each call site means a new page cannot
 * accidentally start showing the reading pile as though it were the journal.
 *
 * Sync deliberately does not go through this: entriesAfterSeq returns
 * candidates too, because the phone has to hear about them.
 */
export async function listEntries(userId: number): Promise<EntryRow[]> {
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

/** Captured but not committed: the reading pile, deliberately outside the queue. */
export async function listCandidates(userId: number): Promise<EntryRow[]> {
  const rows = await sql`
    SELECT * FROM entries
    WHERE user_id = ${userId} AND committed_at IS NULL
    ORDER BY created_at DESC
  `;
  return rows as EntryRow[];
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
 * A build that predates the pile has no idea what committed_at means, so it
 * would fold a candidate straight into its queue and start reviewing quotes
 * you had explicitly not taken on — with the two surfaces then disagreeing
 * about what is due. Holding them back costs nothing, because committing
 * re-issues the row's seq: an entry reaches the phone the moment it becomes a
 * lesson, fully formed.
 *
 * A client that does understand the pile asks for it.
 */
export async function entriesAfterSeq(
  userId: number,
  seq: number,
  includeCandidates = false,
): Promise<EntryRow[]> {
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
};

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
    UPDATE habits SET archived_at = ${params.archivedAt}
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
}): Promise<HabitVersionRow> {
  const rows = await sql`
    INSERT INTO habit_versions
      (user_id, client_id, habit_client_id, major, minor, patch, title, note, at_time, created_at)
    VALUES (
      ${version.userId}, ${version.clientId}, ${version.habitClientId},
      ${version.major}, ${version.minor}, ${version.patch},
      ${version.title}, ${version.note ?? null}, ${version.atTime ?? null},
      ${version.createdAt ?? new Date().toISOString()}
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
}): Promise<HabitCompletionRow> {
  const rows = await sql`
    INSERT INTO habit_completions
      (user_id, client_id, habit_client_id, version_client_id, local_date, deleted_at, created_at)
    VALUES (
      ${completion.userId}, ${completion.clientId}, ${completion.habitClientId},
      ${completion.versionClientId ?? null}, ${completion.localDate},
      ${completion.deletedAt ?? null}, ${completion.createdAt ?? new Date().toISOString()}
    )
    ON CONFLICT (user_id, habit_client_id, local_date) DO UPDATE SET
      deleted_at = EXCLUDED.deleted_at,
      version_client_id = COALESCE(EXCLUDED.version_client_id, habit_completions.version_client_id)
    RETURNING *
  `;
  return rows[0] as HabitCompletionRow;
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

/** Everyone with an account, for the hourly promotion run. */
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

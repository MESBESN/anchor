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
  client_id: string;
  lesson: string;
  quote: string;
  author: string | null;
  happened: string | null;
  felt: string | null;
  retired: boolean;
  origin: string;
  created_at: string;
  user_id: number | null;
};

export type ReviewRow = {
  id: number;
  client_id: string;
  entry_client_id: string;
  appearance_index: number;
  rating: number;
  created_at: string;
  user_id: number | null;
};

export async function listEntries(userId: number): Promise<EntryRow[]> {
  const rows = await sql`
    SELECT * FROM entries WHERE user_id = ${userId} ORDER BY created_at DESC
  `;
  return rows as EntryRow[];
}

export async function insertEntry(entry: {
  userId: number;
  clientId: string;
  lesson: string;
  quote: string;
  author?: string | null;
  happened?: string | null;
  felt?: string | null;
  origin: string;
  createdAt?: string;
}): Promise<EntryRow> {
  const rows = await sql`
    INSERT INTO entries (user_id, client_id, lesson, quote, author, happened, felt, origin, created_at)
    VALUES (
      ${entry.userId}, ${entry.clientId}, ${entry.lesson}, ${entry.quote},
      ${entry.author ?? null}, ${entry.happened ?? null}, ${entry.felt ?? null},
      ${entry.origin}, ${entry.createdAt ?? new Date().toISOString()}
    )
    ON CONFLICT (client_id) DO NOTHING
    RETURNING *
  `;
  if (rows[0]) return rows[0] as EntryRow;
  const existing = await sql`SELECT * FROM entries WHERE client_id = ${entry.clientId}`;
  return existing[0] as EntryRow;
}

export async function insertReview(review: {
  userId: number;
  clientId: string;
  entryClientId: string;
  appearanceIndex: number;
  rating: number;
  createdAt?: string;
}): Promise<ReviewRow | null> {
  const rows = await sql`
    INSERT INTO reviews (user_id, client_id, entry_client_id, appearance_index, rating, created_at)
    VALUES (
      ${review.userId}, ${review.clientId}, ${review.entryClientId}, ${review.appearanceIndex},
      ${review.rating}, ${review.createdAt ?? new Date().toISOString()}
    )
    ON CONFLICT (client_id) DO NOTHING
    RETURNING *
  `;
  return (rows[0] as ReviewRow) ?? null;
}

export async function entriesSince(userId: number, since: string): Promise<EntryRow[]> {
  const rows = await sql`
    SELECT * FROM entries
    WHERE user_id = ${userId} AND created_at > ${since}
    ORDER BY created_at ASC
  `;
  return rows as EntryRow[];
}

export async function reviewsSince(userId: number, since: string): Promise<ReviewRow[]> {
  const rows = await sql`
    SELECT * FROM reviews
    WHERE user_id = ${userId} AND created_at > ${since}
    ORDER BY created_at ASC
  `;
  return rows as ReviewRow[];
}

export async function listReviews(userId: number): Promise<ReviewRow[]> {
  const rows = await sql`
    SELECT * FROM reviews WHERE user_id = ${userId} ORDER BY created_at ASC
  `;
  return rows as ReviewRow[];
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

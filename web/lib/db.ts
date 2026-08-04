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
};

export type ReviewRow = {
  id: number;
  client_id: string;
  entry_client_id: string;
  appearance_index: number;
  rating: number;
  created_at: string;
};

export async function listEntries(): Promise<EntryRow[]> {
  const rows = await sql`SELECT * FROM entries ORDER BY created_at DESC`;
  return rows as EntryRow[];
}

export async function insertEntry(entry: {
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
    INSERT INTO entries (client_id, lesson, quote, author, happened, felt, origin, created_at)
    VALUES (
      ${entry.clientId}, ${entry.lesson}, ${entry.quote},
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
  clientId: string;
  entryClientId: string;
  appearanceIndex: number;
  rating: number;
  createdAt?: string;
}): Promise<ReviewRow | null> {
  const rows = await sql`
    INSERT INTO reviews (client_id, entry_client_id, appearance_index, rating, created_at)
    VALUES (
      ${review.clientId}, ${review.entryClientId}, ${review.appearanceIndex},
      ${review.rating}, ${review.createdAt ?? new Date().toISOString()}
    )
    ON CONFLICT (client_id) DO NOTHING
    RETURNING *
  `;
  return (rows[0] as ReviewRow) ?? null;
}

export async function entriesSince(since: string): Promise<EntryRow[]> {
  const rows = await sql`
    SELECT * FROM entries WHERE created_at > ${since} ORDER BY created_at ASC
  `;
  return rows as EntryRow[];
}

export async function reviewsSince(since: string): Promise<ReviewRow[]> {
  const rows = await sql`
    SELECT * FROM reviews WHERE created_at > ${since} ORDER BY created_at ASC
  `;
  return rows as ReviewRow[];
}

export async function listReviews(): Promise<ReviewRow[]> {
  const rows = await sql`SELECT * FROM reviews ORDER BY created_at ASC`;
  return rows as ReviewRow[];
}

export type PushSubscriptionRow = {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
};

export async function savePushSubscription(sub: {
  endpoint: string;
  p256dh: string;
  auth: string;
}): Promise<void> {
  await sql`
    INSERT INTO push_subscriptions (endpoint, p256dh, auth)
    VALUES (${sub.endpoint}, ${sub.p256dh}, ${sub.auth})
    ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth
  `;
}

export async function deletePushSubscription(endpoint: string): Promise<void> {
  await sql`DELETE FROM push_subscriptions WHERE endpoint = ${endpoint}`;
}

export async function allPushSubscriptions(): Promise<PushSubscriptionRow[]> {
  const rows = await sql`SELECT * FROM push_subscriptions`;
  return rows as PushSubscriptionRow[];
}

export async function removePushSubscriptionById(id: number): Promise<void> {
  await sql`DELETE FROM push_subscriptions WHERE id = ${id}`;
}

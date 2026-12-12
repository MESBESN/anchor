import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { normalizeAnalysis, type NoteAnalysis, type ThoughtNote } from "@/lib/notes";

let cachedSql: NeonQueryFunction<false, false> | null = null;

function getSql(): NeonQueryFunction<false, false> {
  if (cachedSql) return cachedSql;
  const connectionString =
    process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? process.env.DATABASE_URL_UNPOOLED;
  if (!connectionString) {
    throw new Error("DATABASE_URL (or POSTGRES_URL) is not set");
  }
  cachedSql = neon(connectionString, { fetchOptions: { cache: "no-store" } });
  return cachedSql;
}

let notesTableReady: Promise<void> | null = null;

/**
 * Ensures thought_notes exists on databases that haven't re-run `npm run init-db`
 * since Notes shipped. Once per server instance, reset on error.
 */
export function ensureThoughtNotesTable(): Promise<void> {
  notesTableReady ??= (async () => {
    const sql = getSql();
    await sql`
      CREATE TABLE IF NOT EXISTS thought_notes (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id),
        client_id TEXT NOT NULL,
        field TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL DEFAULT '',
        body TEXT NOT NULL DEFAULT '',
        analysis_json JSONB,
        analyzed_body_hash TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        deleted_at TIMESTAMPTZ
      )
    `;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS thought_notes_user_client_idx ON thought_notes (user_id, client_id)`;
    await sql`CREATE INDEX IF NOT EXISTS thought_notes_user_updated_idx ON thought_notes (user_id, updated_at DESC)`;
  })().catch((err) => {
    notesTableReady = null;
    throw err;
  });
  return notesTableReady;
}

function toIso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "string" && v.trim()) {
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return new Date().toISOString();
}

function toNullableIso(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "string" && v.trim()) {
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return null;
}

function mapRow(row: Record<string, unknown>): ThoughtNote {
  const analysis = row.analysis_json
    ? normalizeAnalysis(row.analysis_json, { provider: "AI", model: "" })
    : null;
  return {
    client_id: String(row.client_id),
    field: typeof row.field === "string" ? row.field : "",
    title: typeof row.title === "string" ? row.title : "",
    body: typeof row.body === "string" ? row.body : "",
    analysis,
    analyzed_body_hash:
      typeof row.analyzed_body_hash === "string" && row.analyzed_body_hash
        ? row.analyzed_body_hash
        : null,
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
    deleted_at: toNullableIso(row.deleted_at),
  };
}

export async function listActiveNotes(userId: number): Promise<ThoughtNote[]> {
  await ensureThoughtNotesTable();
  const sql = getSql();
  const rows = await sql`
    SELECT client_id, field, title, body, analysis_json, analyzed_body_hash, created_at, updated_at, deleted_at
    FROM thought_notes
    WHERE user_id = ${userId} AND deleted_at IS NULL
    ORDER BY updated_at DESC
  `;
  return rows.map((r) => mapRow(r as Record<string, unknown>));
}

export async function listAllNotesForSync(userId: number): Promise<ThoughtNote[]> {
  await ensureThoughtNotesTable();
  const sql = getSql();
  const rows = await sql`
    SELECT client_id, field, title, body, analysis_json, analyzed_body_hash, created_at, updated_at, deleted_at
    FROM thought_notes
    WHERE user_id = ${userId}
    ORDER BY updated_at DESC
  `;
  return rows.map((r) => mapRow(r as Record<string, unknown>));
}

export async function getNoteByClientId(userId: number, clientId: string): Promise<ThoughtNote | null> {
  await ensureThoughtNotesTable();
  const sql = getSql();
  const rows = await sql`
    SELECT client_id, field, title, body, analysis_json, analyzed_body_hash, created_at, updated_at, deleted_at
    FROM thought_notes
    WHERE user_id = ${userId} AND client_id = ${clientId}
    LIMIT 1
  `;
  return rows[0] ? mapRow(rows[0] as Record<string, unknown>) : null;
}

export async function upsertThoughtNote(params: {
  userId: number;
  clientId: string;
  field: string;
  title: string;
  body: string;
  createdAt: string | null;
  updatedAt: string;
  deletedAt: string | null;
  forceOverwrite?: boolean;
}): Promise<ThoughtNote> {
  await ensureThoughtNotesTable();
  const sql = getSql();
  const created = params.createdAt ?? params.updatedAt;
  const force = Boolean(params.forceOverwrite);
  const rows = await sql`
    INSERT INTO thought_notes (user_id, client_id, field, title, body, created_at, updated_at, deleted_at)
    VALUES (
      ${params.userId},
      ${params.clientId},
      ${params.field},
      ${params.title},
      ${params.body},
      ${created}::timestamptz,
      ${params.updatedAt}::timestamptz,
      ${params.deletedAt}::timestamptz
    )
    ON CONFLICT (user_id, client_id) DO UPDATE SET
      field = CASE WHEN ${force}::boolean OR EXCLUDED.updated_at >= thought_notes.updated_at THEN EXCLUDED.field ELSE thought_notes.field END,
      title = CASE WHEN ${force}::boolean OR EXCLUDED.updated_at >= thought_notes.updated_at THEN EXCLUDED.title ELSE thought_notes.title END,
      body = CASE WHEN ${force}::boolean OR EXCLUDED.updated_at >= thought_notes.updated_at THEN EXCLUDED.body ELSE thought_notes.body END,
      updated_at = CASE WHEN ${force}::boolean THEN GREATEST(thought_notes.updated_at, EXCLUDED.updated_at, now()) ELSE GREATEST(thought_notes.updated_at, EXCLUDED.updated_at) END,
      deleted_at = CASE WHEN ${force}::boolean OR EXCLUDED.updated_at >= thought_notes.updated_at THEN EXCLUDED.deleted_at ELSE thought_notes.deleted_at END
    RETURNING client_id, field, title, body, analysis_json, analyzed_body_hash, created_at, updated_at, deleted_at
  `;
  return mapRow(rows[0] as Record<string, unknown>);
}

export async function saveNoteAnalysis(params: {
  userId: number;
  clientId: string;
  analysis: NoteAnalysis;
  analyzedBodyHash: string;
}): Promise<ThoughtNote | null> {
  await ensureThoughtNotesTable();
  const sql = getSql();
  const json = JSON.stringify(params.analysis);
  const rows = await sql`
    UPDATE thought_notes
    SET analysis_json = ${json}::jsonb,
        analyzed_body_hash = ${params.analyzedBodyHash},
        updated_at = GREATEST(updated_at, now())
    WHERE user_id = ${params.userId} AND client_id = ${params.clientId}
    RETURNING client_id, field, title, body, analysis_json, analyzed_body_hash, created_at, updated_at, deleted_at
  `;
  return rows[0] ? mapRow(rows[0] as Record<string, unknown>) : null;
}

export async function softDeleteThoughtNote(userId: number, clientId: string): Promise<boolean> {
  await ensureThoughtNotesTable();
  const sql = getSql();
  const rows = await sql`
    UPDATE thought_notes
    SET deleted_at = now(), updated_at = now()
    WHERE user_id = ${userId} AND client_id = ${clientId} AND deleted_at IS NULL
    RETURNING client_id
  `;
  return rows.length > 0;
}

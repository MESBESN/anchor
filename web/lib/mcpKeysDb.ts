import { neon } from "@neondatabase/serverless";
import { generateMcpKey, hashMcpKey, keyHint } from "@/lib/mcp/keys";

// Personal keys for Claude (the MCP server at /api/mcp). Only the hash is
// stored; the key itself is shown once when it is made. Revoking stamps
// revoked_at and never deletes, as everything else here.

const connectionString =
  process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? process.env.DATABASE_URL_UNPOOLED;

if (!connectionString) {
  throw new Error("DATABASE_URL (or POSTGRES_URL) is not set");
}

const sql = neon(connectionString, { fetchOptions: { cache: "no-store" } });

let mcpKeyTable: Promise<void> | null = null;

/** The table, created on first use so the live site never waits for init-db. */
export function ensureMcpKeyTable(): Promise<void> {
  mcpKeyTable ??= (async () => {
    await sql`
      CREATE TABLE IF NOT EXISTS mcp_keys (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id),
        key_hash TEXT NOT NULL,
        hint TEXT NOT NULL,
        label TEXT NOT NULL DEFAULT 'Claude',
        last_used_at TIMESTAMPTZ,
        revoked_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS mcp_keys_hash_idx ON mcp_keys (key_hash)`;
    await sql`CREATE INDEX IF NOT EXISTS mcp_keys_user_idx ON mcp_keys (user_id, created_at DESC)`;
  })().catch((e) => {
    mcpKeyTable = null;
    throw e;
  });
  return mcpKeyTable;
}

export type McpKeySummary = {
  id: number;
  hint: string;
  label: string;
  last_used_at: string | null;
  created_at: string;
};

export async function createMcpKey(userId: number, label = "Claude"): Promise<{ key: string; summary: McpKeySummary }> {
  await ensureMcpKeyTable();
  const key = generateMcpKey();
  const rows = await sql`
    INSERT INTO mcp_keys (user_id, key_hash, hint, label)
    VALUES (${userId}, ${hashMcpKey(key)}, ${keyHint(key)}, ${label.trim().slice(0, 60) || "Claude"})
    RETURNING id, hint, label, last_used_at, created_at
  `;
  return { key, summary: rows[0] as McpKeySummary };
}

export async function listMcpKeys(userId: number): Promise<McpKeySummary[]> {
  await ensureMcpKeyTable();
  const rows = await sql`
    SELECT id, hint, label, last_used_at, created_at FROM mcp_keys
    WHERE user_id = ${userId} AND revoked_at IS NULL
    ORDER BY created_at DESC
  `;
  return rows as McpKeySummary[];
}

export async function revokeMcpKey(userId: number, id: number): Promise<boolean> {
  await ensureMcpKeyTable();
  const rows = await sql`
    UPDATE mcp_keys SET revoked_at = now()
    WHERE user_id = ${userId} AND id = ${id} AND revoked_at IS NULL
    RETURNING id
  `;
  return rows.length > 0;
}

/** The user a live key belongs to. Stamps last_used_at at most once a minute. */
export async function userForMcpKeyHash(keyHash: string): Promise<number | null> {
  await ensureMcpKeyTable();
  const rows = await sql`
    SELECT id, user_id, last_used_at FROM mcp_keys
    WHERE key_hash = ${keyHash} AND revoked_at IS NULL
  `;
  const row = rows[0] as { id: number; user_id: number; last_used_at: string | Date | null } | undefined;
  if (!row) return null;
  const last = row.last_used_at ? new Date(row.last_used_at).getTime() : 0;
  if (Date.now() - last > 60_000) {
    await sql`UPDATE mcp_keys SET last_used_at = now() WHERE id = ${row.id}`;
  }
  return Number(row.user_id);
}

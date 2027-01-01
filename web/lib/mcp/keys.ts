import { createHash, randomBytes } from "node:crypto";

// The personal MCP key: one long random secret, shown once and stored only as
// its SHA-256. It is high-entropy, so a plain hash is enough (no salt, no
// slow KDF): nobody can guess their way to a matching input.
//
// The key is URL-safe on purpose: the Claude app's custom connector takes a
// URL and nothing else, so the same key also travels as a path segment.

export const KEY_PREFIX = "anc_mcp_";

/** anc_mcp_ + 43 base64url characters (32 random bytes). */
const KEY_PATTERN = /^anc_mcp_[A-Za-z0-9_-]{43}$/;

export function generateMcpKey(): string {
  return KEY_PREFIX + randomBytes(32).toString("base64url");
}

export function isMcpKeyShape(value: unknown): value is string {
  return typeof value === "string" && KEY_PATTERN.test(value);
}

export function hashMcpKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/** What Settings shows to tell keys apart: the first few characters after the prefix. */
export function keyHint(key: string): string {
  return key.slice(0, KEY_PREFIX.length + 4);
}

/** The key from `Authorization: Bearer <key>`, or null. */
export function bearerKey(header: string | null | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  return match ? match[1] : null;
}

/**
 * Who is calling. The path key wins when both are present (the Claude app
 * sends no header); a value that is not key-shaped is refused before any
 * database lookup, so junk never costs a query.
 */
export async function authenticateMcp(
  request: Request,
  pathKey: string | null,
  lookup: (keyHash: string) => Promise<number | null>,
): Promise<number | null> {
  const key = pathKey ?? bearerKey(request.headers.get("authorization"));
  if (!isMcpKeyShape(key)) return null;
  return lookup(hashMcpKey(key));
}

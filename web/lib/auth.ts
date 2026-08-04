// Single-user app: one shared passcode. Browser sessions are a signed cookie
// (HMAC over an expiry timestamp) so we don't need a database-backed session
// table. The phone app authenticates sync calls with the same passcode as a
// bearer token instead of a cookie.

const SESSION_COOKIE = "anchor_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 90; // 90 days

function secretKey(): Promise<CryptoKey> {
  const secret = process.env.ANCHOR_SESSION_SECRET;
  if (!secret) throw new Error("ANCHOR_SESSION_SECRET is not set");
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function createSessionCookieValue(): Promise<string> {
  const expires = Date.now() + SESSION_TTL_MS;
  const payload = `${expires}`;
  const key = await secretKey();
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(payload),
  );
  return `${payload}.${toHex(signature)}`;
}

export async function isValidSessionCookieValue(value: string | undefined): Promise<boolean> {
  if (!value) return false;
  const [payload, signatureHex] = value.split(".");
  if (!payload || !signatureHex) return false;

  const expires = Number(payload);
  if (!Number.isFinite(expires) || Date.now() > expires) return false;

  const key = await secretKey();
  const expected = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(payload),
  );
  return toHex(expected) === signatureHex;
}

export function checkPasscode(candidate: string | null): boolean {
  const expected = process.env.ANCHOR_PASSCODE;
  if (!expected || !candidate) return false;
  return candidate === expected;
}

export function checkBearerPasscode(authHeader: string | null): boolean {
  if (!authHeader?.startsWith("Bearer ")) return false;
  return checkPasscode(authHeader.slice("Bearer ".length));
}

export const SESSION_COOKIE_NAME = SESSION_COOKIE;
export const SESSION_MAX_AGE_SECONDS = SESSION_TTL_MS / 1000;

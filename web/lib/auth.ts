// Email + one-time-code auth. There are no passwords: a signed-in session
// (browser cookie) and a phone's long-lived credential (Bearer header) are
// both the same kind of token — an HMAC-signed "<userId>.<expiresAt>" pair —
// just with different lifetimes. Verifying a code is the only way to mint
// one; nothing else can forge it without ANCHOR_SESSION_SECRET.

const SESSION_COOKIE = "anchor_session";
const WEB_SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 90; // 90 days
const PHONE_TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 400; // ~13 months

const CODE_TTL_MS = 1000 * 60 * 10; // 10 minutes
const CODE_MAX_ATTEMPTS = 5;
const CODE_REQUESTS_PER_HOUR = 5;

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

async function sign(payload: string): Promise<string> {
  const key = await secretKey();
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return toHex(signature);
}

// ---- session / bearer tokens, both carrying a userId --------------------

async function createToken(userId: number, ttlMs: number): Promise<string> {
  const expires = Date.now() + ttlMs;
  const payload = `${userId}.${expires}`;
  return `${payload}.${await sign(payload)}`;
}

export async function createWebSessionToken(userId: number): Promise<string> {
  return createToken(userId, WEB_SESSION_TTL_MS);
}

export async function createPhoneToken(userId: number): Promise<string> {
  return createToken(userId, PHONE_TOKEN_TTL_MS);
}

/** Returns the authenticated userId, or null if the token is missing/invalid/expired. */
export async function verifyToken(value: string | undefined | null): Promise<number | null> {
  if (!value) return null;
  const [userIdRaw, expiresRaw, signatureHex] = value.split(".");
  if (!userIdRaw || !expiresRaw || !signatureHex) return null;

  const expires = Number(expiresRaw);
  const userId = Number(userIdRaw);
  if (!Number.isFinite(expires) || !Number.isFinite(userId)) return null;
  if (Date.now() > expires) return null;

  const payload = `${userIdRaw}.${expiresRaw}`;
  const expected = await sign(payload);
  return expected === signatureHex ? userId : null;
}

export function bearerToken(authHeader: string | null): string | null {
  if (!authHeader?.startsWith("Bearer ")) return null;
  return authHeader.slice("Bearer ".length);
}

export const SESSION_COOKIE_NAME = SESSION_COOKIE;
export const SESSION_MAX_AGE_SECONDS = WEB_SESSION_TTL_MS / 1000;

// ---- verification codes ---------------------------------------------------

export function generateCode(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  return n.toString().padStart(6, "0");
}

async function hashCode(email: string, code: string): Promise<string> {
  // Salted with the email so the same code for two different addresses
  // hashes differently, and with the server secret so a DB leak alone
  // doesn't let someone brute-force codes offline.
  return sign(`${email.toLowerCase()}:${code}`);
}

export async function codeMatches(email: string, code: string, storedHash: string): Promise<boolean> {
  return (await hashCode(email, code)) === storedHash;
}

export { hashCode };

export const CODE_TTL_MILLIS = CODE_TTL_MS;
export const CODE_MAX_ATTEMPT_COUNT = CODE_MAX_ATTEMPTS;
export const CODE_REQUEST_LIMIT_PER_HOUR = CODE_REQUESTS_PER_HOUR;

export function isValidEmail(candidate: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate);
}

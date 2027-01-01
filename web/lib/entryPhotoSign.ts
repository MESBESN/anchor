// A short-lived signed link to one lesson photo, for the one place that
// cannot send the session cookie: a web push notification's image, fetched by
// the browser outside any page. Signed with the session secret under its own
// prefix, so a photo signature can never pass as a session token.

const PREFIX = "entry-photo:";
const TTL_MS = 1000 * 60 * 60 * 24 * 3;

async function hmac(payload: string): Promise<string> {
  const secret = process.env.ANCHOR_SESSION_SECRET;
  if (!secret) throw new Error("ANCHOR_SESSION_SECRET is not set");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(PREFIX + payload));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Path-relative signed URL; the caller prefixes the site origin. */
export async function signedEntryPhotoUrl(pathname: string, now = Date.now()): Promise<string> {
  const exp = now + TTL_MS;
  const sig = await hmac(`${pathname}.${exp}`);
  return `/api/entries/photo?path=${encodeURIComponent(pathname)}&exp=${exp}&sig=${sig}`;
}

export async function verifyEntryPhotoSignature(
  pathname: string,
  exp: string | null,
  sig: string | null,
  now = Date.now(),
): Promise<boolean> {
  if (!exp || !sig || !/^\d{1,16}$/.test(exp) || Number(exp) < now) return false;
  const expected = await hmac(`${pathname}.${exp}`);
  if (expected.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}

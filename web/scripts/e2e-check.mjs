import { neon } from "@neondatabase/serverless";
const sql = neon(process.env.DATABASE_URL, { fetchOptions: { cache: "no-store" } });
const base = "http://localhost:3111";
let failures = 0;
const check = (name, ok, extra = "") => {
  if (!ok) failures++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name + (extra ? "  [" + extra + "]" : ""));
};

const [user] = await sql`
  INSERT INTO users (email, email_verified) VALUES (${"selftest@anchor.local"}, TRUE)
  ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING id`;
const uid = user.id;

const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(process.env.ANCHOR_SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
const payload = uid + "." + (Date.now() + 600000);
const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
const token = payload + "." + Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
const H = { Authorization: "Bearer " + token, "Content-Type": "application/json" };

const eId = crypto.randomUUID(), hId = crypto.randomUUID(), vId = crypto.randomUUID(), cId = crypto.randomUUID();

let r = await fetch(base + "/api/sync/push", { method: "POST", headers: H, body: JSON.stringify({
  entries: [{ clientId: eId, lesson: "L", quote: "Q", createdAt: "2026-08-01T10:00:00.000Z", retired: false }],
  reviews: [],
  habits: [{ clientId: hId, createdAt: "2026-08-01T10:00:00.000Z" }],
  habitVersions: [{ clientId: vId, habitClientId: hId, major: 0, minor: 0, patch: 0, title: "Walk", atTime: "07:30" }],
  habitCompletions: [{ clientId: cId, habitClientId: hId, localDate: "2026-08-10" }],
}) });
check("phone push accepted", r.status === 200);

r = await fetch(base + "/api/sync/pull?entriesSeq=0&reviewsSeq=0&habitsSeq=0&habitVersionsSeq=0&habitCompletionsSeq=0", { headers: H });
const d = await r.json();
check("pull returns the entry", d.entries.length === 1);
check("pull returns habit, version and completion", d.habits.length === 1 && d.habitVersions.length === 1 && d.habitCompletions.length === 1);
check("version carries its time of day", d.habitVersions[0].at_time === "07:30");
check("cursors advance past zero", d.cursors.entriesSeq > 0 && d.cursors.habitsSeq > 0);

// Order and archive state set on the phone must survive the trip.
await fetch(base + "/api/sync/push", { method: "POST", headers: H, body: JSON.stringify({
  entries: [], reviews: [], habitVersions: [], habitCompletions: [],
  habits: [{ clientId: hId, position: 7, positionUpdatedAt: new Date().toISOString() }],
}) });
const posed = await sql`SELECT position FROM habits WHERE user_id=${uid} AND client_id=${hId}`;
check("position pushed from the phone is stored", posed[0].position === 7);

await fetch(base + "/api/sync/push", { method: "POST", headers: H, body: JSON.stringify({
  entries: [], reviews: [], habitVersions: [], habitCompletions: [],
  habits: [{ clientId: hId, position: 1, positionUpdatedAt: "2020-01-01T00:00:00.000Z" }],
}) });
const stale = await sql`SELECT position FROM habits WHERE user_id=${uid} AND client_id=${hId}`;
check("an older arrangement does not overwrite a newer one", stale[0].position === 7);

r = await fetch(`${base}/api/sync/pull?entriesSeq=${d.cursors.entriesSeq}&habitsSeq=${d.cursors.habitsSeq}`, { headers: H });
const d2 = await r.json();
check("cursor excludes what was already seen", d2.entries.length === 0 && d2.habits.length === 0);

await fetch(base + "/api/sync/push", { method: "POST", headers: H, body: JSON.stringify({ entries: [{ clientId: eId, lesson: "L", quote: "Q" }], reviews: [], habits: [], habitVersions: [], habitCompletions: [] }) });
const dupes = await sql`SELECT COUNT(*)::int AS n FROM entries WHERE user_id=${uid} AND client_id=${eId}`;
check("re-pushing the same record does not duplicate it", dupes[0].n === 1);

const foreign = await sql`SELECT client_id FROM entries WHERE user_id = 1 LIMIT 1`;
await fetch(base + "/api/sync/push", { method: "POST", headers: H, body: JSON.stringify({
  entries: [], reviews: [{ clientId: crypto.randomUUID(), entryClientId: foreign[0].client_id, appearanceIndex: 1, rating: 3 }],
  habits: [], habitVersions: [], habitCompletions: [] }) });
const leaked = await sql`SELECT COUNT(*)::int AS n FROM reviews WHERE user_id=${uid}`;
check("a review cannot attach to another account's entry", leaked[0].n === 0);

r = await fetch(base + "/api/reviews", { method: "POST", headers: H, body: JSON.stringify({ rating: 2 }) });
check("web rating accepted", r.status === 200);
const again = await fetch(base + "/api/reviews", { method: "POST", headers: H, body: JSON.stringify({ rating: 3 }) });
check("a second rating within the hour is refused", again.status === 409, (await again.json()).error);
const rc = await sql`SELECT COUNT(*)::int AS n FROM reviews WHERE user_id=${uid}`;
check("exactly one review recorded", rc[0].n === 1);

await fetch(base + "/api/habits", { method: "POST", headers: H, body: JSON.stringify({ title: "Second" }) });
const list = await (await fetch(base + "/api/habits", { headers: H })).json();
const ids = list.habits.map((h) => h.clientId);
r = await fetch(base + "/api/habits/order", { method: "PATCH", headers: H, body: JSON.stringify({ clientIds: [...ids].reverse() }) });
check("reorder accepted", r.status === 200);
const after = await (await fetch(base + "/api/habits", { headers: H })).json();
check("dragged order is respected on read", after.habits[0].clientId === ids[ids.length - 1]);

r = await fetch(base + "/api/habits/order", { method: "PATCH", headers: H, body: JSON.stringify({ clientIds: ["60064d19-cc3e-492c-a1f1-caf07cb7eb06"] }) });
check("reorder ignores ids from another account", (await r.json()).ordered === 0);

const anon = await fetch(base + "/api/habits");
check("unauthenticated request refused", anon.status === 401);

await sql`DELETE FROM habit_completions WHERE user_id=${uid}`;
await sql`DELETE FROM habit_versions WHERE user_id=${uid}`;
await sql`DELETE FROM habits WHERE user_id=${uid}`;
await sql`DELETE FROM reviews WHERE user_id=${uid}`;
await sql`DELETE FROM entries WHERE user_id=${uid}`;
await sql`DELETE FROM pending_review WHERE user_id=${uid}`;
await sql`DELETE FROM users WHERE id=${uid}`;
console.log(failures === 0 ? "\nall checks passed; test account removed" : `\n${failures} FAILED`);

// End to end against a dev server on :3111, as the selftest account:
//   npx next dev -p 3111 & node --env-file=.env.local scripts/e2e-calendar.mjs
// Saves an hour from the website, then plays the phone: an older push loses,
// a newer one wins, and the pull hands the row back. Cleans up after itself.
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

await sql`DELETE FROM calendar_slots WHERE user_id = ${uid}`;
const day = "2026-10-31"; // a Saturday, in the week of Friday 30 October

const put = (body) => fetch(`${base}/api/calendar`, { method: "PUT", headers: H, body: JSON.stringify(body) });
const week = async () => (await fetch(`${base}/api/calendar?today=${day}&week=${day}`, { headers: H })).json();

check("an hour outside the day is refused", (await put({ localDate: day, hour: 8, plan: "x", actual: "" })).status === 400);
check("the website saves an hour", (await put({ localDate: day, hour: 10, plan: "Write", actual: "" })).ok);
check("and the day line", (await put({ localDate: day, hour: null, plan: "Errands", actual: "" })).ok);

let w = await week();
check("the week is named by its Friday", w.friday === "2026-10-30", w.friday);
check("seven days, Friday to Thursday", w.days?.length === 7 && w.days[6] === "2026-11-05");
const hour = w.slots?.find((s) => s.client_id === `${day}@10`);
check("the hour comes back", hour?.plan === "Write" && hour?.hour === 10);
check("the day line comes back", w.slots?.find((s) => s.client_id === `${day}@day`)?.plan === "Errands");
check("overlays are present", Array.isArray(w.habits) && Array.isArray(w.work) && Array.isArray(w.roadmap?.active));

const push = (updatedAt, plan, actual, done = false) =>
  fetch(`${base}/api/sync/push`, {
    method: "POST",
    headers: H,
    body: JSON.stringify({ entries: [], reviews: [], calendarSlots: [{ clientId: `${day}@10`, localDate: day, hour: 10, plan, actual, done, updatedAt }] }),
  });
await push("2020-01-01T00:00:00Z", "Stale", "");
w = await week();
check("an older phone edit does not overwrite", w.slots.find((s) => s.client_id === `${day}@10`).plan === "Write");
await push(new Date(Date.now() + 1000).toISOString(), "Write", "Read instead", true);
w = await week();
check("a newer phone edit wins", w.slots.find((s) => s.client_id === `${day}@10`).actual === "Read instead");
check("and its tick comes with it", w.slots.find((s) => s.client_id === `${day}@10`).done === true);
await new Promise((r) => setTimeout(r, 1100)); // past the phone's future-dated edit
check("a website save keeps the tick", (await put({ localDate: day, hour: 10, plan: "Write", actual: "Read instead", done: true })).ok);
w = await week();
check("still ticked", w.slots.find((s) => s.client_id === `${day}@10`).done === true);

const pulled = await (await fetch(`${base}/api/sync/pull?calendarSlotsSeq=0`, { headers: H })).json();
check("the pull returns the slots", pulled.calendarSlots?.length === 2);
check("with a cursor", pulled.cursors?.calendarSlotsSeq > 0);
const after = await (await fetch(`${base}/api/sync/pull?calendarSlotsSeq=${pulled.cursors.calendarSlotsSeq}`, { headers: H })).json();
check("and nothing after it", after.calendarSlots?.length === 0);

await sql`DELETE FROM calendar_slots WHERE user_id = ${uid}`;
console.log(failures === 0 ? "\ncalendar e2e: ok" : `\ncalendar e2e: ${failures} failed`);
process.exit(failures === 0 ? 0 : 1);

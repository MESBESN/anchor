// End-to-end check for roadmaps and the work goal fixes, against a running
// dev server, as the self-test account. Touches no one else's data.
//
//   npx next dev -p 3112 &
//   node --env-file=.env.local scripts/seed-roadmap.mjs --user ideas-selftest@anchor.local
//   node --env-file=.env.local scripts/e2e-roadmap.mjs
//
// It resets the test account's roadmap progress and test work rows at the start
// and again at the end, so it can be re-run.

import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL, { fetchOptions: { cache: "no-store" } });
const base = process.env.E2E_BASE ?? "http://localhost:3112";
const EMAIL = "ideas-selftest@anchor.local";

let failures = 0;
const check = (name, ok, extra = "") => {
  if (!ok) failures++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name + (extra ? `  [${extra}]` : ""));
};

const [user] = await sql`SELECT id FROM users WHERE email = ${EMAIL}`;
if (!user) {
  console.error(`Seed the test account first: seed-roadmap.mjs --user ${EMAIL}`);
  process.exit(1);
}
const uid = user.id;

const key = await crypto.subtle.importKey(
  "raw",
  new TextEncoder().encode(process.env.ANCHOR_SESSION_SECRET),
  { name: "HMAC", hash: "SHA-256" },
  false,
  ["sign"],
);
const payload = `${uid}.${Date.now() + 600000}`;
const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
const token =
  payload + "." + Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
const H = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

const today = new Date().toISOString().slice(0, 10);
const TEST_PROJECT = "e2e-roadmap-project";

async function reset() {
  await sql`
    UPDATE roadmap_nodes SET started_at = NULL, done_at = NULL, done_on = NULL, done_log_line = NULL,
      state_updated_at = NULL, seq = nextval(pg_get_serial_sequence('roadmap_nodes', 'seq'))
    WHERE user_id = ${uid}`;
  await sql`UPDATE roadmap_categories SET deadline = original_deadline WHERE user_id = ${uid}`;
  await sql`DELETE FROM roadmap_timer_sessions WHERE user_id = ${uid}`;
  await sql`DELETE FROM work_notes WHERE user_id = ${uid}`;
  await sql`DELETE FROM work_goals WHERE user_id = ${uid} AND project_client_id = ${TEST_PROJECT}`;
  await sql`DELETE FROM projects WHERE user_id = ${uid} AND client_id = ${TEST_PROJECT}`;
}

const get = async (path) => {
  const res = await fetch(base + path, { headers: H });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const post = async (path, body, method = "POST") => {
  const res = await fetch(base + path, { method, headers: H, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const act = (id, action) => post(`/api/roadmap/nodes/${id}`, { action, localDate: today });
const view = async () => (await get(`/api/roadmap?today=${today}`)).body.roadmaps[0];
const noteBody = async () =>
  (await sql`SELECT body FROM work_notes WHERE user_id = ${uid} AND project_client_id IS NULL AND local_date = ${today}`)[0]
    ?.body ?? "";

await reset();

console.log("roadmap view");
let v = await view();
check("one roadmap with 114 steps", v && v.nodes.length === 114, v?.nodes.length);
check("five categories", v.categories.length === 5);
check("142.8 h at x4", Math.abs(v.youHours - 142.8) < 0.1, v.youHours.toFixed(2));
const state = (id) => v.nodes.find((n) => n.clientId === id).state;
check("a root step is available", state("math26-c1") === "available");
check("a step with open prerequisites is locked", state("math26-c2") === "locked");
check("the shared step counts in both categories",
  v.categories.find((c) => c.clientId === "math26-ayrik").nodeCount === 23 &&
  v.categories.find((c) => c.clientId === "math26-stat").nodeCount === 29);

console.log("acting on steps");
check("a locked step cannot start", (await act("math26-c2", "start")).status === 409);
for (const id of ["math26-c1", "math26-c6", "math26-c9", "math26-d0a", "math26-d0b"]) {
  check(`start ${id}`, (await act(id, "start")).status === 200);
}
const sixth = await act("math26-d1", "start");
check("a sixth step is refused", sixth.status === 409, sixth.body?.error);

const done = await act("math26-c1", "done");
check("done succeeds", done.status === 200 && done.body.node?.done_at);
let body = await noteBody();
check("done wrote its line into today's note", body.includes("✓ Calculus-2 → Diziler ve Seriler · est."), body);
v = await view();
check("done unlocks the next step", state("math26-c2") === "available" && state("math26-c3") === "available");
check("done again changes nothing", (await act("math26-c1", "done")).status === 200 && (await noteBody()) === body);

console.log("the phone pushing a timer session and a done");
const startedAt = new Date(Date.now() - 3600_000).toISOString();
const push = await post("/api/sync/push", {
  roadmapTimerSessions: [
    { clientId: "e2e-session-1", nodeClientId: "math26-c6", startedAt, endedAt: new Date().toISOString() },
  ],
  roadmapNodeActions: [
    { nodeClientId: "math26-c6", action: "done", actedAt: new Date().toISOString(), localDate: today },
  ],
});
check("push accepted", push.status === 200 && push.body.roadmapNodeActions === 1, JSON.stringify(push.body));
body = await noteBody();
check("the phone's done line carries measured time and speed", /Vektörler · 1h00 \(est\. 0h\d\d\) · ×\d/.test(body), body);
check("both lines are in the note", body.split("\n").length === 2, body);
const stale = await post("/api/sync/push", {
  roadmapNodeActions: [
    { nodeClientId: "math26-c6", action: "undo", actedAt: new Date(Date.now() - 86_400_000).toISOString(), localDate: today },
  ],
});
v = await view();
check("an older act from the phone does not undo a newer one", stale.status === 200 && state("math26-c6") === "done");
check("measured speed is worked out", v.measuredSpeed !== null && v.measuredSpeed > 0, v.measuredSpeed);

console.log("undo");
check("undo succeeds", (await act("math26-c1", "undo")).status === 200);
body = await noteBody();
check("undo removed only its own line", !body.includes("Diziler ve Seriler") && body.includes("Vektörler"), body);
v = await view();
check("the step is open again", state("math26-c1") === "active");

console.log("deadlines");
const shift = await post(`/api/roadmap/${v.clientId}/shift`, { days: 7, today });
check("shift moved all five", shift.status === 200 && shift.body.shifted === 5, JSON.stringify(shift.body));
v = await view();
const calc = v.categories.find((c) => c.clientId === "math26-calc2");
check("the deadline moved and the original stayed", calc.deadline === "2026-12-08" && calc.originalDeadline === "2026-12-01",
  `${calc.deadline} / ${calc.originalDeadline}`);

console.log("pull");
const pull = await get("/api/sync/pull?roadmapNodesSeq=0&roadmapsSeq=0&roadmapCategoriesSeq=0&roadmapTimerSessionsSeq=0");
check("pull carries the roadmap tables", pull.body.roadmapNodes.length === 114 && pull.body.roadmapTimerSessions.length === 1);
const cursor = pull.body.cursors.roadmapNodesSeq;
const again = await get(`/api/sync/pull?roadmapNodesSeq=${cursor}`);
check("the node cursor moves past what was read", again.body.roadmapNodes.length === 0, again.body.roadmapNodes.length);

console.log("work goals");
await sql`INSERT INTO projects (user_id, client_id, name) VALUES (${uid}, ${TEST_PROJECT}, 'E2E')`;
const week = (() => {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
})();
const outline = await post("/api/work/goals", {
  projectClientId: TEST_PROJECT,
  week,
  removed: [],
  goals: [
    { clientId: "e2e-g1", title: "Limits", position: 0 },
    { clientId: "e2e-g2", title: "Limits", position: 1 },
    { clientId: "e2e-g3", title: "Series", position: 2 },
  ],
}, "PUT");
check("outline saves", outline.status === 200);
const note = (text) =>
  post("/api/work/notes", { clientId: "e2e-note", projectClientId: TEST_PROJECT, localDate: today, today, body: text }, "PUT");
const first = await note("#Limits\n#Series");
check("a shared title clears nothing, a unique one clears", JSON.stringify(first.body.cleared) === JSON.stringify(["e2e-g3"]),
  JSON.stringify(first.body.cleared));
const second = await note("wrote nothing");
check("removing the # line reopens it", JSON.stringify(second.body.reopened) === JSON.stringify(["e2e-g3"]),
  JSON.stringify(second.body.reopened));
const [g3] = await sql`SELECT cleared_at FROM work_goals WHERE user_id = ${uid} AND client_id = 'e2e-g3'`;
check("the goal is open in the database", g3.cleared_at === null);

await reset();
console.log(failures === 0 ? "\nAll checks passed." : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);

// End to end against a dev server on :3111, as the selftest account:
//   npx next dev -p 3111 & node --env-file=.env.local scripts/e2e-books.mjs
// Walks one throwaway book through the guards fixed on 2026-10-30: only the
// open book takes writing, a double commit makes one habit, finishing happens
// once and only through its route. Cleans up after itself.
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

async function cleanup() {
  const habits = await sql`SELECT habit_client_id FROM book_commits WHERE user_id = ${uid}`;
  const ids = habits.map((h) => h.habit_client_id);
  await sql`DELETE FROM habit_versions WHERE user_id = ${uid} AND habit_client_id = ANY(${ids})`;
  await sql`DELETE FROM habits WHERE user_id = ${uid} AND client_id = ANY(${ids})`;
  await sql`DELETE FROM entries WHERE user_id = ${uid} AND source = 'learned'`;
  for (const t of ["book_exam_attempts", "book_exam_answers", "book_exams", "book_questions", "book_answers", "book_commits", "book_completions", "book_sessions", "book_sections", "books"]) {
    await sql(`DELETE FROM ${t} WHERE user_id = $1`, [uid]);
  }
}
await cleanup();

for (const [slug, number] of [["e2e-one", 901], ["e2e-two", 902]]) {
  await sql`INSERT INTO books (user_id, client_id, number, title, author, topic, level, mode)
            VALUES (${uid}, ${slug}, ${number}, ${slug}, ${"Tester"}, ${"Testing"}, ${"foundation"}, ${"practice"})`;
  await sql`INSERT INTO book_sections (user_id, book_client_id, ordinal, kind, label, title, blurb)
            VALUES (${uid}, ${slug}, 1, 'section', '1', 'Only chapter', '')`;
}

const call = (method, path, body) =>
  fetch(`${base}/api/books/${path}`, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
const session = (slug, body) => call("POST", `${slug}/sections/1/session`, body);

check("an unread book takes no writing", (await session("e2e-one", { expectation: "x" })).status === 409);
check("finished cannot be set through status", (await call("PUT", "e2e-one/status", { status: "finished" })).status === 400);
check("unread cannot be set through status", (await call("PUT", "e2e-one/status", { status: "unread" })).status === 400);
check("an unread book cannot be set aside", (await call("PUT", "e2e-one/status", { status: "set_aside" })).status === 409);
check("an unread book cannot be finished", (await call("POST", "e2e-one/finish", {})).status === 409);
check("start the first book", (await call("PUT", "e2e-one/status", { status: "reading" })).ok);
check("a second book cannot open", (await call("PUT", "e2e-two/status", { status: "reading" })).status === 409);
check("and takes no writing", (await session("e2e-two", { expectation: "x" })).status === 409);

check("finishing waits for the chapter", (await call("POST", "e2e-one/finish", {})).status === 409);
check("the lesson waits for the reading", (await call("POST", "e2e-one/sections/1/extract", { lesson: "L" })).status === 409);
check("read", (await session("e2e-one", { localDate: "2026-10-30", markRead: true })).ok);
check("a habit waits for the lesson", (await call("POST", "e2e-one/sections/1/commit", { cue: "x", response: "y" })).status === 409);
check("a lesson needs a line", (await call("POST", "e2e-one/sections/1/extract", { lesson: "  " })).status === 400);
const [l1, l2] = await Promise.all([1, 2].map(() => call("POST", "e2e-one/sections/1/extract", { lesson: "Write first, edit later" })));
check("the lesson saves", l1.status === 201 || l2.status === 201, `${l1.status}/${l2.status}`);
const lessons = await sql`SELECT quote, committed_at, source FROM entries WHERE user_id = ${uid} AND source = 'learned'`;
check("once, even pressed twice", lessons.length === 1, String(lessons.length));
check("straight into the review queue", lessons[0]?.committed_at !== null);
check("with the lesson as its quote", lessons[0]?.quote === "Write first, edit later");
const w = await (await call("GET", "e2e-one/sections/1/session")).json();
check("and the chapter is done", w.workout?.session?.completedAt !== null && w.workout?.section?.complete === true);

const commit = { cue: "When I sit down", response: "write one line", kind: "act" };
const wrongKind = await call("POST", "e2e-one/sections/1/commit", { ...commit, kind: "notice" });
check("wrong kind reads properly", (await wrongKind.json()).error === "This section asks for an Act commitment.");
check("a habit needs both halves", (await call("POST", "e2e-one/sections/1/commit", { cue: "x", response: "" })).status === 400);
const [a, b] = await Promise.all([1, 2].map(() => call("POST", "e2e-one/sections/1/commit", commit)));
check("a double press makes the habit", a.status === 201 || b.status === 201, `${a.status}/${b.status}`);
const habits = await sql`SELECT count(*)::int n FROM habits WHERE user_id = ${uid}
                         AND client_id IN (SELECT habit_client_id FROM book_commits WHERE user_id = ${uid})`;
const commits = await sql`SELECT count(*)::int n FROM book_commits WHERE user_id = ${uid}`;
const versions = await sql`SELECT count(*)::int n FROM habit_versions WHERE user_id = ${uid}
                           AND habit_client_id IN (SELECT habit_client_id FROM book_commits WHERE user_id = ${uid})`;
check("and makes one habit, one version, one commit", habits[0].n === 1 && versions[0].n === 1 && commits[0].n === 1,
  `${habits[0].n}/${versions[0].n}/${commits[0].n}`);
check("a second habit is refused", (await call("POST", "e2e-one/sections/1/commit", commit)).status === 409);

check("finish", (await call("POST", "e2e-one/finish", { closingNote: "Done" })).ok);
check("finish again is refused", (await call("POST", "e2e-one/finish", {})).status === 409);
const completions = await sql`SELECT count(*)::int n FROM book_completions WHERE user_id = ${uid}`;
check("one completion", completions[0].n === 1);
check("a finished book cannot reopen", (await call("PUT", "e2e-one/status", { status: "reading" })).status === 409);
check("nor take writing", (await session("e2e-one", { expectation: "y" })).status === 409);
check("the next book can open now", (await call("PUT", "e2e-two/status", { status: "reading" })).ok);


// ---- the exam ----------------------------------------------------------
const examState = async () => (await (await call("GET", "e2e-one")).json()).detail?.book?.exam;
check("a finished book with no bank says the exam is coming", (await examState())?.state === "coming");
check("and will not hand out an exam", (await call("GET", "e2e-one/exam")).status === 409);
for (let n = 1; n <= 12; n++) {
  await sql`INSERT INTO book_questions (user_id, client_id, book_client_id, section_ordinal, position, stem, options, answer_index, rationales)
            VALUES (${uid}, ${`e2e-one#exam-q${n}`}, 'e2e-one', 0, ${n}, ${`Question ${n}?`}, ${["a", "b", "c", "d"]}, ${n % 4}, ${[`because ${n}`]})`;
}
check("with a bank it is ready", (await examState())?.state === "ready");
const exam = await (await call("GET", "e2e-one/exam")).json();
check("ten questions, no key", exam.questions?.length === 10 && exam.testIndex === 1 && exam.questions[0].answerIndex === undefined);
const sitting = `e2e-sitting-${Date.now()}`;
let wrongOnPurpose = 0;
for (const [i, q] of exam.questions.entries()) {
  const key = Number(q.clientId.split("q").pop()) % 4;
  const chosen = i < 2 ? (key + 1) % 4 : key; // two wrong: 8 of 10, still a pass
  if (chosen !== key) wrongOnPurpose++;
  const r = await (await call("POST", "e2e-one/exam/answer", { reviewClientId: sitting, questionClientId: q.clientId, chosenIndex: chosen })).json();
  if (i === 0) check("each answer is marked as it is given", r.correct === false && r.answerIndex === key && r.why === `because ${Number(q.clientId.split("q").pop())}`);
}
check("a second tap does not change the verdict",
  (await (await call("POST", "e2e-one/exam/answer", { reviewClientId: sitting, questionClientId: exam.questions[0].clientId, chosenIndex: Number(exam.questions[0].clientId.split("q").pop()) % 4 })).json()).correct === false);
check("a short sitting cannot be filed", (await call("POST", "e2e-one/exam", { reviewClientId: "nothing", testIndex: 1 })).status === 400);
const filed = await (await call("POST", "e2e-one/exam", { reviewClientId: sitting, testIndex: exam.testIndex })).json();
check("8 of 10 passes", filed.score === 10 - wrongOnPurpose && filed.passed === true, String(filed.score));
check("and the next one waits five days", filed.summary?.exam?.state === "waiting" && filed.summary?.exam?.rung === 2);
check("so it is not handed out now", (await call("GET", "e2e-one/exam")).status === 409);
const attemptsLeft = await sql`SELECT count(*)::int n FROM book_exam_attempts WHERE user_id = ${uid}`;
check("the sitting's scratch rows are gone", attemptsLeft[0].n === 0);
const shelf = await (await fetch(`${base}/api/books`, { headers: H })).json().catch(() => null);
check("the shelf carries the exam state", shelf?.books?.find((b) => b.slug === "e2e-one")?.exam?.state === "waiting");

await cleanup();
console.log(failures === 0 ? "\nbooks e2e: ok" : `\nbooks e2e: ${failures} failed`);
process.exit(failures === 0 ? 0 : 1);

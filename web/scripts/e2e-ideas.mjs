// Drives the Ideas feature through its own HTTP API, the way the page does.
//
// Runs against a throwaway user with a small synthetic idea, so it never
// touches the real forty or the answers recorded against them. Start the dev
// server on 3111 first.
//
//   node --env-file=.env.local scripts/e2e-ideas.mjs

import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL, { fetchOptions: { cache: "no-store" } });
const base = "http://localhost:3111";
const DAY = 24 * 60 * 60 * 1000;

let failures = 0;
const check = (name, ok, extra = "") => {
  if (!ok) failures++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name + (extra ? `  [${extra}]` : ""));
};

// ---- a user nobody else is using ----------------------------------------

const [user] = await sql`
  INSERT INTO users (email, email_verified) VALUES (${"ideas-selftest@anchor.local"}, TRUE)
  ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING id`;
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

// ---- a small idea to work on --------------------------------------------

const ideaId = `selftest-${Date.now()}`;
await sql`DELETE FROM idea_attempts WHERE user_id = ${uid}`;
await sql`DELETE FROM idea_answers WHERE user_id = ${uid}`;
await sql`DELETE FROM idea_reviews WHERE user_id = ${uid}`;
await sql`DELETE FROM idea_video_watches WHERE user_id = ${uid}`;
await sql`DELETE FROM idea_videos WHERE user_id = ${uid}`;
await sql`DELETE FROM idea_questions WHERE user_id = ${uid}`;
await sql`DELETE FROM ideas WHERE user_id = ${uid}`;

await sql`
  INSERT INTO ideas (user_id, client_id, title, position, playlist_url, notes)
  VALUES (${uid}, ${ideaId}, ${"Self test"}, 1,
          ${"https://www.youtube.com/playlist?list=PLselftest"}, ${"notes here"})`;

// Two videos, one of which also "appears" in another idea, to prove ticking is
// scoped to the idea rather than to the video.
const otherIdeaId = `${ideaId}-other`;
await sql`
  INSERT INTO ideas (user_id, client_id, title, position, playlist_url)
  VALUES (${uid}, ${otherIdeaId}, ${"Self test two"}, 2,
          ${"https://www.youtube.com/playlist?list=PLselftest2"})`;
for (const [idea, video, pos] of [
  [ideaId, "vid-a", 0],
  [ideaId, "shared", 1],
  [otherIdeaId, "shared", 0],
]) {
  await sql`
    INSERT INTO idea_videos (user_id, idea_client_id, video_id, title, channel, position)
    VALUES (${uid}, ${idea}, ${video}, ${`Video ${video}`}, ${"Channel"}, ${pos})`;
}

// Twelve questions: more than a test, so selection has something to choose.
for (let i = 1; i <= 12; i++) {
  await sql`
    INSERT INTO idea_questions
      (user_id, idea_client_id, client_id, position, stem, options, answer_index, why)
    VALUES (${uid}, ${ideaId}, ${`${ideaId}#q${i}`}, ${i}, ${`Stem ${i}`},
            ${JSON.stringify(["a", "b", "c", "d"])}, ${i % 4}, ${`Because ${i}`})`;
}

const listIdeas = async () => (await (await fetch(`${base}/api/ideas`, { headers: H })).json());
const find = (data, id = ideaId) => data.ideas.find((i) => i.clientId === id);

// ---- locked until the videos are ticked ---------------------------------

let data = await listIdeas();
let idea = find(data);
check("the idea is listed", Boolean(idea));
check("it starts locked", idea.nextAvailableAt === null && idea.available === false);
check("its videos are listed unwatched", idea.videos.length === 2 && !idea.videos[0].watched);
check("notes come through", idea.notes === "notes here");

let r = await fetch(`${base}/api/ideas/${ideaId}/test`, { headers: H });
check("the test is refused while locked", r.status === 409);

// ---- ticking is scoped to the idea --------------------------------------

await fetch(`${base}/api/ideas/${ideaId}/videos`, {
  method: "POST",
  headers: H,
  body: JSON.stringify({ videoId: "shared", watched: true }),
});
data = await listIdeas();
check(
  "ticking a shared video does not tick it in another idea",
  find(data, otherIdeaId).videos[0].watched === false,
);
check("one tick is not enough to unlock", find(data).available === false);

await fetch(`${base}/api/ideas/${ideaId}/videos`, {
  method: "POST",
  headers: H,
  body: JSON.stringify({ videoId: "vid-a", watched: true }),
});
data = await listIdeas();
check("all videos watched unlocks the first test", find(data).available === true);

// Unticking closes it again, and re-ticking reopens it.
await fetch(`${base}/api/ideas/${ideaId}/videos`, {
  method: "POST",
  headers: H,
  body: JSON.stringify({ videoId: "vid-a", watched: false }),
});
check("unticking locks it again", find(await listIdeas()).available === false);
await fetch(`${base}/api/ideas/${ideaId}/videos`, {
  method: "POST",
  headers: H,
  body: JSON.stringify({ videoId: "vid-a", watched: true }),
});

// ---- taking the test -----------------------------------------------------

r = await fetch(`${base}/api/ideas/${ideaId}/test`, { headers: H });
const test = await r.json();
check("a test is ten questions", test.questions.length === 10, `got ${test.questions.length}`);
check("it is the first test", test.testIndex === 1);
check(
  "no answer key is sent to the page",
  test.questions.every((q) => !("answerIndex" in q) && q.options.length === 4),
);
check(
  "no question appears twice in one test",
  new Set(test.questions.map((q) => q.clientId)).size === 10,
);

// Answer everything correctly: the correct index is i % 4 of the question's
// position, which the test only knows because it planted them.
const answerFor = (clientId) => Number(clientId.split("#q")[1]) % 4;

/**
 * Sits a test the way the page does: one answer at a time, each marked as it
 * is given, then a finish call that sends nothing but the sitting's identity.
 */
async function sit(questions, reviewClientId, testIndex, choose) {
  const verdicts = [];
  for (const question of questions) {
    const response = await fetch(`${base}/api/ideas/${ideaId}/test/answer`, {
      method: "POST",
      headers: H,
      body: JSON.stringify({
        reviewClientId,
        questionClientId: question.clientId,
        chosenIndex: choose(question),
      }),
    });
    verdicts.push(await response.json());
  }
  const response = await fetch(`${base}/api/ideas/${ideaId}/test`, {
    method: "POST",
    headers: H,
    body: JSON.stringify({ reviewClientId, testIndex }),
  });
  return { verdicts, outcome: await response.json() };
}

const reviewId = `review-${Date.now()}`;

// ---- a wrong answer is marked wrong, on the spot -------------------------

const trialId = `review-trial-${Date.now()}`;
const trialQuestion = test.questions[0];
r = await fetch(`${base}/api/ideas/${ideaId}/test/answer`, {
  method: "POST",
  headers: H,
  body: JSON.stringify({
    reviewClientId: trialId,
    questionClientId: trialQuestion.clientId,
    chosenIndex: (answerFor(trialQuestion.clientId) + 1) % 4,
  }),
});
const trial = await r.json();
check("an answer comes back marked", trial.correct === false);
check("and says which one was right", trial.answerIndex === answerFor(trialQuestion.clientId));
check("and why", typeof trial.why === "string" && trial.why.length > 0);

// Answering again must not overwrite the verdict already shown.
r = await fetch(`${base}/api/ideas/${ideaId}/test/answer`, {
  method: "POST",
  headers: H,
  body: JSON.stringify({
    reviewClientId: trialId,
    questionClientId: trialQuestion.clientId,
    chosenIndex: answerFor(trialQuestion.clientId),
  }),
});
check("a second answer keeps the first verdict", (await r.json()).correct === false);

// An unfinished sitting is not a test.
r = await fetch(`${base}/api/ideas/${ideaId}/test`, {
  method: "POST",
  headers: H,
  body: JSON.stringify({ reviewClientId: trialId, testIndex: 1 }),
});
check("one answer does not make a test", r.status === 400, `status ${r.status}`);

await fetch(
  `${base}/api/ideas/${ideaId}/test/answer?reviewClientId=${encodeURIComponent(trialId)}`,
  { method: "DELETE", headers: H },
);
const [{ left }] = await sql`
  SELECT count(*)::int AS left FROM idea_attempts
  WHERE user_id = ${uid} AND review_client_id = ${trialId}`;
check("quitting throws the answers away", left === 0, `${left} rows`);
data = await listIdeas();
check("and leaves the test open", find(data).available === true);

// ---- taking it properly --------------------------------------------------

let { verdicts, outcome } = await sit(test.questions, reviewId, 1, (q) => answerFor(q.clientId));
check("every answer was marked right", verdicts.every((v) => v.correct));
check("a perfect test scores ten", outcome.score === 10, `got ${outcome.score}`);
check("ten of ten passes", outcome.passed === true);
check("results explain each question", outcome.results.length === 10 && outcome.results[0].why);

// ---- the schedule moves --------------------------------------------------

idea = outcome.idea;
check("the test closes once taken", idea.available === false);
check("one test is recorded", idea.testsTaken === 1);
check("passing climbs to rung 2", idea.rung === 2);
const waitDays = Math.round((idea.nextAvailableAt - outcome.now) / DAY);
check("a passed first test waits five days", waitDays === 5, `${waitDays} days`);

// ---- submitting twice counts once ---------------------------------------

await sit(test.questions, reviewId, 1, (q) => answerFor(q.clientId));
const [{ count }] = await sql`
  SELECT count(*)::int AS count FROM idea_reviews WHERE user_id = ${uid} AND idea_client_id = ${ideaId}`;
check("the same test submitted twice counts once", count === 1, `${count} rows`);

// ---- the second test asks the questions the first one did not ------------

await sql`
  UPDATE idea_reviews SET completed_at = now() - interval '10 days'
  WHERE user_id = ${uid} AND idea_client_id = ${ideaId}`;
data = await listIdeas();
check("the wait expiring reopens the test", find(data).available === true);

r = await fetch(`${base}/api/ideas/${ideaId}/test`, { headers: H });
const second = await r.json();
const firstIds = new Set(test.questions.map((q) => q.clientId));
const unseen = second.questions.filter((q) => !firstIds.has(q.clientId)).length;
check("it is the second test", second.testIndex === 2);
check(
  "the two questions never asked come back first",
  unseen === 2,
  `${unseen} unseen of ${second.questions.length}`,
);

// ---- a failed test does not widen the gap -------------------------------

({ outcome } = await sit(
  second.questions,
  `review-fail-${Date.now()}`,
  2,
  (q) => (answerFor(q.clientId) + 1) % 4,
));
check("a wrong-answer test scores zero", outcome.score === 0, `got ${outcome.score}`);
check("it does not pass", outcome.passed === false);
check("a failed test does not climb", outcome.idea.rung === 2, `rung ${outcome.idea.rung}`);
const failWait = Math.round((outcome.idea.nextAvailableAt - outcome.now) / DAY);
check("the gap repeats rather than widening", failWait === 5, `${failWait} days`);

// ---- tidy up -------------------------------------------------------------

await sql`DELETE FROM idea_answers WHERE user_id = ${uid}`;
await sql`DELETE FROM idea_reviews WHERE user_id = ${uid}`;
await sql`DELETE FROM idea_video_watches WHERE user_id = ${uid}`;
await sql`DELETE FROM idea_videos WHERE user_id = ${uid}`;
await sql`DELETE FROM idea_questions WHERE user_id = ${uid}`;
await sql`DELETE FROM ideas WHERE user_id = ${uid}`;

console.log(failures === 0 ? "\nideas e2e: all passed" : `\nideas e2e: ${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);

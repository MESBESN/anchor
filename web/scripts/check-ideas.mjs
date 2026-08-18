// Pins down the two rules that decide what an idea asks and when.
//
// Both are derived rather than stored, which is what lets the phone and the
// website agree without syncing anything -- and also what makes a quiet change
// here invisible until two devices disagree in front of you. So the numbers
// are asserted.
import assert from "node:assert/strict";
import {
  MAX_RUNG,
  PASS_SCORE,
  QUESTIONS_PER_TEST,
  foldAnswers,
  formatWait,
  gapDays,
  isAvailable,
  nextAvailableAt,
  overdue,
  questionGap,
  rung,
  selectQuestions,
} from "../lib/ideas.ts";

const DAY = 24 * 60 * 60 * 1000;
const pass = (completedAt) => ({ completedAt, score: 10 });
const fail = (completedAt) => ({ completedAt, score: 5 });

// ---- the ladder ---------------------------------------------------------

// The gaps an idea can serve are the same ones an entry can, read as days.
assert.deepEqual(
  [1, 2, 3, 4, 5, 6, 7].map((r) => gapDays(Array.from({ length: r - 1 }, (_, i) => pass(i)))),
  [3, 5, 8, 12, 18, 27, 41],
  "ideas must reuse the entry ladder's geometry",
);

// Passing climbs one rung. Failing stays put -- that is the whole gate.
{
  assert.equal(rung([]), 1);
  assert.equal(rung([pass(0)]), 2);
  assert.equal(rung([pass(0), pass(1)]), 3);
  assert.equal(rung([pass(0), fail(1)]), 2, "a failed test must not advance the rung");
  assert.equal(rung([fail(0), fail(1), fail(2)]), 1, "failing repeatedly plateaus");
}

// Nine is a pass, eight is not.
{
  assert.equal(rung([{ completedAt: 0, score: PASS_SCORE }]), 2);
  assert.equal(rung([{ completedAt: 0, score: PASS_SCORE - 1 }]), 1);
}

// The gap stops growing at rung 7 and the idea never retires.
{
  const many = Array.from({ length: 30 }, (_, i) => pass(i));
  assert.equal(rung(many), MAX_RUNG);
  assert.equal(gapDays(many), 41);
  assert.notEqual(nextAvailableAt(many, true), null, "an idea must never retire");
}

// ---- availability -------------------------------------------------------

// Videos gate the first test and nothing after it.
{
  assert.equal(nextAvailableAt([], false), null, "locked until the videos are watched");
  assert.equal(nextAvailableAt([], true), 0, "available as soon as they are");
  assert.equal(
    nextAvailableAt([pass(1000)], false),
    1000 + 5 * DAY,
    "a new video must not revoke a test already earned",
  );
}

// The wait is measured from the last test, in whole durations.
{
  const tests = [pass(0), pass(DAY)];
  assert.equal(nextAvailableAt(tests, true), DAY + 8 * DAY);
  assert.equal(isAvailable(tests, true, DAY + 8 * DAY - 1), false);
  assert.equal(isAvailable(tests, true, DAY + 8 * DAY), true);
}

// Failing shortens the next wait relative to passing, rather than lengthening it.
{
  assert.equal(nextAvailableAt([pass(0)], true), 5 * DAY);
  assert.equal(nextAvailableAt([fail(0)], true), 3 * DAY);
}

// ---- which questions ----------------------------------------------------

const ids = Array.from({ length: 30 }, (_, i) => `q${String(i + 1).padStart(2, "0")}`);

// Nothing seen yet: the whole bank is owed, and the first ten are taken.
{
  const states = foldAnswers(ids, [], 0);
  assert.equal(states.every((s) => s.testsSince === Infinity), true);
  const chosen = selectQuestions(states);
  assert.equal(chosen.length, QUESTIONS_PER_TEST);
  assert.equal(new Set(chosen).size, QUESTIONS_PER_TEST, "no question twice in one test");
}

// Thirty questions over ten slots covers the bank in three tests, and never
// repeats one while another has still not been seen.
{
  const answers = [];
  const seen = new Set();
  for (let test = 1; test <= 3; test++) {
    const chosen = selectQuestions(foldAnswers(ids, answers, test - 1));
    for (const questionId of chosen) {
      assert.equal(seen.has(questionId), false, `${questionId} repeated before the bank was covered`);
      seen.add(questionId);
      answers.push({ questionId, correct: true, testIndex: test });
    }
  }
  assert.equal(seen.size, 30, "three tests must cover all thirty");
}

// Getting one wrong brings it back within three tests; getting it right pushes
// it away on its own, which is what keeps the set from feeling repetitive.
{
  const right = { questionId: "a", streak: 3, wrongCount: 0, testsSince: 0 };
  const wrong = { questionId: "b", streak: 0, wrongCount: 1, testsSince: 0 };
  assert.equal(questionGap(right), 12, "three corrects earns a wide gap");
  assert.equal(questionGap(wrong), 3, "a miss comes back on the first rung");
  assert.equal(overdue({ ...wrong, testsSince: 3 }), 0);
  assert.equal(overdue({ ...wrong, testsSince: 4 }) > 0, true);
}

// Missed twice, held for good: no run of correct answers lifts it past rung 3.
{
  const held = { questionId: "a", streak: 20, wrongCount: 2, testsSince: 0 };
  assert.equal(questionGap(held), 8, "the hold clamps at rung 3");
  const clean = { questionId: "b", streak: 20, wrongCount: 1, testsSince: 0 };
  assert.equal(questionGap(clean) > 8, true, "one miss does not trigger the hold");
}

// A question you keep failing outranks one you keep passing.
{
  const states = foldAnswers(
    ["easy", "hard"],
    [
      { questionId: "easy", correct: true, testIndex: 1 },
      { questionId: "easy", correct: true, testIndex: 2 },
      { questionId: "hard", correct: false, testIndex: 1 },
      { questionId: "hard", correct: false, testIndex: 2 },
    ],
    5,
  );
  assert.deepEqual(selectQuestions(states, 1), ["hard"]);
}

// Both devices must choose the same ten from the same log.
{
  const answers = ids.flatMap((questionId, i) => [
    { questionId, correct: i % 3 !== 0, testIndex: (i % 4) + 1 },
  ]);
  const once = selectQuestions(foldAnswers(ids, answers, 6));
  const again = selectQuestions(foldAnswers([...ids].reverse(), [...answers].reverse(), 6));
  assert.deepEqual(once, again, "selection must not depend on row order");
}

// ---- display ------------------------------------------------------------

assert.equal(formatWait(0), "now");
assert.equal(formatWait(-1), "now");
assert.equal(formatWait(60_000), "in 1 minute");
assert.equal(formatWait(3 * DAY), "in 3 days");
assert.equal(formatWait(5 * 3_600_000), "in 5 hours");

console.log("ideas: all checks passed");

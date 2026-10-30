// Pins down the rules that decide what a section asks and when.
//
// The order of the workout is the whole design, and it is the kind of thing
// that survives a refactor looking correct while quietly letting the questions
// appear before the recall -- at which point the check stops measuring recall
// and starts measuring recognition, and nothing about the screen looks wrong.
// So the order is asserted.
import assert from "node:assert/strict";
import {
  STEPS,
  accuracy,
  commitKindFor,
  commitProblem,
  commitSentence,
  currentStep,
  localDateOrToday,
  sectionMode,
  sessionComplete,
  startable,
  suggestNext,
  notOpenProblem,
  bookExam,
  examWhy,
} from "../lib/books.ts";

const blank = { readAt: null, entryClientId: null, hasCommit: false, completedAt: null };

// ---- the chapter: read, lesson, done -----------------------------------

assert.deepEqual([...STEPS], ["read", "lesson", "done"]);
assert.equal(currentStep(blank), "read");
const read = { ...blank, readAt: 1 };
assert.equal(currentStep(read), "lesson", "the lesson comes after the reading");
assert.equal(sessionComplete(read), false);
const kept = { ...read, entryClientId: "e1", completedAt: 2 };
assert.equal(currentStep(kept), "done");

// The habit is an offer, not a gate: a chapter with a lesson and no habit is done.
assert.ok(sessionComplete(kept), "a chapter is done once its lesson is kept");
assert.ok(sessionComplete({ ...kept, hasCommit: true }));
// A lesson somehow saved without the read mark does not finish the chapter.
assert.equal(sessionComplete({ ...blank, entryClientId: "e1" }), false);

// ---- what a section asks for -------------------------------------------

assert.equal(commitKindFor("practice"), "act");
assert.equal(commitKindFor("interpretive"), "notice");

// A section overrides its book. Frankl is testimony through Part One and a
// working method in Part Two.
assert.equal(sectionMode({ mode: "interpretive" }, { mode: null }), "interpretive");
assert.equal(sectionMode({ mode: "interpretive" }, { mode: "practice" }), "practice");

// Both forms need a cue. A commitment without one is a resolution.
assert.match(commitProblem({ kind: "act", cue: "", response: "read" }), /cue/);
assert.match(commitProblem({ kind: "act", cue: "I sit down", response: "" }), /action/);
assert.match(commitProblem({ kind: "notice", cue: "I sit down", response: "" }), /reframe/);
assert.equal(commitProblem({ kind: "act", cue: "I open my laptop", response: "read one page" }), null);

assert.equal(
  commitSentence({ kind: "act", cue: "When I open my laptop", response: "read one page" }),
  "When I open my laptop, I read one page",
  "a cue already starting with 'when' must not produce 'When when'",
);
assert.equal(
  commitSentence({ kind: "notice", cue: "I feel resentment", response: "someone else's standard" }),
  "When I feel resentment, I see it as someone else's standard",
);

// ---- scoring ------------------------------------------------------------

assert.equal(accuracy([]), null, "no answers is not zero percent");
assert.equal(accuracy([{ correct: true }, { correct: false }]), 0.5);

// ---- the shelf ----------------------------------------------------------

const book = (slug, level, status, pending = null) => ({
  slug,
  number: 1,
  level,
  status,
  pendingContents: pending,
});

assert.ok(startable(book("a", "foundation", "unread")));
assert.ok(startable(book("a", "foundation", "set_aside")), "a set-aside book can be resumed");
assert.equal(startable(book("a", "foundation", "reading")), false);
assert.equal(
  startable(book("nvc", "intermediate", "unread", "contents unverified")),
  false,
  "a book whose contents were never verified cannot be started",
);

// What to offer when a book closes: unread only, easiest tier first. A
// set-aside book is resumed deliberately from the shelf, not recommended.
const shelf = [
  book("adv", "advanced", "unread"),
  book("mid", "intermediate", "unread"),
  book("found", "foundation", "unread"),
  book("aside", "foundation", "set_aside"),
  book("done", "foundation", "finished"),
  book("nvc", "foundation", "unread", "contents unverified"),
];
assert.deepEqual(
  suggestNext(shelf).map((b) => b.slug),
  ["found", "mid", "adv"],
);

// ---- the reading day ----------------------------------------------------

// Local, never UTC: a session at 11pm must stay on the day it happened.
const late = new Date(2026, 0, 5, 23, 30);
assert.equal(localDateOrToday(late), "2026-01-05");

// Only the open book takes writing.
assert.equal(notOpenProblem("reading"), null);
assert.equal(notOpenProblem("unread"), "Start this book to work on it.");
assert.equal(notOpenProblem("set_aside"), "Start this book to work on it.");
assert.equal(notOpenProblem("finished"), "This book is finished.");

// The exam: an idea's test pointed at a book.
{
  const DAY = 86_400_000;
  const now = 100 * DAY;
  assert.equal(bookExam([], false, 30, now).state, "locked", "a book not finished has no exam");
  assert.equal(bookExam([], true, 9, now).state, "coming", "nine questions cannot fill a sitting");
  const first = bookExam([], true, 10, now);
  assert.equal(first.state, "ready");
  assert.equal(first.nextAvailableAt, 0, "the first exam opens the moment the book is finished");
  // Passed yesterday: rung 2, a five-day gap, so it is waiting.
  const passed = bookExam([{ completedAt: now - DAY, score: 9 }], true, 30, now);
  assert.equal(passed.state, "waiting");
  assert.equal(passed.rung, 2);
  assert.equal(passed.nextAvailableAt, now - DAY + 5 * DAY);
  assert.equal(passed.lastScore, 9);
  // Failed three days ago: the gap stays at three, so it is back.
  const failed = bookExam([{ completedAt: now - 3 * DAY, score: 5 }], true, 30, now);
  assert.equal(failed.state, "ready");
  assert.equal(failed.rung, 1);
}
assert.equal(examWhy({ rationales: ["because"], options: ["a", "b", "c", "d"], answer_index: 2 }), "because");
assert.equal(examWhy({ rationales: ["w", "x", "y", "z"], options: ["a", "b", "c", "d"], answer_index: 2 }), "y");
assert.equal(examWhy({ rationales: [], options: ["a", "b"], answer_index: 0 }), "");

console.log("books: all checks passed");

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
  primeDone,
  recallDone,
  sectionMode,
  sessionComplete,
  startable,
  suggestNext,
  notOpenProblem,
} from "../lib/books.ts";

const blank = {
  expectation: "",
  priorBelief: "",
  readAt: null,
  centralClaim: "",
  ideaOne: "",
  ideaTwo: "",
  ideaThree: "",
  strongestPassage: "",
  disagreement: "",
  connection: "",
  practicalApplication: "",
  carriedQuestion: "",
  entryClientId: null,
  answeredCount: 0,
  questionCount: 0,
  hasCommit: false,
  completedAt: null,
};

// ---- the order ----------------------------------------------------------

assert.deepEqual(
  [...STEPS],
  ["prime", "read", "recall", "check", "extract", "commit"],
  "recall must come before check: once the options have been seen, the section can no longer test whether the answer could be produced",
);

assert.equal(currentStep(blank), "prime");

const primed = { ...blank, expectation: "how to start", priorBelief: "that I already do" };
assert.ok(primeDone(primed));
assert.equal(currentStep(primed), "read", "reading comes after the prior belief is recorded");

const read = { ...primed, readAt: 1 };
assert.equal(currentStep(read), "recall");

// Two fields are required, not seven. A section that gave one real idea must
// not be held up while two more are invented to fill the form.
assert.equal(recallDone({ ...read, centralClaim: "x" }), false);
const recalled = { ...read, centralClaim: "x", ideaOne: "y" };
assert.ok(recallDone(recalled));

// A section with no questions authored yet still runs; it just has nothing to
// check. Every book ships before its question bank does.
assert.equal(currentStep(recalled), "extract", "no questions means no check step");
assert.equal(currentStep({ ...recalled, questionCount: 3 }), "check");
assert.equal(currentStep({ ...recalled, questionCount: 3, answeredCount: 3 }), "extract");

const extracted = { ...recalled, entryClientId: "e1" };
assert.equal(currentStep(extracted), "commit");

// ---- finishing ----------------------------------------------------------

assert.equal(
  sessionComplete(extracted),
  false,
  "a section is not done until it has a commitment: the one step that reaches past the page",
);
assert.ok(sessionComplete({ ...extracted, hasCommit: true }));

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

console.log("books: all checks passed");

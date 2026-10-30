/**
 * What a book and a section currently are, worked out from the rows that
 * record what has happened to them.
 *
 * Pure on purpose, like lib/ideas.ts: no database, so the same rules can run
 * in the browser while a workout is being filled in and on the server when it
 * is saved. lib/bookState.ts is the half that touches the database.
 */

export const LEVELS = ["foundation", "intermediate", "advanced"] as const;
export type Level = (typeof LEVELS)[number];

export const BOOK_STATUSES = ["unread", "reading", "finished", "set_aside"] as const;
export type BookStatus = (typeof BOOK_STATUSES)[number];

/**
 * A practice section asks for an Act commitment -- when X, I do Y. An
 * interpretive one asks for a Notice commitment -- when X, I see it as Y.
 *
 * The distinction is the whole reason this feature is not a reading tracker.
 * Forcing "when X, I do Y" out of The Myth of Sisyphus produces a fake habit,
 * and letting Drucker off with a reframe wastes a chapter that contained a
 * real instruction. Both forms carry a cue, because a commitment without one
 * is a resolution.
 */
export const MODES = ["practice", "interpretive"] as const;
export type Mode = (typeof MODES)[number];

export const COMMIT_KINDS = ["act", "notice"] as const;
export type CommitKind = (typeof COMMIT_KINDS)[number];

export const FRICTION_OUTCOMES = ["held", "broke", "no_occasion"] as const;
export type FrictionOutcome = (typeof FRICTION_OUTCOMES)[number];

export const isLevel = (v: unknown): v is Level => LEVELS.includes(v as Level);
export const isBookStatus = (v: unknown): v is BookStatus =>
  BOOK_STATUSES.includes(v as BookStatus);
export const isMode = (v: unknown): v is Mode => MODES.includes(v as Mode);
export const isCommitKind = (v: unknown): v is CommitKind =>
  COMMIT_KINDS.includes(v as CommitKind);
export const isFrictionOutcome = (v: unknown): v is FrictionOutcome =>
  FRICTION_OUTCOMES.includes(v as FrictionOutcome);

/** The commitment a section asks for. Its own mode wins over the book's. */
export const commitKindFor = (mode: Mode): CommitKind =>
  mode === "practice" ? "act" : "notice";

export const sectionMode = (book: { mode: Mode }, section: { mode?: Mode | null }): Mode =>
  section.mode ?? book.mode;

// ---- the workout ---------------------------------------------------------

/**
 * The order is the load-bearing part.
 *
 * Recall comes before the questions, never after. Once three candidate answers
 * have been seen you can no longer find out whether you could have produced
 * the answer yourself, only whether you can recognise it among options -- and
 * recognition is the thing that feels like knowing without being it. Every
 * step after "read" is closed book for the same reason.
 */
export const STEPS = ["prime", "read", "recall", "check", "extract", "commit"] as const;
export type Step = (typeof STEPS)[number];

export type SessionShape = {
  expectation: string;
  priorBelief: string;
  readAt: number | null;
  centralClaim: string;
  ideaOne: string;
  ideaTwo: string;
  ideaThree: string;
  strongestPassage: string;
  disagreement: string;
  connection: string;
  practicalApplication: string;
  carriedQuestion: string;
  entryClientId: string | null;
  answeredCount: number;
  questionCount: number;
  hasCommit: boolean;
  completedAt: number | null;
};

const filled = (s: string) => s.trim().length > 0;

/** The prime is done when both before-reading questions have an answer. */
export const primeDone = (s: SessionShape) => filled(s.expectation) && filled(s.priorBelief);

/**
 * Recall is done when the claim and at least one idea are written. The other
 * fields are invited, not demanded: a section that genuinely yielded one idea
 * should not be blocked behind inventing two more to fill the form.
 */
export const recallDone = (s: SessionShape) => filled(s.centralClaim) && filled(s.ideaOne);

/** A section with no questions authored yet has nothing to check. */
export const checkDone = (s: SessionShape) =>
  s.questionCount === 0 || s.answeredCount >= s.questionCount;

export const extractDone = (s: SessionShape) => s.entryClientId !== null;

/** Where the workout currently stands. */
export function currentStep(s: SessionShape): Step {
  if (!primeDone(s)) return "prime";
  if (s.readAt === null) return "read";
  if (!recallDone(s)) return "recall";
  if (!checkDone(s)) return "check";
  if (!extractDone(s)) return "extract";
  return "commit";
}

/**
 * A section is finished only once it has a commitment. That was a deliberate
 * choice: the commit step is the one that touches real life, and an optional
 * step at the end of a form is the step everyone skips.
 */
export const sessionComplete = (s: SessionShape): boolean =>
  primeDone(s) &&
  s.readAt !== null &&
  recallDone(s) &&
  checkDone(s) &&
  extractDone(s) &&
  s.hasCommit;

export const stepIndex = (step: Step): number => STEPS.indexOf(step);

/**
 * The reading day, as the device sees it.
 *
 * Same rule as a habit completion: which evening you read on is a fact about
 * where you were standing, and must not shift when the row is read back
 * somewhere else. toISOString would answer in UTC and move a late-night
 * session onto tomorrow.
 */
export function localDateOrToday(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// ---- scoring -------------------------------------------------------------

export type AnswerShape = { correct: boolean };

/** Proportion correct, or null when nothing has been answered yet. */
export function accuracy(answers: AnswerShape[]): number | null {
  if (answers.length === 0) return null;
  return answers.filter((a) => a.correct).length / answers.length;
}

export type FrictionShape = { outcome: FrictionOutcome };

/**
 * How often a commitment held when it was actually tested.
 *
 * Occasions that never arose are excluded rather than counted as successes.
 * A commitment whose cue never fires has not been kept; it has not been tried,
 * and reporting that as a perfect record would be the flattering lie this
 * whole step exists to avoid.
 */
export function heldRate(checks: FrictionShape[]): number | null {
  const tested = checks.filter((c) => c.outcome !== "no_occasion");
  if (tested.length === 0) return null;
  return tested.filter((c) => c.outcome === "held").length / tested.length;
}

// ---- validation ----------------------------------------------------------

/**
 * A cue has to be something that happens, not something you feel about the
 * whole day. "When I feel unfocused" cannot fire; "when I open my laptop lid"
 * can. This cannot be checked mechanically, so the app asks in the form's
 * wording rather than pretending to validate it -- what is checked here is
 * only that the three parts are present.
 */
export type CommitDraft = { kind: CommitKind; cue: string; response: string; anchor?: string };

export function commitProblem(draft: CommitDraft): string | null {
  if (!isCommitKind(draft.kind)) return "kind must be act or notice";
  if (!filled(draft.cue)) return "A commitment needs a cue: when does it fire?";
  if (!filled(draft.response)) {
    return draft.kind === "act"
      ? "A commitment needs an action: what do you do?"
      : "A commitment needs a reframe: what do you see it as?";
  }
  return null;
}

/** One line, for the habit this commitment becomes. */
export function commitSentence(draft: CommitDraft): string {
  const cue = draft.cue.trim().replace(/^when\s+/i, "");
  const response = draft.response.trim();
  return draft.kind === "act"
    ? `When ${cue}, I ${response}`
    : `When ${cue}, I see it as ${response}`;
}

// ---- the shelf -----------------------------------------------------------

export type ShelfBook = {
  slug: string;
  number: number;
  level: Level;
  status: BookStatus;
  pendingContents: string | null;
};

export const levelRank = (level: Level): number => LEVELS.indexOf(level);

/** Foundation first, then curriculum order. The next book to pick leads. */
export const byLevelThenNumber = (a: ShelfBook, b: ShelfBook): number =>
  levelRank(a.level) - levelRank(b.level) || a.number - b.number;

/**
 * A book with no verified contents cannot be started. Nonviolent Communication
 * ships this way: the contents supplied were for a different book, and seeding
 * chapter titles that do not match the copy in hand would put the wrong
 * headings in front of the reader for the whole book.
 */
export const startable = (b: ShelfBook): boolean =>
  b.pendingContents === null && (b.status === "unread" || b.status === "set_aside");

/**
 * Why a book's sections cannot be worked on right now, or null when they can.
 * Only the open book takes writing: working on an unread or set-aside book
 * would be reading two at once by the back door, and a finished book is closed.
 */
export function notOpenProblem(status: string): string | null {
  if (status === "reading") return null;
  return status === "finished" ? "This book is finished." : "Start this book to work on it.";
}

export const activeBook = <T extends { status: BookStatus }>(books: T[]): T | null =>
  books.find((b) => b.status === "reading") ?? null;

/**
 * What to offer when a book is finished and the app asks what is next.
 * Unread books only, easiest tier first. A set-aside book is resumed from the
 * shelf rather than recommended, because it was set aside for a reason.
 */
export function suggestNext<T extends ShelfBook>(books: T[]): T[] {
  return books.filter((b) => b.status === "unread" && b.pendingContents === null).sort(byLevelThenNumber);
}

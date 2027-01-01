/**
 * When an idea's next test is due, and which ten questions it asks.
 *
 * Ideas keep the ladder the rest of the app runs on -- 3, 5, 8, 12, 18, 27,
 * 41, the same FIRST_GAP and GROWTH -- and count it in days rather than in
 * reviews. That difference is deliberate, not a drift. An entry surfaces
 * between other entries, so its gap is a position in a queue; an idea is
 * something you sit down and do, and nothing else is competing for the slot.
 * A counter also cannot say when to raise a notification, and the phone has
 * to know that in advance.
 *
 * Nothing here is stored. The rung is recomputed from the tests you have
 * taken and the questions from the answers you have given, so the web and the
 * phone reach the same conclusion from the same rows without agreeing on any
 * state in between.
 */

import { gapAfter } from "@/lib/schedule";

/** Ten questions, and finishing them finishes the session. */
export const QUESTIONS_PER_TEST = 10;

/**
 * Eight of ten. The gate is high because four options are a floor, not a
 * measure: guessing alone scores two and a half, so eight out of ten is a
 * weaker showing than eight out of ten on a question you had to answer cold.
 *
 * It was nine, which turned out to be nine against the wrong questions. Six
 * tests were sat under that pairing and scored 5, 4, 4, 6, 4 and 2 -- so the
 * rung never advanced, and a schedule that never advances is not a schedule.
 * The banks now ask for recall rather than reasoning, and eight leaves room
 * for two genuine slips without letting a half-guessed sitting through.
 */
export const PASS_SCORE = 8;

/**
 * Rung 7 is 41 days -- roughly nine tests a year, forever.
 *
 * Entries retire at twenty appearances because a lesson can finish becoming
 * part of you. A subject cannot: you wanted to keep it, and a thing you keep
 * has to be visited. So the gap stops growing instead of the idea stopping.
 */
export const MAX_RUNG = 7;

/**
 * The rung a question is held at once it has been missed twice.
 *
 * Same argument as the borrowed-lesson hold in the entry ladder, pointed at a
 * different signal. Getting a question right after failing it repeatedly
 * proves familiarity, and familiarity is what the bank exists to see through.
 * Eight tests apart is often enough to keep meeting it, rare enough not to
 * crowd out everything else. The hold never lifts.
 */
export const QUESTION_HOLD_RUNG = 3;
export const HOLD_AFTER_WRONG = 2;

const DAY_MS = 24 * 60 * 60 * 1000;

// ---- the idea's own schedule --------------------------------------------

export type IdeaTest = {
  /** Milliseconds. Duration arithmetic only -- never a calendar day, so a
   *  flight or a clock change cannot move a review. */
  completedAt: number;
  score: number;
};

export const passed = (test: IdeaTest): boolean => test.score >= PASS_SCORE;

/**
 * The same engine for a short bank. A theme's chapter, video or step may have
 * only a handful of questions, so a sitting asks all of them up to ten, and
 * the bar is the same eight in ten, rounded up: 3 of 3, 4 of 5, 8 of 10.
 */
export const testSize = (bankSize: number): number => Math.min(QUESTIONS_PER_TEST, Math.max(0, bankSize));
export const passScoreFor = (count: number): number =>
  count >= QUESTIONS_PER_TEST ? PASS_SCORE : Math.ceil((count * PASS_SCORE) / QUESTIONS_PER_TEST);

/**
 * How far up the ladder the idea has climbed.
 *
 * One rung per passing test, and a failing one leaves you where you were.
 * This is the whole of "the ladder widens on evidence, not on attendance":
 * sitting the test is not what earns the longer gap, answering it is.
 */
export function rung(tests: IdeaTest[]): number {
  const passes = tests.filter(passed).length;
  return Math.min(1 + passes, MAX_RUNG);
}

/** Days until the next test, given everything sat so far. 3, 5, 8, 12 ... 41. */
export function gapDays(tests: IdeaTest[]): number {
  return gapAfter(rung(tests));
}

/**
 * When the next test may be taken, or null while the idea is still locked
 * behind its videos.
 *
 * Videos gate only the first test. Adding a video to a playlist someone is
 * already reviewing marks it unwatched but must not revoke a test they have
 * already earned -- here you are both the author and the reader, and being
 * punished for your own edit is the wrong way round.
 */
export function nextAvailableAt(
  tests: IdeaTest[],
  allVideosWatched: boolean,
): number | null {
  if (tests.length === 0) return allVideosWatched ? 0 : null;
  const last = Math.max(...tests.map((t) => t.completedAt));
  return last + gapDays(tests) * DAY_MS;
}

export function isAvailable(
  tests: IdeaTest[],
  allVideosWatched: boolean,
  now: number,
): boolean {
  const at = nextAvailableAt(tests, allVideosWatched);
  return at !== null && now >= at;
}

// ---- which ten questions ------------------------------------------------

export type QuestionAnswer = {
  questionId: string;
  correct: boolean;
  /** Which test this answer belongs to, counted from 1 in completion order. */
  testIndex: number;
};

export type QuestionState = {
  questionId: string;
  /** Consecutive corrects since the last wrong. Zero if never seen. */
  streak: number;
  wrongCount: number;
  /** Tests completed since this question last appeared. Infinity if never. */
  testsSince: number;
};

/**
 * Folds the answer log into one state per question.
 *
 * `totalTests` is the number of completed tests, which is what "how long ago"
 * is measured in. A question's clock runs in tests rather than in days
 * because that is the unit it is actually exposed to: an idea reviewed every
 * 41 days and one reviewed every 3 should not treat the same question as
 * differently overdue.
 */
export function foldAnswers(
  questionIds: string[],
  answers: QuestionAnswer[],
  totalTests: number,
): QuestionState[] {
  const byQuestion = new Map<string, QuestionAnswer[]>();
  for (const a of answers) {
    const list = byQuestion.get(a.questionId);
    if (list) list.push(a);
    else byQuestion.set(a.questionId, [a]);
  }

  return questionIds.map((questionId) => {
    const history = (byQuestion.get(questionId) ?? []).sort(
      (a, b) => a.testIndex - b.testIndex,
    );
    if (history.length === 0) {
      return { questionId, streak: 0, wrongCount: 0, testsSince: Infinity };
    }

    let streak = 0;
    let wrongCount = 0;
    for (const a of history) {
      if (a.correct) streak += 1;
      else {
        streak = 0;
        wrongCount += 1;
      }
    }
    const lastSeen = history[history.length - 1].testIndex;
    return { questionId, streak, wrongCount, testsSince: totalTests - lastSeen };
  });
}

/** The gap, in tests, this question has earned. */
export function questionGap(state: QuestionState): number {
  const held = state.wrongCount >= HOLD_AFTER_WRONG;
  const rung = held
    ? Math.min(state.streak + 1, QUESTION_HOLD_RUNG)
    : state.streak + 1;
  return gapAfter(Math.min(rung, MAX_RUNG));
}

/** How far past due it is. Positive means it is owed to you. */
export function overdue(state: QuestionState): number {
  return state.testsSince - questionGap(state);
}

/**
 * The ten questions the next test should ask.
 *
 * Most overdue first, which does all the work at once. A question never seen
 * is infinitely overdue, so the whole bank is covered before anything comes
 * back -- thirty questions over ten slots is three tests, and gapAfter(1) is
 * three, so the first rung and one full pass of the bank are the same length.
 * A question answered right keeps pushing itself further out, which is why
 * the selection does not feel repetitive without any randomness in it: it
 * stops appearing because it earned that, not because a die was rolled.
 *
 * Ties break toward the questions that have caught you out most often, then
 * by id, so both devices choose the same ten from the same log.
 */
export function selectQuestions(
  states: QuestionState[],
  count = QUESTIONS_PER_TEST,
): string[] {
  return [...states]
    .sort(
      (a, b) =>
        overdue(b) - overdue(a) ||
        b.wrongCount - a.wrongCount ||
        a.questionId.localeCompare(b.questionId),
    )
    .slice(0, count)
    .map((s) => s.questionId);
}

// ---- display -------------------------------------------------------------

/** "in 3 days", "in 4 hours", "in 12 minutes" -- coarse on purpose. */
export function formatWait(ms: number): string {
  if (ms <= 0) return "now";
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `in ${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.round(ms / 3_600_000);
  if (hours < 48) return `in ${hours} hour${hours === 1 ? "" : "s"}`;
  const days = Math.round(ms / DAY_MS);
  return `in ${days} day${days === 1 ? "" : "s"}`;
}

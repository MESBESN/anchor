/**
 * Assembles what a book currently is, from the rows that record what has
 * happened to it.
 *
 * Kept apart from lib/books.ts, which stays pure so the same rules can run in
 * the browser while a workout is being filled in. This half touches the
 * database.
 */

import {
  BOOK_EXAM_ORDINAL,
  bookExamQuestionCounts,
  entriesByClientIds,
  getBook,
  listBookExamAnswers,
  listBookExams,
  type BookExamRow,
  listAllBookSections,
  listAllBookSessions,
  listBookAnswers,
  listBookCommits,
  listBookQuestions,
  listBookSections,
  listBookSessions,
  listBooks,
  reviewsForEntries,
  type BookQuestionRow,
  type BookRow,
  type BookSectionRow,
  type BookSessionRow,
} from "@/lib/db";
import {
  bookExam,
  commitKindFor,
  currentStep,
  sectionMode,
  sessionComplete,
  type BookExam,
  type BookStatus,
  type CommitKind,
  type Level,
  type Mode,
  type SessionShape,
  type Step,
} from "@/lib/books";
import { foldAnswers, selectQuestions } from "@/lib/ideas";

export type SectionView = {
  ordinal: number;
  kind: "section" | "group";
  label: string;
  title: string;
  blurb: string;
  pageStart: number | null;
  pageEnd: number | null;
  mode: Mode;
  commitKind: CommitKind;
  /** Null until the section has been opened. */
  step: Step | null;
  complete: boolean;
};

export type BookSummary = {
  slug: string;
  number: number;
  title: string;
  subtitle: string | null;
  author: string;
  translator: string | null;
  topic: string;
  level: Level;
  mode: Mode;
  unit: string;
  pages: number | null;
  isbn: string | null;
  edition: string | null;
  note: string | null;
  pendingContents: string | null;
  status: BookStatus;
  startedAt: string | null;
  finishedAt: string | null;
  sectionCount: number;
  completedCount: number;
  exam: BookExam;
};

/** What the exam state is worked out from, loaded once for every book. */
type ExamRows = { exams: BookExamRow[]; questionCounts: Map<string, number>; now: number };

async function loadExamRows(userId: number, now = Date.now()): Promise<ExamRows> {
  const [exams, questionCounts] = await Promise.all([listBookExams(userId), bookExamQuestionCounts(userId)]);
  return { exams, questionCounts, now };
}

const toMode = (v: string): Mode => (v === "practice" ? "practice" : "interpretive");
const toLevel = (v: string): Level =>
  v === "foundation" || v === "advanced" ? v : "intermediate";
const toStatus = (v: string): BookStatus =>
  v === "reading" || v === "finished" || v === "set_aside" ? v : "unread";

/** The session as lib/books.ts wants to see it, with its answer count folded in. */
function toShape(session: BookSessionRow, hasCommit: boolean): SessionShape {
  return {
    readAt: session.read_at ? new Date(session.read_at).getTime() : null,
    entryClientId: session.entry_client_id,
    hasCommit,
    completedAt: session.completed_at ? new Date(session.completed_at).getTime() : null,
  };
}

const readable = (s: BookSectionRow) => s.kind !== "group";

function summarise(
  book: BookRow,
  sections: BookSectionRow[],
  sessions: BookSessionRow[],
  rows: ExamRows,
): BookSummary {
  const mine = sections.filter((s) => s.book_client_id === book.client_id).filter(readable);
  const done = sessions.filter(
    (s) => s.book_client_id === book.client_id && s.completed_at !== null,
  );
  return {
    slug: book.client_id,
    number: book.number,
    title: book.title,
    subtitle: book.subtitle,
    author: book.author,
    translator: book.translator,
    topic: book.topic,
    level: toLevel(book.level),
    mode: toMode(book.mode),
    unit: book.unit,
    pages: book.pages,
    isbn: book.isbn,
    edition: book.edition,
    note: book.note,
    pendingContents: book.pending_contents,
    status: toStatus(book.status),
    startedAt: book.started_at,
    finishedAt: book.finished_at,
    sectionCount: mine.length,
    completedCount: done.length,
    exam: bookExam(
      rows.exams
        .filter((e) => e.book_client_id === book.client_id)
        .map((e) => ({ completedAt: new Date(e.completed_at).getTime(), score: e.score })),
      book.status === "finished",
      rows.questionCounts.get(book.client_id) ?? 0,
      rows.now,
    ),
  };
}

/** The shelf: every book with enough state to sort and label it. */
export async function listBookSummaries(userId: number): Promise<BookSummary[]> {
  const [books, sections, sessions, rows] = await Promise.all([
    listBooks(userId),
    listAllBookSections(userId),
    listAllBookSessions(userId),
    loadExamRows(userId),
  ]);
  return books.map((b) => summarise(b, sections, sessions, rows));
}

export type BookHarvestEntry = {
  clientId: string;
  lesson: string;
  quote: string;
  author: string | null;
  sectionOrdinal: number;
  sectionTitle: string;
  /** Averaged 1/2/3 ratings, or null before the first review. */
  averageRating: number | null;
  reviewCount: number;
  /**
   * True once a review reported that the situation came up and the lesson met
   * it. This is the friction evidence: a lesson can be rated "part of me"
   * every round and still never have fired.
   */
  fired: boolean;
  /** Null while it is still a candidate: extracted, not yet committed. */
  committedAt: string | null;
};

export type BookCommitView = {
  clientId: string;
  sectionOrdinal: number;
  kind: CommitKind;
  cue: string;
  response: string;
  anchor: string;
  habitClientId: string | null;
  createdAt: string;
};

export type BookDetail = {
  book: BookSummary;
  sections: SectionView[];
  harvest: BookHarvestEntry[];
  commits: BookCommitView[];
  /** How many extracted lessons have ever fired in life. */
  firedCount: number;
  /** The next section to work on, or null when the book is done. */
  nextOrdinal: number | null;
};

export async function getBookDetail(
  userId: number,
  slug: string,
): Promise<BookDetail | null> {
  const book = await getBook(userId, slug);
  if (!book) return null;

  const [sections, sessions, commits] = await Promise.all([
    listBookSections(userId, slug),
    listBookSessions(userId, slug),
    listBookCommits(userId, slug),
  ]);

  const sessionByOrdinal = new Map(sessions.map((s) => [s.section_ordinal, s]));
  const commitByOrdinal = new Map(commits.map((c) => [c.section_ordinal, c]));

  const bookMode = toMode(book.mode);
  const sectionViews: SectionView[] = sections.map((s) => {
    const mode = sectionMode({ mode: bookMode }, { mode: s.mode ? toMode(s.mode) : null });
    const session = sessionByOrdinal.get(s.ordinal) ?? null;
    const shape = session ? toShape(session, commitByOrdinal.has(s.ordinal)) : null;
    return {
      ordinal: s.ordinal,
      kind: s.kind === "group" ? "group" : "section",
      label: s.label,
      title: s.title,
      blurb: s.blurb,
      pageStart: s.page_start,
      pageEnd: s.page_end,
      mode,
      commitKind: commitKindFor(mode),
      step: shape ? currentStep(shape) : null,
      complete: shape ? sessionComplete(shape) && session!.completed_at !== null : false,
    };
  });

  const entryIds = sessions
    .map((s) => s.entry_client_id)
    .filter((id): id is string => id !== null);
  const [entries, reviews] = await Promise.all([
    entriesByClientIds(userId, entryIds),
    reviewsForEntries(userId, entryIds),
  ]);
  const entryById = new Map(entries.map((e) => [e.client_id, e]));
  const titleByOrdinal = new Map(sections.map((s) => [s.ordinal, s.title]));

  const harvest: BookHarvestEntry[] = sessions
    .filter((s) => s.entry_client_id && entryById.has(s.entry_client_id))
    .map((s) => {
      const entry = entryById.get(s.entry_client_id!)!;
      const mine = reviews.filter((r) => r.entry_client_id === entry.client_id);
      const rated = mine.map((r) => r.rating);
      return {
        clientId: entry.client_id,
        lesson: entry.lesson,
        quote: entry.quote,
        author: entry.author,
        sectionOrdinal: s.section_ordinal,
        sectionTitle: titleByOrdinal.get(s.section_ordinal) ?? "",
        averageRating: rated.length ? rated.reduce((a, b) => a + b, 0) / rated.length : null,
        reviewCount: mine.length,
        fired: mine.some((r) => r.fired === true),
        committedAt: entry.committed_at,
      };
    });

  const nextSection = sectionViews.find((s) => s.kind === "section" && !s.complete);

  return {
    book: summarise(book, sections, sessions, await loadExamRows(userId)),
    sections: sectionViews,
    harvest,
    commits: commits.map((c) => ({
      clientId: c.client_id,
      sectionOrdinal: c.section_ordinal,
      kind: c.kind === "act" ? "act" : "notice",
      cue: c.cue,
      response: c.response,
      anchor: c.anchor,
      habitClientId: c.habit_client_id,
      createdAt: c.created_at,
    })),
    firedCount: harvest.filter((h) => h.fired).length,
    nextOrdinal: nextSection?.ordinal ?? null,
  };
}

export type SectionWorkout = {
  book: BookSummary;
  section: SectionView;
  /** The section before and after, for moving through a book without going back. */
  previousOrdinal: number | null;
  nextOrdinal: number | null;
  session: {
    clientId: string;
    localDate: string;
    readAt: string | null;
    completedAt: string | null;
    entryClientId: string | null;
  } | null;
  /** The lesson this chapter left, once written. */
  lesson: { lesson: string; quote: string } | null;
  commit: BookCommitView | null;
};

export async function getSectionWorkout(
  userId: number,
  slug: string,
  ordinal: number,
): Promise<SectionWorkout | null> {
  const detail = await getBookDetail(userId, slug);
  if (!detail) return null;

  const section = detail.sections.find((s) => s.ordinal === ordinal && s.kind === "section");
  if (!section) return null;

  const readableOrdinals = detail.sections.filter((s) => s.kind === "section").map((s) => s.ordinal);
  const at = readableOrdinals.indexOf(ordinal);
  const session = (await listBookSessions(userId, slug)).find((s) => s.section_ordinal === ordinal) ?? null;
  const kept = detail.harvest.find((h) => h.sectionOrdinal === ordinal) ?? null;

  return {
    book: detail.book,
    section,
    previousOrdinal: at > 0 ? readableOrdinals[at - 1] : null,
    nextOrdinal: at >= 0 && at < readableOrdinals.length - 1 ? readableOrdinals[at + 1] : null,
    session: session
      ? {
          clientId: session.client_id,
          localDate: session.local_date,
          readAt: session.read_at,
          completedAt: session.completed_at,
          entryClientId: session.entry_client_id,
        }
      : null,
    lesson: kept ? { lesson: kept.lesson, quote: kept.quote } : null,
    commit: detail.commits.find((c) => c.sectionOrdinal === ordinal) ?? null,
  };
}

// ---- the exam ---------------------------------------------------------------

export type ExamQuestion = { clientId: string; stem: string; options: string[] };

/**
 * The ten questions for a book's next exam, chosen the way an idea's are
 * (lib/ideas.ts selectQuestions): most overdue first, never-seen first of all.
 * The answer key stays on the server.
 */
export async function buildBookExam(
  userId: number,
  slug: string,
): Promise<{ testIndex: number; questions: ExamQuestion[] }> {
  const [questions, exams, answers] = await Promise.all([
    listBookQuestions(userId, slug, BOOK_EXAM_ORDINAL),
    listBookExams(userId),
    listBookExamAnswers(userId, slug),
  ]);
  const taken = exams.filter((e) => e.book_client_id === slug).length;
  const states = foldAnswers(
    questions.map((q) => q.client_id),
    answers.map((a) => ({ questionId: a.question_client_id, correct: a.correct, testIndex: a.test_index })),
    taken,
  );
  const byId = new Map(questions.map((q) => [q.client_id, q]));
  return {
    testIndex: taken + 1,
    questions: selectQuestions(states).map((id) => {
      const q = byId.get(id)!;
      return { clientId: q.client_id, stem: q.stem, options: q.options };
    }),
  };
}

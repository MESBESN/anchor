/**
 * Assembles what a book currently is, from the rows that record what has
 * happened to it.
 *
 * Kept apart from lib/books.ts, which stays pure so the same rules can run in
 * the browser while a workout is being filled in. This half touches the
 * database.
 */

import {
  entriesByClientIds,
  getBook,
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
  accuracy,
  commitKindFor,
  currentStep,
  sectionMode,
  sessionComplete,
  type BookStatus,
  type CommitKind,
  type Level,
  type Mode,
  type SessionShape,
  type Step,
} from "@/lib/books";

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
  questionCount: number;
  answeredCount: number;
  difficulty: number | null;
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
};

const toMode = (v: string): Mode => (v === "practice" ? "practice" : "interpretive");
const toLevel = (v: string): Level =>
  v === "foundation" || v === "advanced" ? v : "intermediate";
const toStatus = (v: string): BookStatus =>
  v === "reading" || v === "finished" || v === "set_aside" ? v : "unread";

/** The session as lib/books.ts wants to see it, with its answer count folded in. */
function toShape(
  session: BookSessionRow,
  questionCount: number,
  answeredCount: number,
  hasCommit: boolean,
): SessionShape {
  return {
    expectation: session.expectation,
    priorBelief: session.prior_belief,
    readAt: session.read_at ? new Date(session.read_at).getTime() : null,
    centralClaim: session.central_claim,
    ideaOne: session.idea_one,
    ideaTwo: session.idea_two,
    ideaThree: session.idea_three,
    strongestPassage: session.strongest_passage,
    disagreement: session.disagreement,
    connection: session.connection,
    practicalApplication: session.practical_application,
    carriedQuestion: session.carried_question,
    entryClientId: session.entry_client_id,
    answeredCount,
    questionCount,
    hasCommit,
    completedAt: session.completed_at ? new Date(session.completed_at).getTime() : null,
  };
}

const readable = (s: BookSectionRow) => s.kind !== "group";

function summarise(book: BookRow, sections: BookSectionRow[], sessions: BookSessionRow[]): BookSummary {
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
  };
}

/** The shelf: every book with enough state to sort and label it. */
export async function listBookSummaries(userId: number): Promise<BookSummary[]> {
  const [books, sections, sessions] = await Promise.all([
    listBooks(userId),
    listAllBookSections(userId),
    listAllBookSessions(userId),
  ]);
  return books.map((b) => summarise(b, sections, sessions));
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
  /** Correct answers over answered questions, across the whole book. */
  accuracy: number | null;
  answeredTotal: number;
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
  const answers = await listBookAnswers(userId, sessions.map((s) => s.client_id));
  const answersBySession = new Map<string, typeof answers>();
  for (const a of answers) {
    const list = answersBySession.get(a.session_client_id) ?? [];
    list.push(a);
    answersBySession.set(a.session_client_id, list);
  }

  // Questions are authored a book at a time, so most sections have none yet.
  // One query for the book rather than one per section.
  const allQuestions = await Promise.all(
    sections.filter(readable).map((s) => listBookQuestions(userId, slug, s.ordinal)),
  );
  const questionsByOrdinal = new Map<number, BookQuestionRow[]>();
  sections.filter(readable).forEach((s, i) => questionsByOrdinal.set(s.ordinal, allQuestions[i]));

  const bookMode = toMode(book.mode);
  const sectionViews: SectionView[] = sections.map((s) => {
    const mode = sectionMode({ mode: bookMode }, { mode: s.mode ? toMode(s.mode) : null });
    const session = sessionByOrdinal.get(s.ordinal) ?? null;
    const questionCount = questionsByOrdinal.get(s.ordinal)?.length ?? 0;
    const answered = session ? (answersBySession.get(session.client_id)?.length ?? 0) : 0;
    const shape = session
      ? toShape(session, questionCount, answered, commitByOrdinal.has(s.ordinal))
      : null;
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
      questionCount,
      answeredCount: answered,
      difficulty: session?.difficulty ?? null,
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
    book: summarise(book, sections, sessions),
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
    accuracy: accuracy(answers.map((a) => ({ correct: a.correct }))),
    answeredTotal: answers.length,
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
    plannedPages: number | null;
    completedPages: number | null;
    readingMinutes: number | null;
    difficulty: number | null;
    expectation: string;
    priorBelief: string;
    centralClaim: string;
    ideaOne: string;
    ideaTwo: string;
    ideaThree: string;
    strongestPassage: string;
    disagreement: string;
    connection: string;
    connectionEntryClientId: string | null;
    practicalApplication: string;
    carriedQuestion: string;
    entryClientId: string | null;
    readAt: string | null;
    completedAt: string | null;
  } | null;
  /**
   * Questions with the key and rationales withheld until answered, so the page
   * cannot leak the answer into the markup before the reader has committed to
   * one. What has already been answered comes back with its rationale.
   */
  questions: {
    clientId: string;
    stem: string;
    options: string[];
    answeredIndex: number | null;
    correctIndex: number | null;
    rationales: string[] | null;
  }[];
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

  const [sessions, questions] = await Promise.all([
    listBookSessions(userId, slug),
    listBookQuestions(userId, slug, ordinal),
  ]);
  const session = sessions.find((s) => s.section_ordinal === ordinal) ?? null;
  const answers = session ? await listBookAnswers(userId, [session.client_id]) : [];
  const answerByQuestion = new Map(answers.map((a) => [a.question_client_id, a]));

  return {
    book: detail.book,
    section,
    previousOrdinal: at > 0 ? readableOrdinals[at - 1] : null,
    nextOrdinal: at >= 0 && at < readableOrdinals.length - 1 ? readableOrdinals[at + 1] : null,
    session: session
      ? {
          clientId: session.client_id,
          localDate: session.local_date,
          plannedPages: session.planned_pages,
          completedPages: session.completed_pages,
          readingMinutes: session.reading_minutes,
          difficulty: session.difficulty,
          expectation: session.expectation,
          priorBelief: session.prior_belief,
          centralClaim: session.central_claim,
          ideaOne: session.idea_one,
          ideaTwo: session.idea_two,
          ideaThree: session.idea_three,
          strongestPassage: session.strongest_passage,
          disagreement: session.disagreement,
          connection: session.connection,
          connectionEntryClientId: session.connection_entry_client_id,
          practicalApplication: session.practical_application,
          carriedQuestion: session.carried_question,
          entryClientId: session.entry_client_id,
          readAt: session.read_at,
          completedAt: session.completed_at,
        }
      : null,
    questions: questions.map((q) => {
      const answered = answerByQuestion.get(q.client_id) ?? null;
      return {
        clientId: q.client_id,
        stem: q.stem,
        options: q.options,
        answeredIndex: answered?.chosen_index ?? null,
        correctIndex: answered ? q.answer_index : null,
        rationales: answered ? q.rationales : null,
      };
    }),
    commit: detail.commits.find((c) => c.sectionOrdinal === ordinal) ?? null,
  };
}

import {
  foldAnswers,
  gapDays,
  MAX_RUNG,
  passScoreFor,
  PASS_SCORE,
  selectQuestions,
  testSize,
  type IdeaTest,
} from "@/lib/ideas";
import type { RoadmapView } from "@/lib/roadmap";

// The Goals tab is a handful of themes. A theme is a roadmap (lib/roadmap.ts,
// which stays the backbone) with a colour, a status, and the books and videos
// it is walked with; any of those, and any step, can carry a test.
//
// Pure, like lib/roadmap.ts, so the routes, the page and the checks agree.

/** At most this many themes are active at once. */
export const MAX_ACTIVE_THEMES = 3;

export const THEME_STATUSES = ["active", "retired"] as const;
export type ThemeStatus = (typeof THEME_STATUSES)[number];

/** What a test is attached to. */
export const TEST_KINDS = ["step", "book", "chapter", "video"] as const;
export type TestKind = (typeof TEST_KINDS)[number];
export const isTestKind = (v: unknown): v is TestKind => TEST_KINDS.includes(v as TestKind);

export const ITEM_KINDS = ["book", "chapter", "video"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

/** The palette a theme without its own colour is given, in order. Blue first. */
export const THEME_COLORS = ["#3b6fb6", "#2f8f83", "#b5673a", "#7a5cb0", "#b0476a", "#5f7f3a"];

export const FULL_MESSAGE =
  "Three themes are already active. Retire one first — three at a time is what keeps each of them moving.";

// ---- rows ------------------------------------------------------------------

export type ThemeItemRow = {
  client_id: string;
  roadmap_client_id: string;
  kind: ItemKind;
  parent_client_id: string | null;
  title: string;
  author: string | null;
  url: string | null;
  minutes: number | null;
  week: number | null;
  level_id: string | null;
  step_client_id: string | null;
  position: number;
  done_at: string | null;
  done_on: string | null;
  deleted_at: string | null;
};

export type ThemeQuestionRow = {
  client_id: string;
  roadmap_client_id: string;
  target_kind: TestKind;
  target_client_id: string;
  position: number;
  stem: string;
  options: string[];
  answer_index: number;
  why: string | null;
  deleted_at: string | null;
};

export type ThemeTestRow = {
  client_id: string;
  target_kind: TestKind;
  target_client_id: string;
  test_index: number;
  score: number;
  question_count: number;
  completed_at: string;
};

export type ThemeAnswerRow = {
  target_client_id: string;
  question_client_id: string;
  test_index: number;
  correct: boolean;
};

// ---- tests -----------------------------------------------------------------

/**
 * Where one attached test stands. The same widening gap as an idea's test,
 * with no gate in front of the first sitting: a test is there because it was
 * wanted, so it can be sat as soon as the material has been met.
 */
export type TestState = "ready" | "waiting";

export type TestSummary = {
  kind: TestKind;
  target: string;
  questionCount: number;
  state: TestState;
  nextAvailableAt: number | null;
  testsTaken: number;
  rung: number;
  lastScore: number | null;
  lastOutOf: number | null;
  passScore: number;
};

const passedTest = (t: ThemeTestRow) => t.score >= passScoreFor(t.question_count);

/** The engine counts passes by score; a short test passes on its own bar. */
function asIdeaTests(tests: ThemeTestRow[]): IdeaTest[] {
  return tests.map((t) => ({ completedAt: Date.parse(t.completed_at), score: passedTest(t) ? PASS_SCORE : 0 }));
}

export function testSummary(
  kind: TestKind,
  target: string,
  questionCount: number,
  tests: ThemeTestRow[],
  now: number,
): TestSummary {
  const own = tests
    .filter((t) => t.target_kind === kind && t.target_client_id === target)
    .sort((a, b) => a.test_index - b.test_index);
  const ideaTests = asIdeaTests(own);
  const last = own.at(-1) ?? null;
  const next = last ? Date.parse(last.completed_at) + gapDays(ideaTests) * 86_400_000 : 0;
  const passes = own.filter(passedTest).length;
  return {
    kind,
    target,
    questionCount,
    state: now >= next ? "ready" : "waiting",
    nextAvailableAt: last ? next : null,
    testsTaken: own.length,
    rung: Math.min(1 + passes, MAX_RUNG),
    lastScore: last?.score ?? null,
    lastOutOf: last?.question_count ?? null,
    passScore: passScoreFor(testSize(questionCount)),
  };
}

/** The questions the next sitting asks: the ideas' most-overdue-first, over a short bank too. */
export function pickQuestions(
  questions: ThemeQuestionRow[],
  answers: ThemeAnswerRow[],
  testsTaken: number,
): ThemeQuestionRow[] {
  const states = foldAnswers(
    questions.map((q) => q.client_id),
    answers.map((a) => ({ questionId: a.question_client_id, correct: a.correct, testIndex: a.test_index })),
    testsTaken,
  );
  const byId = new Map(questions.map((q) => [q.client_id, q]));
  return selectQuestions(states, testSize(questions.length)).map((id) => byId.get(id)!);
}

// ---- the view ----------------------------------------------------------------

export type ThemeItemView = {
  clientId: string;
  kind: ItemKind;
  title: string;
  author: string | null;
  url: string | null;
  minutes: number | null;
  week: number | null;
  /** The Monday-based first day of its week, counted from the theme's start. */
  weekStarts: string | null;
  levelId: string | null;
  stepClientId: string | null;
  done: boolean;
  doneOn: string | null;
  test: TestSummary | null;
};

export type BookView = ThemeItemView & { chapters: ThemeItemView[]; chaptersDone: number };

export type ThemeView = {
  clientId: string;
  title: string;
  color: string;
  status: ThemeStatus;
  /** Active by its status but past the first three, so it waits for a place. */
  waiting: boolean;
  retiredAt: string | null;
  roadmap: RoadmapView;
  books: BookView[];
  videos: ThemeItemView[];
  /** Tests on steps, by step id. */
  stepTests: Record<string, TestSummary>;
  /** Everything counted together: must steps, chapters (or books without any) and videos. */
  progress: number;
  /** One line under the title. */
  summary: string;
  /** The block (level) today falls in, if the theme has blocks. */
  blockTitle: string | null;
};

export type ThemeRow = {
  client_id: string;
  theme_status?: string | null;
  theme_color?: string | null;
  retired_at?: string | null;
  created_at: string;
};

export const themeStatus = (row: Pick<ThemeRow, "theme_status">): ThemeStatus =>
  row.theme_status === "retired" ? "retired" : "active";

function plusDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** How many active themes there are, the way the limit counts them. */
export function activeCount(rows: Pick<ThemeRow, "theme_status">[]): number {
  return rows.filter((r) => themeStatus(r) === "active").length;
}

/** Why a theme cannot be made active, or null when it can. */
export function activateProblem(rows: (Pick<ThemeRow, "theme_status" | "client_id">)[], clientId: string): string | null {
  const row = rows.find((r) => r.client_id === clientId);
  if (!row) return "No such theme.";
  if (themeStatus(row) === "active") return null;
  return activeCount(rows) >= MAX_ACTIVE_THEMES ? FULL_MESSAGE : null;
}

export function buildThemeViews(params: {
  rows: ThemeRow[];
  roadmaps: RoadmapView[];
  items: ThemeItemRow[];
  questions: ThemeQuestionRow[];
  tests: ThemeTestRow[];
  today: string;
  now: number;
}): ThemeView[] {
  const { now, today } = params;
  const live = params.items.filter((i) => i.deleted_at === null);
  const bank = new Map<string, number>();
  for (const q of params.questions) {
    if (q.deleted_at !== null) continue;
    const key = `${q.target_kind}:${q.target_client_id}`;
    bank.set(key, (bank.get(key) ?? 0) + 1);
  }
  const testOf = (kind: TestKind, target: string): TestSummary | null => {
    const count = bank.get(`${kind}:${target}`) ?? 0;
    return count > 0 ? testSummary(kind, target, count, params.tests, now) : null;
  };

  // Oldest first, so the three that were active first keep their places.
  const ordered = [...params.rows].sort((a, b) => a.created_at.localeCompare(b.created_at));
  let activeSeen = 0;
  const views: ThemeView[] = [];
  ordered.forEach((row, index) => {
    const roadmap = params.roadmaps.find((r) => r.clientId === row.client_id);
    if (!roadmap) return;
    const status = themeStatus(row);
    const waiting = status === "active" && ++activeSeen > MAX_ACTIVE_THEMES;
    const mine = live.filter((i) => i.roadmap_client_id === row.client_id).sort((a, b) => a.position - b.position);
    const itemView = (i: ThemeItemRow): ThemeItemView => ({
      clientId: i.client_id,
      kind: i.kind,
      title: i.title,
      author: i.author,
      url: i.url,
      minutes: i.minutes === null ? null : Number(i.minutes),
      week: i.week,
      weekStarts: i.week ? plusDays(roadmap.startDate, (i.week - 1) * 7) : null,
      levelId: i.level_id,
      stepClientId: i.step_client_id,
      done: i.done_at !== null,
      doneOn: i.done_on ? String(i.done_on).slice(0, 10) : null,
      test: testOf(i.kind, i.client_id),
    });
    const books: BookView[] = mine
      .filter((i) => i.kind === "book")
      .map((b) => {
        const chapters = mine.filter((c) => c.kind === "chapter" && c.parent_client_id === b.client_id).map(itemView);
        return { ...itemView(b), chapters, chaptersDone: chapters.filter((c) => c.done).length };
      });
    const videos = mine.filter((i) => i.kind === "video").map(itemView);
    const stepTests: Record<string, TestSummary> = {};
    for (const n of roadmap.nodes) {
      const t = testOf("step", n.clientId);
      if (t) stepTests[n.clientId] = t;
    }

    // Steps weigh by what they are; a book counts its chapters, a video once.
    const parts: { done: boolean }[] = [
      ...roadmap.nodes.filter((n) => !n.bonus).map((n) => ({ done: n.state === "done" })),
      ...books.flatMap((b) => (b.chapters.length > 0 ? b.chapters : [b])),
      ...videos,
    ];
    const progress = parts.length === 0 ? 0 : parts.filter((p) => p.done).length / parts.length;
    const block = roadmap.levels.find((l) => l.startDate <= today && (l.endDate === null || today <= l.endDate));
    const bits = [
      `${roadmap.doneCount} of ${roadmap.nodeCount} steps`,
      books.length > 0 && `${books.length} book${books.length === 1 ? "" : "s"}`,
      videos.length > 0 && `${videos.length} video${videos.length === 1 ? "" : "s"}`,
    ].filter(Boolean);
    views.push({
      clientId: row.client_id,
      title: roadmap.title,
      color: row.theme_color || THEME_COLORS[index % THEME_COLORS.length],
      status,
      waiting,
      retiredAt: row.retired_at ?? null,
      roadmap,
      books,
      videos,
      stepTests,
      progress,
      summary: bits.join(" · "),
      blockTitle: block?.title ?? null,
    });
  });
  return views;
}

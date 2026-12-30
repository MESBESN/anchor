import type {
  RoadmapCategoryRow,
  RoadmapData,
  RoadmapNodeRow,
  RoadmapRow,
  RoadmapTimerSessionRow,
} from "@/lib/db";
import { buildLevels, type LevelView } from "@/lib/roadmapLevels";
import { isoDay } from "@/lib/work";

// A roadmap is a big goal written out in full beforehand. Steps sit in
// categories and unlock through prerequisites, so it reads as a skill tree:
// anything unlocked can be picked up, up to ACTIVE_LIMIT at a time.
//
// Time is planned, not tracked per step. A step's estimate is its video hours
// times how hard it is, divided by how much faster than the video you expect
// to go. Deadlines belong to categories, and pace compares the estimate of
// what is done against a straight line from the start date to the deadline.
//
// Everything here is pure so the routes and the browser reach the same answer.

/** How many steps can be in progress at once. */
export const ACTIVE_LIMIT = 5;

export type NodeState = "done" | "active" | "available" | "locked";

/** How the website first opens a roadmap. Either can be looked at as the other. */
export type RoadmapLayout = "list" | "map";

export type NodeView = {
  clientId: string;
  categoryClientId: string;
  alsoCategoryClientIds: string[];
  title: string;
  /** Why the step matters, and what has to be true to call it done. */
  detail: string | null;
  doneWhen: string | null;
  sourceUrl: string | null;
  videoCount: number;
  estimated: boolean;
  prereqs: string[];
  /** Prerequisites still open, by title, for a locked step. */
  waitingOn: string[];
  position: number;
  state: NodeState;
  baseHours: number;
  hardship: number;
  /** Video hours x hardship: what it would take going at the video's speed. */
  normalHours: number;
  /** normalHours / speed factor: what it should take you. */
  youHours: number;
  /** Measured by the phone's timer; 0 when it was never run. */
  realHours: number;
  startedAt: string | null;
  doneAt: string | null;
  doneOn: string | null;
};

export type CategoryView = {
  clientId: string;
  title: string;
  sourceUrl: string | null;
  position: number;
  /** Null for a category that belongs to the whole roadmap. */
  levelId: string | null;
  /** The day pace counts from: its level's first, or the roadmap's. */
  startDate: string;
  /** In a level that has not begun, so it cannot be behind. */
  upcoming: boolean;
  deadline: string;
  originalDeadline: string;
  nodeCount: number;
  doneCount: number;
  normalHours: number;
  youHours: number;
  doneYouHours: number;
  /** Where you should be by today on a straight line from start to deadline. */
  expectedYouHours: number;
  /** Positive when behind. */
  behindHours: number;
  daysLeft: number;
  passed: boolean;
};

export type RoadmapView = {
  clientId: string;
  title: string;
  note: string | null;
  layout: RoadmapLayout;
  startDate: string;
  weeklyHours: number;
  speedFactor: number;
  /** Normal hours of done-and-timed steps over the time the timer measured. */
  measuredSpeed: number | null;
  normalHours: number;
  youHours: number;
  doneYouHours: number;
  activeCount: number;
  /** Empty for a roadmap without levels. */
  levels: LevelView[];
  categories: CategoryView[];
  nodes: NodeView[];
};

// ---- numbers -----------------------------------------------------------------

const num = (value: string | number | null | undefined): number => {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
};

const day = (value: string | null): string | null => isoDay(value);

function daysBetween(from: string, to: string): number {
  const a = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10));
  const b = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

/** Seconds a set of timer sessions covers; a running one counts up to now. */
export function sessionSeconds(sessions: RoadmapTimerSessionRow[], now: Date = new Date()): number {
  return sessions.reduce((sum, s) => {
    const start = new Date(s.started_at).getTime();
    const end = s.ended_at ? new Date(s.ended_at).getTime() : now.getTime();
    return sum + Math.max(0, end - start) / 1000;
  }, 0);
}

/** "2h10", "0h45". */
export function formatHours(hours: number): string {
  const minutes = Math.max(0, Math.round(hours * 60));
  return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}`;
}

/**
 * The chain shown next to every estimate: what it would normally take, what it
 * should take you, and what that is in days, weeks and months at the weekly
 * hours you planned.
 */
export function estimateChain(normalHours: number, speedFactor: number, weeklyHours: number) {
  const youHours = normalHours / speedFactor;
  const weeks = weeklyHours > 0 ? youHours / weeklyHours : 0;
  return {
    normalHours,
    youHours,
    savedHours: normalHours - youHours,
    days: weeks * 7,
    weeks,
    months: weeks / 4.345,
  };
}

/**
 * The estimate next to a step. At speed 1 the two numbers are the same one, so
 * it is said once.
 */
export function stepEstimate(node: Pick<NodeView, "normalHours" | "youHours">, speedFactor: number): string {
  if (speedFactor === 1) return formatHours(node.youHours);
  return `normally ${formatHours(node.normalHours)} → you ${formatHours(node.youHours)}`;
}

/** The steps shown under a category, counting the ones it shares with another. */
export function categoryMembers(view: RoadmapView, categoryClientId: string): NodeView[] {
  return view.nodes.filter(
    (n) => n.categoryClientId === categoryClientId || n.alsoCategoryClientIds.includes(categoryClientId),
  );
}

/**
 * The line a done click writes into that day's work note. Real time is only
 * mentioned when the timer ran, and the speed next to it is this step's own.
 */
export function doneLogLine(params: {
  categoryTitle: string;
  nodeTitle: string;
  realHours: number;
  youHours: number;
  normalHours: number;
}): string {
  const head = `✓ ${params.categoryTitle} → ${params.nodeTitle}`;
  if (params.realHours <= 0) return `${head} · est. ${formatHours(params.youHours)}`;
  const speed = params.normalHours / params.realHours;
  return (
    `${head} · ${formatHours(params.realHours)} (est. ${formatHours(params.youHours)})` +
    ` · ×${speed.toFixed(1)}`
  );
}

// ---- the view ------------------------------------------------------------------

export function buildRoadmapView(params: {
  roadmap: RoadmapRow;
  categories: RoadmapCategoryRow[];
  nodes: RoadmapNodeRow[];
  sessions: RoadmapTimerSessionRow[];
  today: string;
  now?: Date;
}): RoadmapView {
  const { roadmap, today } = params;
  const now = params.now ?? new Date();
  const speedFactor = num(roadmap.speed_factor) || 1;
  const weeklyHours = num(roadmap.weekly_hours);
  const startDate = day(roadmap.start_date) ?? today;

  const rows = params.nodes.filter(
    (n) => n.roadmap_client_id === roadmap.client_id && n.deleted_at === null,
  );
  const byId = new Map(rows.map((n) => [n.client_id, n]));
  const done = new Set(rows.filter((n) => n.done_at !== null).map((n) => n.client_id));

  const sessionsByNode = new Map<string, RoadmapTimerSessionRow[]>();
  for (const s of params.sessions) {
    if (s.deleted_at !== null) continue;
    const list = sessionsByNode.get(s.node_client_id) ?? [];
    list.push(s);
    sessionsByNode.set(s.node_client_id, list);
  }

  const nodes: NodeView[] = rows
    .map((n) => {
      const baseHours = num(n.base_hours);
      const hardship = num(n.hardship) || 1;
      const normalHours = baseHours * hardship;
      const waitingOn = n.prereq_client_ids
        .filter((p) => byId.has(p) && !done.has(p))
        .map((p) => byId.get(p)!.title);
      const state: NodeState = done.has(n.client_id)
        ? "done"
        : waitingOn.length > 0
          ? "locked"
          : n.started_at
            ? "active"
            : "available";
      return {
        clientId: n.client_id,
        categoryClientId: n.category_client_id,
        alsoCategoryClientIds: n.also_category_client_ids ?? [],
        title: n.title,
        detail: n.detail || null,
        doneWhen: n.done_when || null,
        sourceUrl: n.source_url,
        videoCount: n.video_count,
        estimated: n.estimated,
        prereqs: n.prereq_client_ids,
        waitingOn,
        position: n.position,
        state,
        baseHours,
        hardship,
        normalHours,
        youHours: normalHours / speedFactor,
        realHours: sessionSeconds(sessionsByNode.get(n.client_id) ?? [], now) / 3600,
        startedAt: n.started_at,
        doneAt: n.done_at,
        doneOn: day(n.done_on),
      };
    })
    .sort((a, b) => a.position - b.position);

  const levels = roadmap.levels ?? [];
  const categories: CategoryView[] = params.categories
    .filter((c) => c.roadmap_client_id === roadmap.client_id && c.deleted_at === null)
    .map((c) => {
      const members = nodes.filter(
        (n) => n.categoryClientId === c.client_id || n.alsoCategoryClientIds.includes(c.client_id),
      );
      const deadline = day(c.deadline)!;
      const youHours = members.reduce((s, n) => s + n.youHours, 0);
      const doneYouHours = members.filter((n) => n.state === "done").reduce((s, n) => s + n.youHours, 0);
      const level = levels.find((l) => l.id === c.level_id);
      const from = level ? day(level.startDate)! : startDate;
      const span = Math.max(1, daysBetween(from, deadline));
      const elapsed = Math.min(span, Math.max(0, daysBetween(from, today)));
      const expectedYouHours = youHours * (elapsed / span);
      return {
        clientId: c.client_id,
        title: c.title,
        sourceUrl: c.source_url,
        position: c.position,
        levelId: level?.id ?? null,
        startDate: from,
        upcoming: level !== undefined && today < from,
        deadline,
        originalDeadline: day(c.original_deadline)!,
        nodeCount: members.length,
        doneCount: members.filter((n) => n.state === "done").length,
        normalHours: members.reduce((s, n) => s + n.normalHours, 0),
        youHours,
        doneYouHours,
        expectedYouHours,
        behindHours: expectedYouHours - doneYouHours,
        daysLeft: daysBetween(today, deadline),
        passed: daysBetween(today, deadline) < 0 && doneYouHours < youHours - 1e-9,
      };
    })
    .sort((a, b) => a.position - b.position);

  const timedDone = nodes.filter((n) => n.state === "done" && n.realHours > 0);
  const realTotal = timedDone.reduce((s, n) => s + n.realHours, 0);

  return {
    clientId: roadmap.client_id,
    title: roadmap.title,
    note: roadmap.note,
    layout: roadmap.layout === "map" ? "map" : "list",
    startDate,
    weeklyHours,
    speedFactor,
    measuredSpeed: realTotal > 0 ? timedDone.reduce((s, n) => s + n.normalHours, 0) / realTotal : null,
    normalHours: nodes.reduce((s, n) => s + n.normalHours, 0),
    youHours: nodes.reduce((s, n) => s + n.youHours, 0),
    doneYouHours: nodes.filter((n) => n.state === "done").reduce((s, n) => s + n.youHours, 0),
    activeCount: nodes.filter((n) => n.state === "active").length,
    levels: buildLevels({ levels, categories, nodes, today }),
    categories,
    nodes,
  };
}

export function buildRoadmapViews(data: RoadmapData, today: string, now?: Date): RoadmapView[] {
  return data.roadmaps.map((roadmap) =>
    buildRoadmapView({
      roadmap,
      categories: data.categories,
      nodes: data.nodes,
      sessions: data.sessions,
      today,
      now,
    }),
  );
}

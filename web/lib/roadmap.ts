import type {
  RoadmapCategoryRow,
  RoadmapData,
  RoadmapNodeRow,
  RoadmapRow,
  RoadmapTimerSessionRow,
} from "@/lib/db";
import { buildLevels, levelsInTheWay, type LevelView } from "@/lib/roadmapLevels";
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
  /** Any further links, each with its own label. */
  links: { label: string; url: string }[];
  /** Optional: it is never counted as something left to do. */
  bonus: boolean;
  /** The day it is meant for, inside its category's deadline. */
  due: string | null;
  originalDue: string | null;
  videoCount: number;
  estimated: boolean;
  prereqs: string[];
  /** Prerequisites still open, by title, for a locked step. */
  waitingOn: string[];
  /** The level a locked step opens with, by title, while that is closed. */
  opensWith: string | null;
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
  /** In a level that has not begun or is still closed, so it cannot be behind. */
  upcoming: boolean;
  closed: boolean;
  /** Worked outside the planned hours a week. */
  extraTime: boolean;
  deadline: string;
  originalDeadline: string;
  /** Must steps, and every hour below is theirs. Bonus steps are beside them. */
  nodeCount: number;
  doneCount: number;
  bonusCount: number;
  bonusDoneCount: number;
  normalHours: number;
  youHours: number;
  doneYouHours: number;
  /** Where you should be by today on a straight line from start to deadline. */
  expectedYouHours: number;
  /** Positive when behind. */
  behindHours: number;
  /** Between 0 and 1; see progressOf. */
  progress: number;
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
  /** Must steps inside the planned week. The rest is beside them. */
  normalHours: number;
  youHours: number;
  doneYouHours: number;
  extraHours: number;
  nodeCount: number;
  doneCount: number;
  bonusCount: number;
  bonusDoneCount: number;
  progress: number;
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

/**
 * How far along some steps are, from 0 to 1. Hours measure it, unless one of
 * them takes none, such as sitting an exam: hours cannot see that step, so then
 * every step counts the same.
 */
export function progressOf(steps: Pick<NodeView, "state" | "youHours">[]): number {
  if (steps.length === 0) return 0;
  const weight = (s: { youHours: number }) => (steps.some((n) => n.youHours === 0) ? 1 : s.youHours);
  const total = steps.reduce((sum, s) => sum + weight(s), 0);
  return steps.filter((s) => s.state === "done").reduce((sum, s) => sum + weight(s), 0) / total;
}

/** Open steps with a due date, the nearest first, and bonus steps after the rest. */
export function dueNext(nodes: NodeView[]): NodeView[] {
  return nodes
    .filter((n) => n.due !== null && n.state !== "done")
    .sort((a, b) => Number(a.bonus) - Number(b.bonus) || a.due!.localeCompare(b.due!) || a.position - b.position);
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
  if (params.youHours === 0) {
    return params.realHours > 0 ? `${head} · ${formatHours(params.realHours)}` : head;
  }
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

  const levels = roadmap.levels ?? [];
  const levelIdOf = new Map(
    params.categories
      .filter((c) => c.roadmap_client_id === roadmap.client_id)
      .map((c) => [c.client_id, levels.some((l) => l.id === c.level_id) ? c.level_id! : null]),
  );
  /** The levels a step appears in, or none when a branch of it is always open. */
  const levelsOf = (n: RoadmapNodeRow): string[] => {
    const ids = [n.category_client_id, ...(n.also_category_client_ids ?? [])].map((id) => levelIdOf.get(id) ?? null);
    return ids.flatMap((id) => id ?? []);
  };
  const waiting = levelsInTheWay(
    levels,
    rows.map((n) => ({ levelIds: levelsOf(n), bonus: Boolean(n.bonus), done: done.has(n.client_id) })),
    today,
  );
  const isClosed = (levelId: string) => waiting.get(levelId)!.length > 0;

  const nodes: NodeView[] = rows
    .map((n) => {
      const baseHours = num(n.base_hours);
      const hardship = num(n.hardship) || 1;
      const normalHours = baseHours * hardship;
      const waitingOn = n.prereq_client_ids
        .filter((p) => byId.has(p) && !done.has(p))
        .map((p) => byId.get(p)!.title);
      // A step shared with an open level, or with a category outside them, is open.
      const categoryIds = [n.category_client_id, ...(n.also_category_client_ids ?? [])];
      const closedLevels = levels.filter((l) => levelsOf(n).includes(l.id));
      const closed =
        closedLevels.length > 0 &&
        categoryIds.every((id) => levelIdOf.get(id)) &&
        closedLevels.every((l) => isClosed(l.id));
      const state: NodeState = done.has(n.client_id)
        ? "done"
        : waitingOn.length > 0 || closed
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
        links: n.links ?? [],
        bonus: Boolean(n.bonus),
        due: day(n.due_date ?? null),
        originalDue: day(n.original_due_date ?? null),
        videoCount: n.video_count,
        estimated: n.estimated,
        prereqs: n.prereq_client_ids,
        waitingOn,
        opensWith: closed ? closedLevels[0].title : null,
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

  const categories: CategoryView[] = params.categories
    .filter((c) => c.roadmap_client_id === roadmap.client_id && c.deleted_at === null)
    .map((c) => {
      const members = nodes.filter(
        (n) => n.categoryClientId === c.client_id || n.alsoCategoryClientIds.includes(c.client_id),
      );
      const musts = members.filter((n) => !n.bonus);
      const bonus = members.filter((n) => n.bonus);
      const doneCount = musts.filter((n) => n.state === "done").length;
      const deadline = day(c.deadline)!;
      const youHours = musts.reduce((s, n) => s + n.youHours, 0);
      const doneYouHours = musts.filter((n) => n.state === "done").reduce((s, n) => s + n.youHours, 0);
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
        closed: level !== undefined && isClosed(level.id),
        extraTime: Boolean(c.extra_time),
        deadline,
        originalDeadline: day(c.original_deadline)!,
        nodeCount: musts.length,
        doneCount,
        bonusCount: bonus.length,
        bonusDoneCount: bonus.filter((n) => n.state === "done").length,
        normalHours: musts.reduce((s, n) => s + n.normalHours, 0),
        youHours,
        doneYouHours,
        expectedYouHours,
        behindHours: expectedYouHours - doneYouHours,
        progress: progressOf(musts),
        daysLeft: daysBetween(today, deadline),
        passed: daysBetween(today, deadline) < 0 && doneCount < musts.length,
      };
    })
    .sort((a, b) => a.position - b.position);

  const timedDone = nodes.filter((n) => n.state === "done" && n.realHours > 0);
  const realTotal = timedDone.reduce((s, n) => s + n.realHours, 0);

  const extra = new Set(categories.filter((c) => c.extraTime).map((c) => c.clientId));
  const musts = nodes.filter((n) => !n.bonus);
  const planned = musts.filter((n) => !extra.has(n.categoryClientId));

  return {
    clientId: roadmap.client_id,
    title: roadmap.title,
    note: roadmap.note,
    layout: roadmap.layout === "map" ? "map" : "list",
    startDate,
    weeklyHours,
    speedFactor,
    measuredSpeed: realTotal > 0 ? timedDone.reduce((s, n) => s + n.normalHours, 0) / realTotal : null,
    normalHours: planned.reduce((s, n) => s + n.normalHours, 0),
    youHours: planned.reduce((s, n) => s + n.youHours, 0),
    doneYouHours: planned.filter((n) => n.state === "done").reduce((s, n) => s + n.youHours, 0),
    extraHours: musts.filter((n) => extra.has(n.categoryClientId)).reduce((s, n) => s + n.youHours, 0),
    nodeCount: musts.length,
    doneCount: musts.filter((n) => n.state === "done").length,
    bonusCount: nodes.length - musts.length,
    bonusDoneCount: nodes.filter((n) => n.bonus && n.state === "done").length,
    progress: progressOf(musts),
    activeCount: nodes.filter((n) => n.state === "active").length,
    levels: buildLevels({ levels, categories, nodes, waiting, today }),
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

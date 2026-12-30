import type { CategoryView, NodeView } from "@/lib/roadmap";
import { addDays, isoDay } from "@/lib/work";

// A roadmap can be walked in levels: stretches of time one after another, each
// with its own hours a week and its own categories. A roadmap without any is
// simply a roadmap, and nothing here applies to it.
//
// A level is finished twice over, in content and in time. Doing every must step
// early does not end it, and its last day passing does not either; bonus steps
// never hold it up. The next level stays closed until this one is complete.
// All of it is worked out from the steps and the reader's own date and never
// stored, so undoing a step takes a finished level back by itself.

/** A level as kept on the roadmap's row. A direction has no end and no steps. */
export type RoadmapLevel = {
  id: string;
  title: string;
  theme?: string | null;
  direction?: string | null;
  /** A sentence to carry through the level, and the paragraph behind it. */
  motto?: string | null;
  mottoText?: string | null;
  weeklyHours?: number | null;
  startDate: string;
  endDate?: string | null;
  /** The dates it was first given, so a shift stays visible. */
  originalStartDate?: string | null;
  originalEndDate?: string | null;
};

export type LevelState =
  /** Waiting on a level before it. */
  | "closed"
  /** Open, with a first day still to come: the level before ended early enough. */
  | "upcoming"
  | "current"
  /** Every must step done, and its last day not over yet. */
  | "content-done"
  /** Every must step done, and its last day over. */
  | "complete"
  /** Its last day is over and must steps are left, which can still be done. */
  | "open"
  /** Its last day is over and it never had steps. Nothing to finish. */
  | "over"
  /** Where things are heading, with no end date and nothing to complete. */
  | "direction";

export type LevelView = {
  id: string;
  title: string;
  theme: string | null;
  direction: string | null;
  motto: string | null;
  mottoText: string | null;
  weeklyHours: number | null;
  startDate: string;
  endDate: string | null;
  originalStartDate: string;
  originalEndDate: string | null;
  state: LevelState;
  /** The levels before it that are not complete, by id. */
  waitingOn: string[];
  /** Must steps. What is optional is counted beside them. */
  nodeCount: number;
  doneCount: number;
  bonusCount: number;
  bonusDoneCount: number;
  /** Must steps left, by id. */
  left: string[];
  /** Hours of must steps inside the level's week, and of those outside it. */
  youHours: number;
  doneYouHours: number;
  extraHours: number;
};

/** The last day itself still belongs to the level; the day after does not. */
export function levelState(params: {
  startDate: string;
  endDate: string | null;
  /** Must steps, and those done. */
  nodeCount: number;
  doneCount: number;
  bonusCount?: number;
  /** A level before it is not complete. */
  closed?: boolean;
  today: string;
}): LevelState {
  const { startDate, endDate, nodeCount, doneCount, bonusCount = 0, closed = false, today } = params;
  if (endDate === null) return "direction";
  const over = today > endDate;
  if (doneCount === nodeCount) {
    if (over) return nodeCount + bonusCount > 0 ? "complete" : "over";
    if (nodeCount > 0) return "content-done";
  }
  if (closed) return "closed";
  if (over) return "open";
  return today < startDate ? "upcoming" : "current";
}

/** Nothing about this level keeps the next one closed. */
const isPast = (state: LevelState) => state === "complete" || state === "over";

/**
 * For each level, the ones before it that are not complete: while there are
 * any, it is closed. Asked before the steps are worked out, since whether a
 * step can be started follows from it.
 */
export function levelsInTheWay(
  levels: RoadmapLevel[],
  steps: { levelIds: string[]; bonus: boolean; done: boolean }[],
  today: string,
): Map<string, string[]> {
  const waiting = new Map<string, string[]>();
  const unfinished: string[] = [];
  for (const level of levels) {
    waiting.set(level.id, [...unfinished]);
    const musts = steps.filter((s) => !s.bonus && s.levelIds.includes(level.id));
    const state = levelState({
      startDate: isoDay(level.startDate)!,
      endDate: isoDay(level.endDate),
      nodeCount: musts.length,
      doneCount: musts.filter((s) => s.done).length,
      today,
    });
    if (!isPast(state)) unfinished.push(level.id);
  }
  return waiting;
}

export function buildLevels(params: {
  levels: RoadmapLevel[];
  categories: CategoryView[];
  nodes: NodeView[];
  waiting: Map<string, string[]>;
  today: string;
}): LevelView[] {
  const extra = new Set(params.categories.filter((c) => c.extraTime).map((c) => c.clientId));
  return params.levels.map((level) => {
    const own = new Set(params.categories.filter((c) => c.levelId === level.id).map((c) => c.clientId));
    // Once each, however many of the level's branches a step appears in.
    const members = params.nodes.filter(
      (n) => own.has(n.categoryClientId) || n.alsoCategoryClientIds.some((id) => own.has(id)),
    );
    const musts = members.filter((n) => !n.bonus);
    const bonus = members.filter((n) => n.bonus);
    const planned = musts.filter((n) => !extra.has(n.categoryClientId));
    const isDone = (n: NodeView) => n.state === "done";
    const hours = (list: NodeView[]) => list.reduce((s, n) => s + n.youHours, 0);
    const waitingOn = params.waiting.get(level.id) ?? [];
    const startDate = isoDay(level.startDate)!;
    const endDate = isoDay(level.endDate);
    return {
      id: level.id,
      title: level.title,
      theme: level.theme ?? null,
      direction: level.direction ?? null,
      motto: level.motto ?? null,
      mottoText: level.mottoText ?? null,
      weeklyHours: level.weeklyHours ?? null,
      startDate,
      endDate,
      originalStartDate: isoDay(level.originalStartDate) ?? startDate,
      originalEndDate: isoDay(level.originalEndDate) ?? endDate,
      state: levelState({
        startDate,
        endDate,
        nodeCount: musts.length,
        doneCount: musts.filter(isDone).length,
        bonusCount: bonus.length,
        closed: waitingOn.length > 0,
        today: params.today,
      }),
      waitingOn,
      nodeCount: musts.length,
      doneCount: musts.filter(isDone).length,
      bonusCount: bonus.length,
      bonusDoneCount: bonus.filter(isDone).length,
      left: musts.filter((n) => !isDone(n)).map((n) => n.clientId),
      youHours: hours(planned),
      doneYouHours: hours(planned.filter(isDone)),
      extraHours: hours(musts) - hours(planned),
    };
  });
}

/** The one being walked: the first that is not complete, else the last. */
export function currentLevel(levels: LevelView[]): LevelView | null {
  return levels.find((l) => !isPast(l.state)) ?? levels[levels.length - 1] ?? null;
}

/**
 * Levels after a shift. An end that is not over moves, and so does a start that
 * has not come; what already happened stays where it was. Whenever an end moves
 * the next start is still ahead and moves with it, so going later never brings
 * two levels together. Going earlier can, and then nothing moves at all.
 */
export function shiftLevels(
  levels: RoadmapLevel[],
  days: number,
  today: string,
): { ok: true; levels: RoadmapLevel[] } | { ok: false; error: string } {
  const moved = levels.map((l) => ({
    ...l,
    startDate: l.startDate > today ? addDays(l.startDate, days) : l.startDate,
    endDate: l.endDate && l.endDate >= today ? addDays(l.endDate, days) : (l.endDate ?? null),
  }));
  for (const [i, level] of moved.entries()) {
    const before = moved[i - 1];
    if (level.endDate && level.endDate < level.startDate) {
      return { ok: false, error: `That would end ${level.title} before it starts.` };
    }
    if (before?.endDate && level.startDate <= before.endDate) {
      return { ok: false, error: `That would start ${level.title} before ${before.title} ends.` };
    }
  }
  return { ok: true, levels: moved };
}

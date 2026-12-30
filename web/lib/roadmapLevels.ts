import type { CategoryView, NodeView } from "@/lib/roadmap";
import { addDays, isoDay } from "@/lib/work";

// A roadmap can be walked in levels: stretches of time one after another, each
// with its own hours a week and its own categories. A roadmap without any is
// simply a roadmap, and nothing here applies to it.
//
// A level is finished twice over, in content and in time. Doing every step
// early does not end it, and its last day passing does not either. Which of
// these is true is worked out from the steps and the reader's own date and is
// never stored, so undoing a step takes a finished level back by itself.

/** A level as kept on the roadmap's row. A direction has no end and no steps. */
export type RoadmapLevel = {
  id: string;
  title: string;
  theme?: string | null;
  direction?: string | null;
  weeklyHours?: number | null;
  startDate: string;
  endDate?: string | null;
  /** The dates it was first given, so a shift stays visible. */
  originalStartDate?: string | null;
  originalEndDate?: string | null;
};

export type LevelState =
  /** Not begun. Its steps can still be started early. */
  | "upcoming"
  | "current"
  /** Every step done, and its last day not over yet. */
  | "content-done"
  /** Every step done, and its last day over. */
  | "complete"
  /** Its last day is over and there are steps left, which can still be done. */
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
  weeklyHours: number | null;
  startDate: string;
  endDate: string | null;
  originalStartDate: string;
  originalEndDate: string | null;
  state: LevelState;
  nodeCount: number;
  doneCount: number;
  youHours: number;
  doneYouHours: number;
};

/** The last day itself still belongs to the level; the day after does not. */
export function levelState(params: {
  startDate: string;
  endDate: string | null;
  nodeCount: number;
  doneCount: number;
  today: string;
}): LevelState {
  const { startDate, endDate, nodeCount, doneCount, today } = params;
  if (endDate === null) return "direction";
  const over = today > endDate;
  if (nodeCount > 0 && doneCount === nodeCount) return over ? "complete" : "content-done";
  if (over) return nodeCount > 0 ? "open" : "over";
  return today < startDate ? "upcoming" : "current";
}

export function buildLevels(params: {
  levels: RoadmapLevel[];
  categories: CategoryView[];
  nodes: NodeView[];
  today: string;
}): LevelView[] {
  return params.levels.map((level) => {
    const own = new Set(params.categories.filter((c) => c.levelId === level.id).map((c) => c.clientId));
    // Once each, however many of the level's branches a step appears in.
    const members = params.nodes.filter(
      (n) => own.has(n.categoryClientId) || n.alsoCategoryClientIds.some((id) => own.has(id)),
    );
    const done = members.filter((n) => n.state === "done");
    const startDate = isoDay(level.startDate)!;
    const endDate = isoDay(level.endDate);
    return {
      id: level.id,
      title: level.title,
      theme: level.theme ?? null,
      direction: level.direction ?? null,
      weeklyHours: level.weeklyHours ?? null,
      startDate,
      endDate,
      originalStartDate: isoDay(level.originalStartDate) ?? startDate,
      originalEndDate: isoDay(level.originalEndDate) ?? endDate,
      state: levelState({
        startDate,
        endDate,
        nodeCount: members.length,
        doneCount: done.length,
        today: params.today,
      }),
      nodeCount: members.length,
      doneCount: done.length,
      youHours: members.reduce((s, n) => s + n.youHours, 0),
      doneYouHours: done.reduce((s, n) => s + n.youHours, 0),
    };
  });
}

/** The level today falls in, else the next to begin, else the last there was. */
export function currentLevel(levels: LevelView[], today: string): LevelView | null {
  return levels.find((l) => l.endDate === null || l.endDate >= today) ?? levels[levels.length - 1] ?? null;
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

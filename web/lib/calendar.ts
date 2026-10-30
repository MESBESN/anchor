import type { ProjectRow, WorkGoalRow } from "@/lib/db";
import type { RoadmapView } from "@/lib/roadmap";
import { addDays, buildProjectViews, flattenTree, isCarried, isValidLocalDate, pruneToWeek, weekDays, weekStart } from "@/lib/work";

// The week an hour at a time. The day starts at 09:00 and the last hour runs
// to midnight, which is when the working day actually ends, and under the
// hours sits one line for the day as a whole: the thing that happened today
// but at no particular time.
//
// Weeks run Friday to Thursday, the same weeks Work and Money use, so "this
// week" means one thing everywhere. Pure, so the route, the browser and the
// check script all run the same rules, and the phone's CalendarMath.kt mirrors
// them (check-calendar.mjs and CalendarMathTest.kt assert the same answers).

export const FIRST_HOUR = 9;
export const LAST_HOUR = 23;
export const HOURS: number[] = Array.from({ length: LAST_HOUR - FIRST_HOUR + 1 }, (_, i) => FIRST_HOUR + i);

/** Long enough for a paragraph, short enough that a pasted book is refused. */
export const MAX_TEXT = 2000;

export { weekStart, weekDays };

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * The slot's name, used as its client_id: 2026-10-30@09, or 2026-10-30@day for
 * the line under the hours. Named rather than random so the phone and the
 * website writing the same hour meet on one row.
 */
export function slotClientId(localDate: string, hour: number | null): string {
  return `${localDate}@${hour === null ? "day" : pad(hour)}`;
}

/** "09:00 – 10:00". The last one ends at midnight, written 24:00 so it reads as the end of today. */
export function hourRange(hour: number): string {
  return `${pad(hour)}:00 – ${pad(hour + 1)}:00`;
}

export function isSlotHour(hour: unknown): hour is number {
  return Number.isInteger(hour) && (hour as number) >= FIRST_HOUR && (hour as number) <= LAST_HOUR;
}

/**
 * Which hour a habit's time falls in, or null when it is outside the day
 * (a 07:30 habit happens before the calendar starts). Those are listed with
 * the day instead of being dropped.
 */
export function habitHour(atTime: string): number | null {
  const hour = Number(atTime.slice(0, 2));
  return /^\d{2}:\d{2}/.test(atTime) && isSlotHour(hour) ? hour : null;
}

// ---- input -----------------------------------------------------------------

export type SlotInput = {
  clientId: string;
  localDate: string;
  hour: number | null;
  plan: string;
  actual: string;
  done: boolean;
  updatedAt: string;
};

/**
 * One reader for a slot, from the phone's push or the website's own save.
 * Anything that does not parse is dropped. The client_id has to be the slot's
 * own name: a random one would let two rows claim the same hour.
 */
export function readSlot(raw: Record<string, unknown>, now?: string): SlotInput | null {
  const { localDate, plan, actual } = raw;
  const hour = raw.hour ?? null;
  const updatedAt = now ?? (typeof raw.updatedAt === "string" && !Number.isNaN(Date.parse(raw.updatedAt)) ? new Date(raw.updatedAt).toISOString() : null);
  if (!isValidLocalDate(localDate) || !updatedAt) return null;
  if (hour !== null && !isSlotHour(hour)) return null;
  if (typeof plan !== "string" || typeof actual !== "string") return null;
  if (plan.length > MAX_TEXT || actual.length > MAX_TEXT) return null;
  const clientId = slotClientId(localDate, hour as number | null);
  if (raw.clientId !== undefined && raw.clientId !== clientId) return null;
  if (raw.done !== undefined && typeof raw.done !== "boolean") return null;
  // An hour with no plan has nothing to have done.
  const done = raw.done === true && plan.trim() !== "";
  return { clientId, localDate, hour: hour as number | null, plan: plan.trim(), actual: actual.trim(), done, updatedAt };
}

// ---- what else the week holds ---------------------------------------------

export type WeekGoal = { title: string; done: boolean; carried: boolean };
export type WeekProject = { name: string; goals: WeekGoal[] };

/**
 * The week's Work goals, project by project: the leaves placed in this week or
 * carried into it, which are the things that can actually be done. Projects
 * with nothing this week are left out, and so are finished ones.
 */
export function weekGoals(projects: ProjectRow[], goals: WorkGoalRow[], friday: string): WeekProject[] {
  const live = projects.filter((p) => p.deleted_at === null && p.finished_at === null);
  return buildProjectViews({ projects: live, goals })
    .map((project) => ({
      name: project.name,
      goals: flattenTree(pruneToWeek(project.goals, friday))
        .filter((node) => node.children.length === 0)
        .map((node) => ({ title: node.title, done: node.done, carried: isCarried(node, friday) })),
    }))
    .filter((project) => project.goals.length > 0);
}

export type WeekStep = { roadmap: string; title: string };
export type WeekDeadline = { roadmap: string; title: string; date: string; left: number };

/**
 * From the roadmaps: the steps in progress, and the categories whose deadline
 * falls inside the week with steps still open.
 */
export function weekRoadmap(roadmaps: RoadmapView[], friday: string): { active: WeekStep[]; deadlines: WeekDeadline[] } {
  const last = addDays(friday, 6);
  return {
    active: roadmaps.flatMap((r) => r.nodes.filter((n) => n.state === "active").map((n) => ({ roadmap: r.title, title: n.title }))),
    deadlines: roadmaps
      .flatMap((r) =>
        r.categories
          .filter((c) => c.deadline >= friday && c.deadline <= last && c.doneCount < c.nodeCount)
          .map((c) => ({ roadmap: r.title, title: c.title, date: c.deadline, left: c.nodeCount - c.doneCount })),
      )
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}

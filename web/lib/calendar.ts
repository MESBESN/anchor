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

// ---- the morning summary ---------------------------------------------------
// One notification a morning: what today's plan holds, hour by hour. No hourly
// reminders; a day with nothing planned sends nothing. The phone's
// CalendarMath.morningSummary mirrors this (check-calendar.mjs and
// CalendarMathTest.kt assert the same text).

/** 07:30, as minutes after midnight. */
export const DEFAULT_MORNING_MINUTE = 7 * 60 + 30;

/** A plan's first line, short enough for one notification line. */
function shortPlan(plan: string): string {
  const line = plan.trim().split("\n")[0].trim();
  return line.length > 40 ? `${line.slice(0, 39).trimEnd()}…` : line;
}

/**
 * "3 things today" and "09:00 Lecture · 14:00 Lesson · 19:00 Gym". The line
 * for the whole day comes last, without a time. Null when nothing is planned.
 */
export function morningSummary(slots: { hour: number | null; plan: string }[]): { title: string; body: string; count: number } | null {
  const planned = slots.filter((s) => s.plan.trim() !== "");
  const hours = planned.filter((s) => s.hour !== null).sort((a, b) => (a.hour as number) - (b.hour as number));
  const day = planned.filter((s) => s.hour === null);
  const items = [...hours.map((s) => `${pad(s.hour as number)}:00 ${shortPlan(s.plan)}`), ...day.map((s) => shortPlan(s.plan))];
  if (items.length === 0) return null;
  const count = items.length;
  return { title: count === 1 ? "1 thing today" : `${count} things today`, body: items.join(" · "), count };
}

export function formatMinute(minute: number): string {
  return `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;
}

export function isMorningMinute(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) < 24 * 60;
}

/** A browser's IANA zone, if this runtime knows it. */
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** The date (YYYY-MM-DD) and minute of the day at [at] in [timeZone]. */
export function localNow(at: Date, timeZone: string): { date: string; minute: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minute: Number(parts.hour) * 60 + Number(parts.minute) };
}

/**
 * Whether the summary goes out on this run. The cron may run once a day
 * (Vercel Hobby) or more often; either way it sends at most once per local
 * day, from an hour before the chosen time until five hours after it. Early
 * rather than never: a once-a-day cron rarely lands on the minute.
 */
export function morningDue(s: { enabled: boolean; minute: number; lastSentOn: string | null }, local: { date: string; minute: number }): boolean {
  if (!s.enabled || s.lastSentOn === local.date) return false;
  return local.minute >= s.minute - 60 && local.minute < s.minute + 300;
}

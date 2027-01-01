// The rules of routines, shared word for word with the phone's RoutineMath.kt
// and pinned by the same numbers in RoutineMathTest.kt and
// scripts/check-routines.mjs.
//
// A routine is done on a day when every line in it is: a step when it was
// ticked, a habit when the habit itself was done, a nested routine when it is
// done in turn. An empty routine is never done, so it cannot hand out free
// streak days. Nesting never loops: wouldCycle refuses the line that would
// close a loop, and the walk here skips one that slipped in anyway.
//
// No imports on purpose: the check script runs this file under plain node.

export type RoutineItemKind = "step" | "habit" | "routine";
export type RoutineTime = "morning" | "night" | "any";

export const ROUTINE_TIMES: RoutineTime[] = ["morning", "any", "night"];

export function isRoutineTime(value: unknown): value is RoutineTime {
  return value === "morning" || value === "night" || value === "any";
}

export function isRoutineItemKind(value: unknown): value is RoutineItemKind {
  return value === "step" || value === "habit" || value === "routine";
}

export type RoutineLine = { id: string; kind: RoutineItemKind; habitId?: string | null; childId?: string | null };
export type RoutineShape = { id: string; archived: boolean; lines: RoutineLine[] };

export type RoutineWorld = {
  routines: Record<string, RoutineShape>;
  /** Per step line id, the days it was ticked. */
  stepDays: Record<string, string[]>;
  /** Per habit, the days it counts as done (a goal habit only when it reached its daily amount). */
  habitDays: Record<string, string[]>;
  /** Habits that still exist and are not stopped; lines pointing elsewhere are left out. */
  activeHabits: string[];
};

export type RoutineLeaf = { key: string; kind: RoutineItemKind; id: string };

/** The things to tick, nested routines flattened, each habit or step once. */
export function leaves(world: RoutineWorld, routineId: string): RoutineLeaf[] {
  const out = new Map<string, RoutineLeaf>();
  const active = new Set(world.activeHabits);
  const walk = (id: string, path: Set<string>) => {
    const routine = world.routines[id];
    if (!routine) return;
    for (const line of routine.lines) {
      if (line.kind === "step") {
        const key = `s:${line.id}`;
        if (!out.has(key)) out.set(key, { key, kind: "step", id: line.id });
      } else if (line.kind === "habit") {
        const habit = line.habitId;
        if (!habit || !active.has(habit)) continue;
        const key = `h:${habit}`;
        if (!out.has(key)) out.set(key, { key, kind: "habit", id: habit });
      } else {
        const child = line.childId;
        if (!child) continue;
        const shape = world.routines[child];
        if (!shape || shape.archived || path.has(child)) continue;
        walk(child, new Set([...path, child]));
      }
    }
  };
  walk(routineId, new Set([routineId]));
  return [...out.values()];
}

export function leafDone(world: RoutineWorld, leaf: RoutineLeaf, date: string): boolean {
  if (leaf.kind === "step") return (world.stepDays[leaf.id] ?? []).includes(date);
  if (leaf.kind === "habit") return (world.habitDays[leaf.id] ?? []).includes(date);
  return false;
}

/** Every line done, nested routines all the way down. Empty is never done. */
export function isDone(world: RoutineWorld, routineId: string, date: string): boolean {
  const all = leaves(world, routineId);
  return all.length > 0 && all.every((leaf) => leafDone(world, leaf, date));
}

/** How many things are still to tick today: what the row and the reminder say. */
export function stepsLeft(world: RoutineWorld, routineId: string, date: string): number {
  return leaves(world, routineId).filter((leaf) => !leafDone(world, leaf, date)).length;
}

/**
 * True when putting childId inside parentId would make a loop: the child is
 * the parent, or the parent is already somewhere inside the child.
 */
export function wouldCycle(children: Record<string, string[]>, parentId: string, childId: string): boolean {
  if (parentId === childId) return true;
  const seen = new Set<string>();
  const stack = [childId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (id === parentId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(children[id] ?? []));
  }
  return false;
}

function dayBefore(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Consecutive days ending today, or ending yesterday when today is not done
 * yet: a streak is not broken merely because the day is young.
 */
export function streak(dates: Iterable<string>, today: string): number {
  const set = new Set(dates);
  let cursor = set.has(today) ? today : dayBefore(today);
  let count = 0;
  while (set.has(cursor)) {
    count++;
    cursor = dayBefore(cursor);
  }
  return count;
}

/** The days written down are what was true each day; today is what is true now. */
export function routineStreak(recorded: Iterable<string>, doneToday: boolean, today: string): number {
  const set = new Set(recorded);
  if (doneToday) set.add(today);
  else set.delete(today);
  return streak(set, today);
}

/** Days worth a bigger moment: a week, a month, a hundred, then every hundred. */
export function isMilestone(n: number): boolean {
  return n === 7 || n === 30 || (n >= 100 && n % 100 === 0);
}

/** 0 an ember, 1 a first flame, 2 from a week, 3 from a month, 4 from a hundred days. */
export function flameTier(n: number): number {
  if (n <= 0) return 0;
  if (n < 7) return 1;
  if (n < 30) return 2;
  if (n < 100) return 3;
  return 4;
}

export function leftLabel(left: number, total: number): string {
  if (total === 0) return "Empty";
  if (left === 0) return "Done";
  return left === 1 ? "1 step left" : `${left} steps left`;
}

/** The reminder's line: what is left, by name, at most three. */
export function reminderText(leftTitles: string[]): string {
  if (leftTitles.length === 0) return "All done.";
  const shown = leftTitles.slice(0, 3).join(", ");
  const more = leftTitles.length - 3;
  const count = leftTitles.length === 1 ? "1 step left" : `${leftTitles.length} steps left`;
  return more > 0 ? `${count} · ${shown} +${more}` : `${count} · ${shown}`;
}

export function timeLabel(time: RoutineTime): string {
  return time === "morning" ? "Morning" : time === "night" ? "Night" : "Any time";
}

/** The wall clock in a time zone: "yyyy-mm-dd" and "HH:MM". Falls back to UTC for an unknown zone. */
export function localClock(now: Date, timeZone: string | null): { date: string; time: string } {
  const read = (zone: string) => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
    return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
  };
  try {
    return read(timeZone ?? "UTC");
  } catch {
    return read("UTC");
  }
}

function minutesOf(hm: string): number {
  const [h, m] = hm.split(":").map(Number);
  return h * 60 + m;
}

/**
 * True when a reminder at [remindAt] is due at local [time]: the time has
 * come, and not more than [windowMinutes] ago (a late scheduler still
 * catches it; a routine made at 23:00 for 07:00 does not ring at once).
 */
export function isDue(remindAt: string, time: string, windowMinutes = 90): boolean {
  const gap = minutesOf(time) - minutesOf(remindAt);
  return gap >= 0 && gap <= windowMinutes;
}

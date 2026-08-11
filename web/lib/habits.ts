import type { HabitCompletionRow, HabitRow, HabitVersionRow } from "@/lib/db";

// A habit's text is never overwritten. Every edit appends a version, and the
// author says what kind of edit it was — a typo fix, a refinement, or a
// changed commitment. The app cannot tell those apart from the diff, and a
// version number nobody trusts is worse than no version number, so the choice
// stays with the person making it.

export type Bump = "major" | "minor" | "patch";

export const INITIAL_VERSION = { major: 0, minor: 0, patch: 0 };

export function isBump(value: unknown): value is Bump {
  return value === "major" || value === "minor" || value === "patch";
}

export function nextVersion(
  current: { major: number; minor: number; patch: number },
  bump: Bump,
): { major: number; minor: number; patch: number } {
  if (bump === "major") return { major: current.major + 1, minor: 0, patch: 0 };
  if (bump === "minor") return { major: current.major, minor: current.minor + 1, patch: 0 };
  return { major: current.major, minor: current.minor, patch: current.patch + 1 };
}

export function formatVersion(v: { major: number; minor: number; patch: number }): string {
  return `${v.major}.${v.minor}.${v.patch}`;
}

/** Newest first: the highest version number, which is also the current text. */
export function sortVersionsDescending(versions: HabitVersionRow[]): HabitVersionRow[] {
  return [...versions].sort(
    (a, b) => b.major - a.major || b.minor - a.minor || b.patch - a.patch,
  );
}

export function currentVersion(versions: HabitVersionRow[]): HabitVersionRow | null {
  return sortVersionsDescending(versions)[0] ?? null;
}

export type HabitView = {
  clientId: string;
  entryClientId: string | null;
  archived: boolean;
  position: number | null;
  createdAt: string;
  version: string;
  title: string;
  note: string | null;
  atTime: string | null;
  versionClientId: string | null;
  done: boolean;
  history: {
    version: string;
    title: string;
    note: string | null;
    atTime: string | null;
    createdAt: string;
    clientId: string;
  }[];
};

/** Assembles the shape the UI actually wants out of the three raw tables. */
export function buildHabitViews(params: {
  habits: HabitRow[];
  versions: HabitVersionRow[];
  completions: HabitCompletionRow[];
}): HabitView[] {
  const versionsByHabit = new Map<string, HabitVersionRow[]>();
  for (const v of params.versions) {
    const list = versionsByHabit.get(v.habit_client_id) ?? [];
    list.push(v);
    versionsByHabit.set(v.habit_client_id, list);
  }

  const doneHabitIds = new Set(
    params.completions.filter((c) => c.deleted_at === null).map((c) => c.habit_client_id),
  );

  return params.habits.map((habit) => {
    const versions = sortVersionsDescending(versionsByHabit.get(habit.client_id) ?? []);
    const current = versions[0] ?? null;
    return {
      clientId: habit.client_id,
      entryClientId: habit.entry_client_id,
      archived: habit.archived_at !== null,
      position: habit.position,
      createdAt: toIsoString(habit.created_at),
      version: current ? formatVersion(current) : formatVersion(INITIAL_VERSION),
      title: current?.title ?? "",
      note: current?.note ?? null,
      atTime: current?.at_time ?? null,
      versionClientId: current?.client_id ?? null,
      done: doneHabitIds.has(habit.client_id),
      history: versions.map((v) => ({
        version: formatVersion(v),
        title: v.title,
        note: v.note,
        atTime: v.at_time,
        createdAt: toIsoString(v.created_at),
        clientId: v.client_id,
      })),
    };
  });
}

/**
 * The Neon driver hands back TIMESTAMPTZ and DATE columns as JavaScript Date
 * objects, not strings — even though they serialise to ISO strings the moment
 * they cross a JSON boundary, which makes the difference easy to miss. Every
 * date that arrives from the database goes through these, so nothing else has
 * to remember which it is holding.
 */
export function toIsoString(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return typeof value === "string" ? value : "";
}

/**
 * The calendar day of a DATE column, as yyyy-mm-dd.
 *
 * Read from the local parts rather than via toISOString: the driver turns a
 * bare DATE into a Date at *local* midnight, so converting it to UTC shifts
 * the day backwards anywhere east of Greenwich — a habit done on the 10th
 * would quietly be recorded against the 9th, breaking both the checkmark and
 * the streak. The column has no timezone in it; neither should reading it.
 */
export function toIsoDay(value: unknown): string {
  if (value instanceof Date) {
    const year = value.getFullYear();
    const month = `${value.getMonth() + 1}`.padStart(2, "0");
    const day = `${value.getDate()}`.padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
  return typeof value === "string" ? value.slice(0, 10) : "";
}

/** Today, as the device reckons it — never derived from a UTC instant. */
export function localDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isValidLocalDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/** "HH:MM" on a 24-hour clock, or nothing. Deliberately not an instant. */
export function isValidTime(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/**
 * An order you set by hand beats anything worked out for you — you dragged it
 * there on purpose. Failing that, timed habits come first in clock order, since
 * a list that put "before bed" above "on waking" is one you would re-sort in
 * your head every morning. Untimed habits fall back to when they were written.
 */
export function byTimeThenCreated(a: HabitView, b: HabitView): number {
  if (a.position !== null && b.position !== null) return a.position - b.position;
  if (a.position !== null) return -1;
  if (b.position !== null) return 1;
  if (a.atTime && b.atTime) return a.atTime.localeCompare(b.atTime);
  if (a.atTime) return -1;
  if (b.atTime) return 1;
  return toIsoString(a.createdAt).localeCompare(toIsoString(b.createdAt));
}

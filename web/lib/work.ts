import type { ProjectRow, WorkGoalRow, WorkNoteRow } from "@/lib/db";

// The Work section holds three time scales: a project, which lasts until you
// finish it; a week, which is a lens over the project's goals rather than a
// container for them; and a day, which is where the writing actually happens.
//
// Everything here is pure so both the route handlers and the browser can run
// it — the editor colours a line the instant you type it, and the server
// reaches the same conclusion when the note is saved.

export const NOTE_HISTORY_DAYS = 14;

/** The two characters that mean something. Everything else is plain text. */
export const GOAL_SIGIL = "#";
export const TOMORROW_SIGIL = "->";

// ---- dates ---------------------------------------------------------------

/**
 * A DATE column as yyyy-MM-dd, whichever shape it arrives in.
 *
 * In the browser it is a string off the JSON. On the server the driver hands
 * back a Date set to local midnight, and String() of that is "Mon Aug 10 2026",
 * not a date -- which is how a server-side comparison against a day silently
 * never matched. Local components are the right ones to read, because local
 * midnight is what the driver built.
 */
export function isoDay(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, "0");
    const d = String(value.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return String(value).slice(0, 10);
}

export function isValidLocalDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/** ISO date in the *browser's* zone. The day is a property of where you stand. */
export function localDateString(date: Date = new Date()): string {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

export function addDays(localDate: string, days: number): string {
  const [y, m, d] = localDate.split("-").map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + days));
  return shifted.toISOString().slice(0, 10);
}

/** Weeks run Friday to Thursday (JS numbering, Sunday = 0), like the money week. */
export const WEEK_STARTS_ON = 5;

/** Friday of the week a date falls in. Weeks are named by their Friday. */
export function weekStart(localDate: string): string {
  const [y, m, d] = localDate.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const sinceStart = (date.getUTCDay() - WEEK_STARTS_ON + 7) % 7; // Friday = 0
  return addDays(localDate, -sinceStart);
}

export function weekDays(friday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(friday, i));
}

/** "12 – 18 Aug" — one month named when the week does not straddle two. */
export function formatWeekRange(friday: string): string {
  const end = addDays(friday, 6);
  const month = (iso: string) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { month: "short" });
  const day = (iso: string) => Number(iso.slice(8, 10));
  return month(friday) === month(end)
    ? `${day(friday)} – ${day(end)} ${month(end)}`
    : `${day(friday)} ${month(friday)} – ${day(end)} ${month(end)}`;
}

export function formatDayLong(localDate: string): string {
  return new Date(`${localDate}T00:00:00`).toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

export function formatDayShort(localDate: string): string {
  return new Date(`${localDate}T00:00:00`).toLocaleDateString(undefined, {
    weekday: "short",
  });
}

/** The oldest day the daily page will open. Older work lives in the export. */
export function earliestVisibleDay(today: string): string {
  return addDays(today, -(NOTE_HISTORY_DAYS - 1));
}

// ---- the two sigils ------------------------------------------------------

export type LineKind = "plain" | "goal" | "tomorrow";

export type ParsedLine = {
  kind: LineKind;
  /** For a goal line: everything after the #, which is the goal's title. */
  reference: string | null;
  /** Column the coloured run starts at, so the editor can paint it. */
  markStart: number;
  text: string;
};

/**
 * A line is read once and the answer is used everywhere: to colour it while
 * you type, to work out which goals it clears when it saves, and to find the
 * lines addressed to tomorrow.
 *
 * `#` may appear part-way through a sentence and takes the rest of the line
 * with it, because a goal's title has spaces in it and guessing where one
 * stops would be guessing. `->` only counts at the start of a line, where it
 * reads as an instruction about the whole sentence rather than an arrow drawn
 * inside one.
 */
export function parseLine(text: string): ParsedLine {
  const trimmedStart = text.trimStart();
  if (trimmedStart.startsWith(TOMORROW_SIGIL)) {
    return {
      kind: "tomorrow",
      reference: trimmedStart.slice(TOMORROW_SIGIL.length).trim() || null,
      markStart: text.length - trimmedStart.length,
      text,
    };
  }

  const hash = text.indexOf(GOAL_SIGIL);
  if (hash !== -1) {
    const reference = text.slice(hash + 1).trim();
    return { kind: "goal", reference: reference || null, markStart: hash, text };
  }

  return { kind: "plain", reference: null, markStart: -1, text };
}

export function parseNote(body: string): ParsedLine[] {
  return body.split("\n").map(parseLine);
}

/** The goal titles a note calls, lowercased and deduped. */
export function calledTitles(body: string): string[] {
  const seen = new Set<string>();
  for (const line of parseNote(body)) {
    if (line.kind === "goal" && line.reference) seen.add(line.reference.toLowerCase());
  }
  return [...seen];
}

/** The sentences a note sends forward. */
export function forwardedLines(body: string): string[] {
  return parseNote(body)
    .filter((line) => line.kind === "tomorrow" && line.reference)
    .map((line) => line.reference as string);
}

// ---- the goal tree -------------------------------------------------------

export type GoalNode = {
  clientId: string;
  projectClientId: string;
  parentClientId: string | null;
  title: string;
  weekStart: string | null;
  clearedAt: string | null;
  clearedOn: string | null;
  position: number;
  depth: number;
  children: GoalNode[];
  /** Derived, never stored: a parent is done when its last leaf is done. */
  done: boolean;
  leafCount: number;
  doneLeafCount: number;
};

export function isLive(goal: WorkGoalRow): boolean {
  return goal.deleted_at === null;
}

/**
 * Builds the forest and derives done-ness on the way back up.
 *
 * A leaf is done when it has been called with a #. A parent has no state of
 * its own — it reports what its children report — so the fill visibly climbs
 * the tree as the work underneath it closes, and there is no second copy of
 * the truth to fall out of step.
 */
export function buildGoalTree(goals: WorkGoalRow[]): GoalNode[] {
  const live = goals.filter(isLive);
  const byId = new Map<string, GoalNode>();

  for (const row of live) {
    byId.set(row.client_id, {
      clientId: row.client_id,
      projectClientId: row.project_client_id,
      parentClientId: row.parent_client_id,
      title: row.title,
      weekStart: isoDay(row.week_start),
      clearedAt: row.cleared_at,
      clearedOn: isoDay(row.cleared_on),
      position: row.position,
      depth: 0,
      children: [],
      done: false,
      leafCount: 0,
      doneLeafCount: 0,
    });
  }

  const roots: GoalNode[] = [];
  for (const node of byId.values()) {
    const parent = node.parentClientId ? byId.get(node.parentClientId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }

  const settle = (node: GoalNode, depth: number) => {
    node.depth = depth;
    node.children.sort((a, b) => a.position - b.position || a.title.localeCompare(b.title));
    if (node.children.length === 0) {
      node.leafCount = 1;
      node.doneLeafCount = node.clearedAt ? 1 : 0;
      node.done = node.clearedAt !== null;
      return;
    }
    node.leafCount = 0;
    node.doneLeafCount = 0;
    for (const child of node.children) {
      settle(child, depth + 1);
      node.leafCount += child.leafCount;
      node.doneLeafCount += child.doneLeafCount;
    }
    node.done = node.doneLeafCount === node.leafCount;
  };

  roots.sort((a, b) => a.position - b.position || a.title.localeCompare(b.title));
  roots.forEach((root) => settle(root, 0));
  return roots;
}

export function flattenTree(nodes: GoalNode[]): GoalNode[] {
  return nodes.flatMap((node) => [node, ...flattenTree(node.children)]);
}

/** Leaves are the only thing a # can clear — a parent has no state of its own. */
export function openLeaves(nodes: GoalNode[]): GoalNode[] {
  return flattenTree(nodes).filter((node) => node.children.length === 0 && !node.done);
}

/**
 * The week's slice of a project: goals placed in this week or carried into it,
 * plus the ancestors they hang from. The ancestors come along dimmed rather
 * than being dropped, because a subgoal read without the goal it serves is a
 * to-do item, which is the thing this section is deliberately not.
 */
export function pruneToWeek(nodes: GoalNode[], friday: string): GoalNode[] {
  const keep = goalsForWeek(nodes, friday);
  const prune = (list: GoalNode[]): GoalNode[] =>
    list
      .filter((node) => keep.has(node.clientId))
      .map((node) => ({ ...node, children: prune(node.children) }));
  return prune(nodes);
}

/** True when a goal is in this week because it was left open in an earlier one. */
export function isCarried(node: GoalNode, friday: string): boolean {
  return node.weekStart !== null && node.weekStart < friday && !node.done;
}

/**
 * Which goals a week is about: the ones placed in it, and the ones carried in.
 *
 * A goal left open when its week ended does not stop being the work. It keeps
 * appearing, in its own project, every week until it is cleared — and it keeps
 * the week it was placed in, so the row is never rewritten and the week you
 * first meant to do it in stays readable. Nothing moves; the question the week
 * asks just got wider.
 *
 * `done` is derived, so a parent carries exactly when a leaf under it is still
 * open, and a done subgoal is not dragged along to be read again. Only earlier
 * weeks carry forward: a goal placed in a week yet to come stays there.
 */
export function goalsForWeek(nodes: GoalNode[], friday: string): Set<string> {
  const keep = new Set<string>();
  const walk = (node: GoalNode, ancestors: GoalNode[]) => {
    if (node.weekStart === friday || isCarried(node, friday)) {
      keep.add(node.clientId);
      ancestors.forEach((a) => keep.add(a.clientId));
    }
    node.children.forEach((child) => walk(child, [...ancestors, node]));
  };
  nodes.forEach((node) => walk(node, []));
  return keep;
}

// ---- views ---------------------------------------------------------------

export type ProjectView = {
  clientId: string;
  name: string;
  finished: boolean;
  position: number;
  goals: GoalNode[];
  leafCount: number;
  doneLeafCount: number;
};

export function buildProjectViews(params: {
  projects: ProjectRow[];
  goals: WorkGoalRow[];
}): ProjectView[] {
  return params.projects
    .map((project) => {
      const goals = buildGoalTree(
        params.goals.filter((g) => g.project_client_id === project.client_id),
      );
      const leaves = flattenTree(goals).filter((n) => n.children.length === 0);
      return {
        clientId: project.client_id,
        name: project.name,
        finished: project.finished_at !== null,
        position: project.position ?? 0,
        goals,
        leafCount: leaves.length,
        doneLeafCount: leaves.filter((n) => n.done).length,
      };
    })
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
}

export function noteFor(
  notes: WorkNoteRow[],
  projectClientId: string | null,
  localDate: string,
): WorkNoteRow | null {
  return (
    notes.find(
      (n) =>
        (n.project_client_id ?? null) === projectClientId &&
        String(n.local_date).slice(0, 10) === localDate,
    ) ?? null
  );
}

// ---- the motivational header on the export -------------------------------

/**
 * Consecutive days ending today (or yesterday, so an unstarted morning does
 * not read as a broken streak) on which something was written or cleared.
 */
export function workingStreak(activeDays: Set<string>, today: string): number {
  let cursor = activeDays.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (activeDays.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function bestDay(clearedOn: string[]): { date: string; count: number } | null {
  const counts = new Map<string, number>();
  clearedOn.forEach((day) => counts.set(day, (counts.get(day) ?? 0) + 1));
  let best: { date: string; count: number } | null = null;
  for (const [date, count] of counts) {
    if (!best || count > best.count) best = { date, count };
  }
  return best;
}

// ---- csv -----------------------------------------------------------------

/** Excel is the target, so: quote everything, CRLF rows, BOM for unicode. */
export function toCsv(rows: (string | number)[][]): string {
  const cell = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
  return "﻿" + rows.map((row) => row.map(cell).join(",")).join("\r\n");
}

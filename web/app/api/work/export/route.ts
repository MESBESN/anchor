import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { listAllWorkNotes, listProjects, listWorkGoals, randomQuote } from "@/lib/db";
import {
  addDays,
  bestDay,
  buildGoalTree,
  flattenTree,
  formatDayShort,
  formatWeekRange,
  isValidLocalDate,
  localDateString,
  toCsv,
  weekDays,
  weekStart,
  workingStreak,
} from "@/lib/work";

/**
 * The week as a spreadsheet: one row per goal, one column per day, a mark in
 * the cell where it was cleared. Excel is the destination, so this is a plain
 * CSV rather than a rendered file — no library, no server-side workbook, and
 * it opens the same everywhere.
 *
 * The header block above the table is the part that is not bookkeeping: what
 * you finished, how many days running you have shown up, your best day, and
 * one of your own quotes. Anchor already holds better sentences than anything
 * generic this could have printed.
 */
export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const params = request.nextUrl.searchParams;
  const today = isValidLocalDate(params.get("date")) ? (params.get("date") as string) : localDateString();
  const friday = isValidLocalDate(params.get("week"))
    ? weekStart(params.get("week") as string)
    : weekStart(today);
  const scope = params.get("scope") === "project" ? "project" : "week";
  const projectFilter = params.get("project");

  const [projects, goals, notes, quote] = await Promise.all([
    listProjects(userId),
    listWorkGoals(userId),
    listAllWorkNotes(userId),
    randomQuote(userId),
  ]);

  const days = scope === "week" ? weekDays(friday) : allDays(goals, notes, today);
  const inScope = projectFilter ? projects.filter((p) => p.client_id === projectFilter) : projects;

  const rows: (string | number)[][] = [];

  // ---- the header block --------------------------------------------------

  const clearedDays = goals
    .filter((g) => g.cleared_on)
    .map((g) => String(g.cleared_on).slice(0, 10));
  const inRange = clearedDays.filter((day) => days.includes(day));
  const activeDays = new Set([
    ...clearedDays,
    ...notes.filter((n) => n.body.trim()).map((n) => String(n.local_date).slice(0, 10)),
  ]);
  const best = bestDay(clearedDays);

  rows.push(["Anchor — Work"]);
  rows.push([scope === "week" ? formatWeekRange(friday) : "Every day so far"]);
  rows.push([]);
  rows.push(["Goals cleared", inRange.length]);
  rows.push(["Days running", workingStreak(activeDays, today)]);
  rows.push(["Best day", best ? `${best.date} (${best.count})` : "—"]);
  if (quote) {
    rows.push([]);
    rows.push([quote.quote]);
    if (quote.author) rows.push([`— ${quote.author}`]);
  }
  rows.push([]);

  // ---- the table ---------------------------------------------------------

  rows.push(["Project", "Goal", "Depth", ...days.map((d) => `${formatDayShort(d)} ${d.slice(8)}`), "Cleared"]);

  for (const project of inScope) {
    const tree = buildGoalTree(goals.filter((g) => g.project_client_id === project.client_id));
    for (const node of flattenTree(tree)) {
      const clearedOn = node.clearedOn;
      // A goal that closed outside the window is still listed, so a week's
      // sheet shows what was carrying over as well as what moved.
      rows.push([
        project.name,
        `${"    ".repeat(node.depth)}${node.title}`,
        node.depth,
        ...days.map((day) => (clearedOn === day ? "x" : "")),
        clearedOn ?? "",
      ]);
    }
  }

  const filename =
    scope === "week" ? `anchor-work-${friday}.csv` : `anchor-work-${today}-all.csv`;

  return new NextResponse(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}

/** Every day from the first thing recorded to today, for the whole-project sheet. */
function allDays(
  goals: { cleared_on: string | null }[],
  notes: { local_date: string }[],
  today: string,
): string[] {
  const stamps = [
    ...goals.filter((g) => g.cleared_on).map((g) => String(g.cleared_on).slice(0, 10)),
    ...notes.map((n) => String(n.local_date).slice(0, 10)),
  ].sort();
  if (stamps.length === 0) return [today];

  const days: string[] = [];
  for (let cursor = stamps[0]; cursor <= today; cursor = addDays(cursor, 1)) {
    days.push(cursor);
    if (days.length > 400) break; // a sheet, not an archive
  }
  return days;
}

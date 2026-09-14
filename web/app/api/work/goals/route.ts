import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { projectExists, saveWorkOutline } from "@/lib/db";
import { isValidLocalDate, weekStart } from "@/lib/work";

type IncomingGoal = {
  clientId?: unknown;
  parentClientId?: unknown;
  title?: unknown;
  position?: unknown;
  weekStart?: unknown;
};

/**
 * The outline saves whole, not line by line.
 *
 * Tab, Shift+Tab, typing and reordering all change the same structure, so
 * sending the structure is simpler than describing the edit — and it makes
 * the save idempotent, which is what lets it fire on a debounce without any
 * risk of a half-applied outline.
 *
 * Every goal is identified by a client id minted in the browser, so a line
 * that is being renamed mid-autosave updates rather than forking in two.
 */
export async function PUT(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const projectClientId = typeof body?.projectClientId === "string" ? body.projectClientId : "";
  if (!projectClientId || !(await projectExists(userId, projectClientId))) {
    return NextResponse.json({ error: "Unknown project." }, { status: 400 });
  }

  // The week a newly written goal is placed in. Existing goals carry their own
  // week, so pulling an old goal into this week is an explicit act rather than
  // a side effect of opening the page.
  const week = isValidLocalDate(body?.week) ? weekStart(body.week) : null;

  const goals: IncomingGoal[] = Array.isArray(body?.goals) ? body.goals : [];
  const removed: string[] = Array.isArray(body?.removed)
    ? body.removed.filter((id: unknown): id is string => typeof id === "string")
    : [];

  const known = new Set(
    goals.map((g) => (typeof g.clientId === "string" ? g.clientId : "")).filter(Boolean),
  );

  const lines = [];
  for (let i = 0; i < goals.length; i++) {
    const goal = goals[i];
    const clientId = typeof goal.clientId === "string" ? goal.clientId : "";
    const title = typeof goal.title === "string" ? goal.title.trim() : "";
    if (!clientId || !title) continue;

    // A parent that is not in this payload would orphan the line, which reads
    // as a main goal appearing out of nowhere. Falling back to root is the
    // honest repair.
    const parent =
      typeof goal.parentClientId === "string" && known.has(goal.parentClientId)
        ? goal.parentClientId
        : null;

    lines.push({
      clientId,
      parentClientId: parent,
      title,
      position: typeof goal.position === "number" ? goal.position : i,
      weekStart: isValidLocalDate(goal.weekStart) ? weekStart(goal.weekStart) : week,
    });
  }

  // One transaction, so a save that fails part-way leaves the outline as it
  // was rather than half rewritten.
  await saveWorkOutline({ userId, projectClientId, goals: lines, removed });

  return NextResponse.json({ ok: true, saved: goals.length, removed: removed.length });
}

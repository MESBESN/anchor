import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { clearWorkGoals, listWorkGoals, projectExists, upsertWorkNote } from "@/lib/db";
import { buildGoalTree, calledTitles, isValidLocalDate, openLeaves } from "@/lib/work";

/**
 * Saving a day's note for one project.
 *
 * Two things happen at once, and they have to: the note is the record of what
 * you did, and the goals it calls with a # are cleared by that same act. There
 * is no checkbox anywhere in the Work section — writing that you did something
 * is what marks it done, which is the only version of this that stays honest.
 *
 * Only today is writable. The previous fourteen days are readable and closed,
 * so the record cannot be tidied up after the fact.
 */
export async function PUT(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const localDate = isValidLocalDate(body?.localDate) ? body.localDate : null;
  const today = isValidLocalDate(body?.today) ? body.today : null;
  const clientId = typeof body?.clientId === "string" ? body.clientId : "";
  const text = typeof body?.body === "string" ? body.body : "";

  if (!localDate || !today || !clientId) {
    return NextResponse.json({ error: "Malformed note." }, { status: 400 });
  }
  if (localDate !== today) {
    return NextResponse.json({ error: "Only today can be written." }, { status: 409 });
  }

  const projectClientId =
    typeof body?.projectClientId === "string" && body.projectClientId ? body.projectClientId : null;
  if (projectClientId && !(await projectExists(userId, projectClientId))) {
    return NextResponse.json({ error: "Unknown project." }, { status: 400 });
  }

  const note = await upsertWorkNote({ userId, clientId, projectClientId, localDate, body: text });

  // Which goals this note just closed. The browser sends the ids it resolved
  // from the picker, which is exact; the titles are matched as well so a line
  // typed by hand — or one whose goal was renamed after it was written —
  // still lands. Only open leaves are eligible: a parent has no state of its
  // own, and a goal already cleared keeps the day it was finished on.
  let cleared: string[] = [];
  if (projectClientId) {
    const requested: string[] = Array.isArray(body?.clears)
      ? body.clears.filter((id: unknown): id is string => typeof id === "string")
      : [];

    const goals = await listWorkGoals(userId);
    const leaves = openLeaves(
      buildGoalTree(goals.filter((g) => g.project_client_id === projectClientId)),
    );
    const byTitle = new Map(leaves.map((leaf) => [leaf.title.trim().toLowerCase(), leaf.clientId]));
    const eligible = new Set(leaves.map((leaf) => leaf.clientId));

    const matched = new Set(requested.filter((id) => eligible.has(id)));
    for (const title of calledTitles(text)) {
      const id = byTitle.get(title);
      if (id) matched.add(id);
    }

    cleared = [...matched];
    await clearWorkGoals({ userId, clientIds: cleared, clearedOn: localDate });
  }

  return NextResponse.json({ note, cleared });
}

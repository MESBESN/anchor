import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import {
  clearWorkGoals,
  listWorkGoals,
  projectExists,
  reopenWorkGoals,
  upsertWorkNote,
} from "@/lib/db";
import { buildGoalTree, calledTitles, flattenTree, isValidLocalDate, openLeaves } from "@/lib/work";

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
  let reopened: string[] = [];
  if (projectClientId) {
    const requested: string[] = Array.isArray(body?.clears)
      ? body.clears.filter((id: unknown): id is string => typeof id === "string")
      : [];

    const goals = await listWorkGoals(userId);
    const tree = buildGoalTree(goals.filter((g) => g.project_client_id === projectClientId));
    const leaves = openLeaves(tree);
    const called = calledTitles(text);

    // A title only clears by name when exactly one open goal has it. Two goals
    // both called "Limits" used to collide in this map and the later one won,
    // clearing a goal you never meant. When a title is shared, nothing clears
    // by name and the line stays as written.
    const titleCounts = new Map<string, number>();
    for (const leaf of leaves) {
      const key = leaf.title.trim().toLowerCase();
      titleCounts.set(key, (titleCounts.get(key) ?? 0) + 1);
    }
    const byTitle = new Map(
      leaves
        .filter((leaf) => titleCounts.get(leaf.title.trim().toLowerCase()) === 1)
        .map((leaf) => [leaf.title.trim().toLowerCase(), leaf.clientId]),
    );
    const eligible = new Set(leaves.map((leaf) => leaf.clientId));

    const matched = new Set(requested.filter((id) => eligible.has(id)));
    for (const title of called) {
      const id = byTitle.get(title);
      if (id) matched.add(id);
    }

    cleared = [...matched];
    await clearWorkGoals({ userId, clientIds: cleared, clearedOn: localDate });

    // The note is the record, so taking a # line out of today's note takes
    // back the clear it made. Only goals cleared today reopen; a goal finished
    // on an earlier day keeps that day.
    const calledSet = new Set(called);
    const stillCalled = new Set(requested);
    reopened = flattenTree(tree)
      .filter(
        (node) =>
          node.children.length === 0 &&
          node.clearedOn === localDate &&
          !stillCalled.has(node.clientId) &&
          !calledSet.has(node.title.trim().toLowerCase()),
      )
      .map((node) => node.clientId);
    await reopenWorkGoals({ userId, clientIds: reopened, clearedOn: localDate });
  }

  return NextResponse.json({ note, cleared, reopened });
}

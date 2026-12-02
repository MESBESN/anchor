import { goalOfVersion, readVersionGoal } from "@/lib/habitGoal";
import { isValidLocalDate, localDateString, toIsoDay } from "@/lib/habits";
import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import {
  deleteHabit,
  habitExists,
  insertHabitVersion,
  listHabitVersions,
  setHabitArchived,
} from "@/lib/db";
import { currentVersion, INITIAL_VERSION, isBump, isValidTime, nextVersion } from "@/lib/habits";

type Params = { params: { clientId: string } };

/** An edit appends a version. Nothing is overwritten and nothing is lost. */
export async function PATCH(request: NextRequest, { params }: Params) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { clientId } = params;
  if (!(await habitExists(userId, clientId))) {
    return NextResponse.json({ error: "No such habit." }, { status: 404 });
  }

  const body = await request.json().catch(() => null);

  // Archiving is a separate kind of change from editing the text, so it does
  // not mint a version — the wording did not change, only whether you are
  // still doing it.
  if (typeof body?.archived === "boolean") {
    await setHabitArchived({
      userId,
      clientId,
      archivedAt: body.archived ? new Date().toISOString() : null,
    });
    return NextResponse.json({ ok: true, archived: body.archived });
  }

  const title = typeof body?.title === "string" ? body.title.trim() : "";
  if (!title) {
    return NextResponse.json({ error: "A habit needs a title." }, { status: 400 });
  }
  if (!isBump(body?.bump)) {
    return NextResponse.json(
      { error: "Say whether this is a patch, minor, or major change." },
      { status: 400 },
    );
  }

  const versions = (await listHabitVersions(userId)).filter((v) => v.habit_client_id === clientId);
  const current = currentVersion(versions) ?? INITIAL_VERSION;
  const next = nextVersion(current, body.bump);

  // The goal is carried forward. Changed numbers redraw the plan from today,
  // so a new daily amount does not declare you suddenly behind or ahead.
  const today = isValidLocalDate(body?.localDate) ? body.localDate : localDateString();
  const was = goalOfVersion(currentVersion(versions), toIsoDay);
  let goal = was;
  if (was && body?.goal) {
    const asked = readVersionGoal({ ...was, ...body.goal }, today);
    if (asked) {
      const changed = asked.daily !== was.daily || asked.total !== was.total || asked.base !== was.base;
      goal = { ...asked, startedOn: was.startedOn, doneOn: was.doneOn, planFrom: changed ? today : was.planFrom };
    }
  }

  const version = await insertHabitVersion({
    userId,
    clientId: crypto.randomUUID(),
    habitClientId: clientId,
    ...next,
    title,
    note: typeof body?.note === "string" && body.note.trim() ? body.note.trim() : null,
    // Carried forward when the edit does not mention it, so changing only the
    // wording does not silently drop the time you had set.
    atTime: isValidTime(body?.atTime)
      ? body.atTime
      : body?.atTime === null
        ? null
        : ((current as { at_time?: string | null }).at_time ?? null),
    goal,
  });

  return NextResponse.json({ version });
}

/**
 * Deleting a habit outright. Archiving keeps the history of one you actually
 * kept; this removes one that was never real — a test, a duplicate, a typo —
 * along with every version and completion under it.
 */
export async function DELETE(request: NextRequest, { params }: Params) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { clientId } = params;
  if (!(await habitExists(userId, clientId))) {
    return NextResponse.json({ error: "No such habit." }, { status: 404 });
  }

  await deleteHabit(userId, clientId);
  return NextResponse.json({ ok: true });
}

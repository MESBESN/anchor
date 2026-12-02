import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { completionFor, habitExists, insertHabitVersion, listHabitVersions, setHabitArchived } from "@/lib/db";
import { currentVersion, isValidLocalDate, localDateString, toIsoDay } from "@/lib/habits";
import { goalOfVersion, nextRunStart, readVersionGoal } from "@/lib/habitGoal";

type Params = { params: { clientId: string } };

/**
 * A goal's finish line, celebrated. The run is closed with a version marking
 * the day. With `next` a new run starts on the same habit (the next book);
 * without it the habit stops and keeps its record. Same as the phone's
 * HabitRepository.finishGoal.
 */
export async function POST(request: NextRequest, { params }: Params) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { clientId } = params;
  if (!(await habitExists(userId, clientId))) {
    return NextResponse.json({ error: "No such habit." }, { status: 404 });
  }

  const body = await request.json().catch(() => null);
  const today = isValidLocalDate(body?.localDate) ? body.localDate : localDateString();
  const current = currentVersion((await listHabitVersions(userId)).filter((v) => v.habit_client_id === clientId));
  const goal = goalOfVersion(current, toIsoDay);
  if (!current || !goal) return NextResponse.json({ error: "That habit has no goal." }, { status: 400 });

  const next = body?.next ? readVersionGoal({ unit: goal.unit, ...body.next, startedOn: today }, today) : null;
  if (body?.next && !next) {
    return NextResponse.json({ error: "The next one needs a daily amount." }, { status: 400 });
  }

  const base = {
    userId,
    habitClientId: clientId,
    note: current.note,
    atTime: current.at_time,
  };
  if (!goal.doneOn) {
    await insertHabitVersion({
      ...base,
      clientId: crypto.randomUUID(),
      major: current.major,
      minor: current.minor,
      patch: current.patch + 1,
      title: current.title,
      goal: { ...goal, doneOn: today },
    });
  }

  if (!next) {
    await setHabitArchived({ userId, clientId, archivedAt: new Date().toISOString() });
    return NextResponse.json({ ok: true, finished: true });
  }

  const logged = await completionFor(userId, clientId, today);
  const start = nextRunStart(logged !== null && logged.deleted_at === null, today);
  const title = typeof body?.nextTitle === "string" && body.nextTitle.trim() ? body.nextTitle.trim() : current.title;
  await insertHabitVersion({
    ...base,
    clientId: crypto.randomUUID(),
    major: current.major + 1,
    minor: 0,
    patch: 0,
    title,
    // A moment after the closing version, so "newest" is never a tie.
    createdAt: new Date(Date.now() + 1).toISOString(),
    goal: { ...next, startedOn: start, planFrom: start, doneOn: null },
  });
  return NextResponse.json({ ok: true, next: true });
}

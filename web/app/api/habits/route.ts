import { readVersionGoal } from "@/lib/habitGoal";
import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import {
  completionsForDate,
  insertHabit,
  insertHabitVersion,
  listHabitVersions,
  listHabits,
} from "@/lib/db";
import {
  buildHabitViews,
  byTimeThenCreated,
  INITIAL_VERSION,
  isValidLocalDate,
  isValidTime,
  localDateString,
} from "@/lib/habits";

export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // The client tells the server what day it is on. "Today" is a property of
  // where you are standing, not of the server's clock.
  const dateParam = request.nextUrl.searchParams.get("date");
  const localDate = isValidLocalDate(dateParam) ? dateParam : localDateString();

  const [habits, versions, completions] = await Promise.all([
    listHabits(userId),
    listHabitVersions(userId),
    completionsForDate(userId, localDate),
  ]);

  return NextResponse.json({
    date: localDate,
    habits: buildHabitViews({ habits, versions, completions }).sort(byTimeThenCreated),
  });
}

export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  if (!title) {
    return NextResponse.json({ error: "A habit needs a title." }, { status: 400 });
  }

  const habit = await insertHabit({
    userId,
    clientId: body?.clientId ?? crypto.randomUUID(),
    entryClientId: body?.entryClientId ?? null,
  });

  // A habit with a goal starts its run on the browser's today.
  const today = isValidLocalDate(body?.localDate) ? body.localDate : localDateString();
  const goal = body?.goal ? readVersionGoal({ ...body.goal, startedOn: today, planFrom: today, doneOn: null }, today) : null;
  if (body?.goal && !goal) {
    return NextResponse.json({ error: "A goal needs a daily amount and a unit." }, { status: 400 });
  }

  // A habit and its first version are written together: a habit with no
  // version has no text, which is not a state worth being able to represent.
  const version = await insertHabitVersion({
    userId,
    clientId: crypto.randomUUID(),
    habitClientId: habit.client_id,
    ...INITIAL_VERSION,
    title,
    note: typeof body?.note === "string" && body.note.trim() ? body.note.trim() : null,
    atTime: isValidTime(body?.atTime) ? body.atTime : null,
    goal,
  });

  return NextResponse.json({ habit, version }, { status: 201 });
}

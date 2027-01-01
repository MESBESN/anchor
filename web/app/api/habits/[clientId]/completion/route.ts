import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import {
  completionFor,
  completionsForDate,
  habitExists,
  listHabitVersions,
  upsertHabitCompletion,
} from "@/lib/db";
import { currentVersion, isValidLocalDate, localDateString, toIsoDay } from "@/lib/habits";
import { goalOfVersion, readAmount } from "@/lib/habitGoal";
import { recomputeRoutineChecks } from "@/lib/routinesDb";

type Params = { params: { clientId: string } };

// Checking a habit off writes a completion for a local date. Unchecking sets a
// tombstone rather than deleting the row, so a device that was offline learns
// the completion was undone instead of re-pushing it and resurrecting it.
export async function POST(request: NextRequest, { params }: Params) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { clientId } = params;
  if (!(await habitExists(userId, clientId))) {
    return NextResponse.json({ error: "No such habit." }, { status: 404 });
  }

  const body = await request.json().catch(() => null);
  const localDate = isValidLocalDate(body?.localDate) ? body.localDate : localDateString();
  const done = body?.done !== false;

  const versions = (await listHabitVersions(userId)).filter((v) => v.habit_client_id === clientId);
  const version = currentVersion(versions);

  // A habit with a goal records how much. A tick is the daily amount (a bigger
  // day already logged stays); an amount is the day's whole figure, and zero
  // takes the day back.
  const goal = goalOfVersion(version, toIsoDay);
  let amount: number | null = null;
  let isDone = done;
  if (goal) {
    const existing = await completionFor(userId, clientId, localDate);
    const logged = existing && existing.deleted_at === null ? (existing.amount ?? goal.daily) : 0;
    if (body?.amount !== undefined) {
      amount = readAmount(body.amount, 999_999);
      isDone = amount !== null;
    } else {
      amount = done ? Math.max(logged, goal.daily) : null;
    }
  }

  const completion = await upsertHabitCompletion({
    userId,
    clientId: body?.clientId ?? crypto.randomUUID(),
    habitClientId: clientId,
    // Stamped so an old streak still means what it meant: this records that
    // on this day you did the habit *as it was worded then*.
    versionClientId: version?.client_id ?? null,
    localDate,
    deletedAt: isDone ? null : new Date().toISOString(),
    amount,
  });

  // A routine holding this habit may have just become done, or undone.
  await recomputeRoutineChecks(userId, localDate).catch(() => undefined);

  return NextResponse.json({ completion, done: isDone });
}

export async function GET(request: NextRequest, { params }: Params) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { clientId } = params;
  const dateParam = request.nextUrl.searchParams.get("date");
  const localDate = isValidLocalDate(dateParam) ? dateParam : localDateString();
  const completions = await completionsForDate(userId, localDate);

  return NextResponse.json({
    date: localDate,
    done: completions.some((c) => c.habit_client_id === clientId),
  });
}

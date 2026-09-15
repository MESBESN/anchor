import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { getGoal, markGoalPlaced, upsertGoalStep } from "@/lib/db";
import { ladderFrom } from "@/lib/goals";

/**
 * Walking the ladder once, at the start, to say where you already stand.
 *
 * You tick what is already true and the first unticked step is where you are.
 * Nothing clever happens: a placement test would have to be authored per goal
 * and would only ever be an indirect way of asking the same question.
 *
 * The ticks are recorded as `placed`, not `passed`. A step you claimed was
 * never proved to anybody, including you, and the two should not read the same
 * a year later when you are wondering whether you actually did step 11.
 *
 * It runs once. Re-placing would let a bad week quietly rewrite where you
 * started, and the placement is meant to be a fact about a day rather than an
 * opinion you keep revising.
 */
export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const slug = typeof body?.slug === "string" ? body.slug : "";
  const claimed: number[] = Array.isArray(body?.steps)
    ? body.steps.filter((n: unknown): n is number => Number.isInteger(n))
    : [];

  const row = slug ? await getGoal(userId, slug) : null;
  if (!row) {
    return NextResponse.json({ error: "Unknown goal." }, { status: 400 });
  }
  if (row.placed_at) {
    return NextResponse.json({ error: "This goal has already been placed." }, { status: 409 });
  }

  const spec = ladderFrom(row);
  const known = new Set(spec.steps.map((step) => step.number));

  for (const number of claimed) {
    if (!known.has(number)) continue;
    await upsertGoalStep({ userId, goalSlug: slug, stepNumber: number, placed: true });
  }

  await markGoalPlaced(userId, slug);
  return NextResponse.json({ ok: true, placed: claimed.length });
}

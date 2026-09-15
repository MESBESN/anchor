import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { getGoal, setGoalCriterion } from "@/lib/db";
import { ladderFrom } from "@/lib/goals";

/**
 * Ticking a proof criterion, or unticking one.
 *
 * The criterion is addressed by its position in the step's authored list,
 * which is why check-goals asserts that the lists do not change length: a
 * criterion inserted in the middle would leave every existing tick pointing at
 * the wrong sentence, and nothing about the page would look wrong.
 *
 * Untick is allowed and matters. This is the one place in Goals you judge
 * yourself, and finding out a fortnight later that you had not really done it
 * should be sayable — a criteria list you can only ever tick is a list that
 * ratchets towards a pass.
 */
export async function PUT(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const slug = typeof body?.slug === "string" ? body.slug : "";
  const stepNumber = Number(body?.step);
  const criterionIndex = Number(body?.index);
  const met = body?.met === true;

  const row = slug ? await getGoal(userId, slug) : null;
  if (!row || !Number.isInteger(stepNumber) || !Number.isInteger(criterionIndex)) {
    return NextResponse.json({ error: "Unknown criterion." }, { status: 400 });
  }

  const spec = ladderFrom(row);
  const step = spec.steps.find((s) => s.number === stepNumber);
  const total = step?.proof?.length ?? 0;
  if (criterionIndex < 0 || criterionIndex >= total) {
    return NextResponse.json({ error: "Unknown criterion." }, { status: 400 });
  }

  await setGoalCriterion({
    userId,
    goalSlug: slug,
    stepNumber,
    criterionIndex,
    met,
  });
  return NextResponse.json({ ok: true });
}

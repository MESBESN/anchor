import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import {
  abandonGoalStep,
  getGoal,
  listGoalCriteria,
  listGoalSteps,
  upsertGoalStep,
} from "@/lib/db";
import {
  activeSteps,
  blockedReason,
  buildGoalView,
  ladderFrom,
  proofComplete,
} from "@/lib/goals";

/**
 * Starting a step, passing it, or giving it back.
 *
 * Every rule is checked here rather than in the browser, because the browser
 * is where the buttons are and not where the truth is. Two things are refused:
 *
 *   Starting a fifth step. The cap exists because four active steps already
 *   put twelve recurring drills in a week, and a practice nobody does is worse
 *   than none — the list stops being true and then stops being read.
 *
 *   Passing with an unmet criterion. The criteria are the definition of the
 *   step, so an override would quietly turn them into a suggestion. If a
 *   criterion is wrong, the honest fix is to argue with the content, not to
 *   wave the step through.
 */
export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const slug = typeof body?.slug === "string" ? body.slug : "";
  const stepNumber = Number(body?.step);
  const action = typeof body?.action === "string" ? body.action : "";

  const row = slug ? await getGoal(userId, slug) : null;
  if (!row || !Number.isInteger(stepNumber)) {
    return NextResponse.json({ error: "Unknown step." }, { status: 400 });
  }
  const spec = ladderFrom(row);

  const [steps, criteria] = await Promise.all([
    listGoalSteps(userId, slug),
    listGoalCriteria(userId, slug),
  ]);
  const groups = buildGoalView({ spec, steps, criteria });
  const step = groups.flatMap((g) => g.steps).find((s) => s.number === stepNumber);
  if (!step) {
    return NextResponse.json({ error: "Unknown step." }, { status: 400 });
  }

  if (action === "start") {
    const blocked = blockedReason(groups, step);
    if (blocked) return NextResponse.json({ error: blocked }, { status: 409 });
    if (step.state !== "open") {
      return NextResponse.json({ error: "That step is not open." }, { status: 409 });
    }
    await upsertGoalStep({ userId, goalSlug: slug, stepNumber, started: true });
    return NextResponse.json({ ok: true, active: activeSteps(groups).length + 1 });
  }

  if (action === "pass") {
    if (step.state !== "active") {
      return NextResponse.json({ error: "That step is not underway." }, { status: 409 });
    }
    if (!proofComplete(step)) {
      return NextResponse.json(
        { error: "Every criterion has to be true first." },
        { status: 409 },
      );
    }
    await upsertGoalStep({ userId, goalSlug: slug, stepNumber, passed: true });
    return NextResponse.json({ ok: true });
  }

  // Putting a step back down. Only ever one that has not passed: a pass is
  // never undone, because the proof that closed it was either true or it was
  // not, and reopening would make the record a description of today's mood.
  if (action === "abandon") {
    await abandonGoalStep(userId, slug, stepNumber);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}

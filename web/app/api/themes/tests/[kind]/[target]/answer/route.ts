import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { isTestKind } from "@/lib/themes";
import { listTargetQuestions, recordThemeAttempt } from "@/lib/themesDb";

export const dynamic = "force-dynamic";

type Params = { params: { kind: string; target: string } };

/** Marks one answer the moment it is given; the first tap counts. */
export async function POST(request: NextRequest, { params }: Params) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isTestKind(params.kind)) return NextResponse.json({ error: "No such test" }, { status: 404 });
  const body = await request.json().catch(() => null);
  const reviewClientId = typeof body?.reviewClientId === "string" ? body.reviewClientId : null;
  const questionClientId = typeof body?.questionClientId === "string" ? body.questionClientId : null;
  const chosenIndex = Number(body?.chosenIndex);
  if (!reviewClientId || !questionClientId || !Number.isInteger(chosenIndex)) {
    return NextResponse.json({ error: "reviewClientId, questionClientId and chosenIndex are required" }, { status: 400 });
  }
  const question = (await listTargetQuestions(userId, params.kind, params.target)).find(
    (q) => q.client_id === questionClientId,
  );
  if (!question) return NextResponse.json({ error: `unknown question ${questionClientId}` }, { status: 400 });
  if (chosenIndex < 0 || chosenIndex >= question.options.length) {
    return NextResponse.json({ error: "That is not one of the options" }, { status: 400 });
  }
  const attempt = await recordThemeAttempt({
    userId,
    reviewClientId,
    kind: params.kind,
    target: params.target,
    questionClientId,
    chosenIndex,
    correct: chosenIndex === question.answer_index,
  });
  return NextResponse.json({
    correct: attempt.correct,
    chosenIndex: attempt.chosen_index,
    answerIndex: question.answer_index,
    why: question.why ?? "",
  });
}

/**
 * Leaving mid-test. The sitting's answers are never filed, and a new sitting
 * has a new id, so there is nothing to delete.
 */
export async function DELETE() {
  return NextResponse.json({ ok: true });
}

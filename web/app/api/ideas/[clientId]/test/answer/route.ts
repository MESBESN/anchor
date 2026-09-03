import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import {
  clearIdeaAttempts,
  getIdea,
  listIdeaQuestions,
  recordIdeaAttempt,
} from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Marks one answer, the moment it is given.
 *
 * The whole reason this route exists is that a verdict arriving ten questions
 * later is a report card, not teaching. Feedback does its work while the
 * attempt is still in mind -- you find out you were wrong about spacing while
 * you can still feel why you thought otherwise.
 *
 * It is a route rather than a check in the browser because the answer key
 * cannot travel with the questions: a page that knows the answers can be read
 * for them before the test is taken. So the key stays here, and the page
 * learns exactly one thing per tap, after it has committed to a choice.
 *
 * The verdict is written down as well as returned. That is what stops the
 * knowledge leaking backwards -- the score filed at the end is built from
 * these rows, not from whatever the page sends back once it knows which of
 * its answers were wrong.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: { clientId: string } },
) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const idea = await getIdea(userId, params.clientId);
  if (!idea) return NextResponse.json({ error: "No such idea" }, { status: 404 });

  const body = await request.json().catch(() => null);
  const reviewClientId = typeof body?.reviewClientId === "string" ? body.reviewClientId : null;
  const questionClientId = typeof body?.questionClientId === "string" ? body.questionClientId : null;
  const chosenIndex = Number(body?.chosenIndex);

  if (!reviewClientId || !questionClientId || !Number.isInteger(chosenIndex)) {
    return NextResponse.json(
      { error: "reviewClientId, questionClientId and chosenIndex are required" },
      { status: 400 },
    );
  }

  const questions = await listIdeaQuestions(userId, params.clientId);
  const question = questions.find((q) => q.client_id === questionClientId);
  if (!question) {
    return NextResponse.json({ error: `unknown question ${questionClientId}` }, { status: 400 });
  }

  const attempt = await recordIdeaAttempt({
    userId,
    ideaClientId: params.clientId,
    reviewClientId,
    questionClientId,
    chosenIndex,
    correct: chosenIndex === question.answer_index,
  });

  return NextResponse.json({
    correct: attempt.correct,
    chosenIndex: attempt.chosen_index,
    answerIndex: question.answer_index,
    why: question.why,
  });
}

/**
 * Abandons a sitting.
 *
 * Stopping halfway is free: the answers so far are deleted and the idea is
 * exactly where it was, still available, its schedule untouched. A part-done
 * test is not a bad score, it is no test -- and a person who fears that
 * closing the tab will cost them something will not open it in the first
 * place.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: { clientId: string } },
) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const reviewClientId = request.nextUrl.searchParams.get("reviewClientId");
  if (!reviewClientId) {
    return NextResponse.json({ error: "reviewClientId is required" }, { status: 400 });
  }

  await clearIdeaAttempts(userId, reviewClientId);
  return NextResponse.json({ ok: true });
}

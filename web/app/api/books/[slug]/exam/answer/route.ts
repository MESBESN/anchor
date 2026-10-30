import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { BOOK_EXAM_ORDINAL, clearBookExamAttempts, getBook, listBookQuestions, recordBookExamAttempt } from "@/lib/db";
import { examWhy } from "@/lib/books";

export const dynamic = "force-dynamic";

/**
 * Marks one exam answer the moment it is given, and returns that one verdict.
 * Same contract as an idea's test answer: the key never travels with the
 * questions, and the first tap on a question is the one that counts.
 */
export async function POST(request: NextRequest, { params }: { params: { slug: string } }) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const book = await getBook(userId, params.slug);
  if (!book) return NextResponse.json({ error: "No such book" }, { status: 404 });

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

  const question = (await listBookQuestions(userId, params.slug, BOOK_EXAM_ORDINAL)).find(
    (q) => q.client_id === questionClientId,
  );
  if (!question) return NextResponse.json({ error: `unknown question ${questionClientId}` }, { status: 400 });
  if (chosenIndex < 0 || chosenIndex >= question.options.length) {
    return NextResponse.json({ error: "That is not one of the options" }, { status: 400 });
  }

  const attempt = await recordBookExamAttempt({
    userId,
    bookClientId: params.slug,
    reviewClientId,
    questionClientId,
    chosenIndex,
    correct: chosenIndex === question.answer_index,
  });

  return NextResponse.json({
    correct: attempt.correct,
    chosenIndex: attempt.chosen_index,
    answerIndex: question.answer_index,
    why: examWhy(question),
  });
}

/** Abandons a sitting: the answers so far go, and the exam stays open. */
export async function DELETE(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const reviewClientId = request.nextUrl.searchParams.get("reviewClientId");
  if (!reviewClientId) return NextResponse.json({ error: "reviewClientId is required" }, { status: 400 });

  await clearBookExamAttempts(userId, reviewClientId);
  return NextResponse.json({ ok: true });
}

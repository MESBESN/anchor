import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import {
  BOOK_EXAM_ORDINAL,
  clearBookExamAttempts,
  getBook,
  listBookExamAttempts,
  listBookQuestions,
  recordBookExam,
} from "@/lib/db";
import { buildBookExam, listBookSummaries } from "@/lib/bookState";
import { PASS_SCORE, QUESTIONS_PER_TEST } from "@/lib/ideas";
import { examWhy } from "@/lib/books";

export const dynamic = "force-dynamic";

/**
 * A finished book's exam: the same three calls as an idea's test
 * (app/api/ideas/[clientId]/test), in the same shapes, so the same test
 * screens run both. GET gives the ten questions without their key.
 */
export async function GET(request: NextRequest, { params }: { params: { slug: string } }) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const book = await getBook(userId, params.slug);
  if (!book) return NextResponse.json({ error: "No such book" }, { status: 404 });

  const summary = (await listBookSummaries(userId)).find((b) => b.slug === params.slug);
  if (summary?.exam.state !== "ready") {
    return NextResponse.json(
      {
        error:
          summary?.exam.state === "locked"
            ? "Finish the book first."
            : summary?.exam.state === "coming"
              ? "This book's exam is not written yet."
              : "This exam is not open yet.",
        nextAvailableAt: summary?.exam.nextAvailableAt ?? null,
      },
      { status: 409 },
    );
  }

  return NextResponse.json({ title: book.title, ...(await buildBookExam(userId, params.slug)) });
}

/**
 * Files a finished sitting from what the server marked as it went, never from
 * what the page restates at the end -- the page knows by then which answers
 * were wrong. Ten answers or it is not an exam.
 */
export async function POST(request: NextRequest, { params }: { params: { slug: string } }) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const book = await getBook(userId, params.slug);
  if (!book) return NextResponse.json({ error: "No such book" }, { status: 404 });

  const body = await request.json().catch(() => null);
  const reviewClientId = typeof body?.reviewClientId === "string" ? body.reviewClientId : null;
  const testIndex = Number(body?.testIndex);
  if (!reviewClientId || !Number.isInteger(testIndex) || testIndex < 1) {
    return NextResponse.json({ error: "reviewClientId and testIndex are required" }, { status: 400 });
  }

  const attempts = await listBookExamAttempts(userId, reviewClientId);
  if (attempts.length !== QUESTIONS_PER_TEST) {
    return NextResponse.json(
      { error: `an exam is ${QUESTIONS_PER_TEST} questions, ${attempts.length} were answered` },
      { status: 400 },
    );
  }

  const byId = new Map((await listBookQuestions(userId, params.slug, BOOK_EXAM_ORDINAL)).map((q) => [q.client_id, q]));
  const graded = [];
  for (const attempt of attempts) {
    const question = byId.get(attempt.question_client_id);
    if (!question) {
      return NextResponse.json({ error: `unknown question ${attempt.question_client_id}` }, { status: 400 });
    }
    graded.push({
      questionClientId: question.client_id,
      correct: attempt.correct,
      answerIndex: question.answer_index,
      why: examWhy(question),
      stem: question.stem,
      options: question.options,
      chosenIndex: attempt.chosen_index,
    });
  }
  const score = graded.filter((g) => g.correct).length;

  await recordBookExam({
    userId,
    bookClientId: params.slug,
    reviewClientId,
    testIndex,
    score,
    answers: graded.map((g) => ({ questionClientId: g.questionClientId, correct: g.correct })),
  });
  await clearBookExamAttempts(userId, reviewClientId);

  const now = Date.now();
  const summary = (await listBookSummaries(userId)).find((b) => b.slug === params.slug) ?? null;
  return NextResponse.json({ score, passed: score >= PASS_SCORE, passScore: PASS_SCORE, results: graded, now, summary });
}

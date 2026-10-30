import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import {
  clearIdeaAttempts,
  getIdea,
  listIdeaAttempts,
  listIdeaQuestions,
  recordIdeaTest,
} from "@/lib/db";
import { buildTest, listIdeaSummaries } from "@/lib/ideaState";
import { PASS_SCORE, QUESTIONS_PER_TEST } from "@/lib/ideas";

export const dynamic = "force-dynamic";

/** The ten questions, without their answers. */
export async function GET(
  request: NextRequest,
  { params }: { params: { clientId: string } },
) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const idea = await getIdea(userId, params.clientId);
  if (!idea) return NextResponse.json({ error: "No such idea" }, { status: 404 });

  const now = Date.now();
  const summaries = await listIdeaSummaries(userId, now);
  const summary = summaries.find((i) => i.clientId === params.clientId);
  if (!summary?.available) {
    return NextResponse.json(
      { error: "This test is not available yet", nextAvailableAt: summary?.nextAvailableAt ?? null },
      { status: 409 },
    );
  }

  return NextResponse.json({ title: idea.title, ...(await buildTest(userId, params.clientId)) });
}

/**
 * Files a finished test.
 *
 * The answers were already marked, one at a time, as they were given. This
 * reads back what the server recorded then rather than what the page sends
 * now: by the end the page knows which of its answers were wrong, so letting
 * it restate them would let a corrected list buy a longer gap.
 *
 * A sitting is only a test once all ten are in. Anything short of that is
 * still an abandoned attempt, and deleting the rows afterwards means a retry
 * of this call cannot file a second, emptier one.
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
  const testIndex = Number(body?.testIndex);

  if (!reviewClientId || !Number.isInteger(testIndex) || testIndex < 1) {
    return NextResponse.json(
      { error: "reviewClientId and testIndex are required" },
      { status: 400 },
    );
  }

  const attempts = await listIdeaAttempts(userId, reviewClientId);
  if (attempts.length !== QUESTIONS_PER_TEST) {
    return NextResponse.json(
      { error: `a test is ${QUESTIONS_PER_TEST} questions, ${attempts.length} were answered` },
      { status: 400 },
    );
  }

  const questions = await listIdeaQuestions(userId, params.clientId);
  const byId = new Map(questions.map((q) => [q.client_id, q]));

  const graded = [];
  for (const attempt of attempts) {
    const question = byId.get(attempt.question_client_id);
    if (!question) {
      return NextResponse.json(
        { error: `unknown question ${attempt.question_client_id}` },
        { status: 400 },
      );
    }
    graded.push({
      questionClientId: question.client_id,
      correct: attempt.correct,
      answerIndex: question.answer_index,
      why: question.why,
      stem: question.stem,
      options: question.options,
      chosenIndex: attempt.chosen_index,
    });
  }

  const score = graded.filter((g) => g.correct).length;

  await recordIdeaTest({
    userId,
    ideaClientId: params.clientId,
    reviewClientId,
    testIndex,
    score,
    answers: graded.map((g) => ({ questionClientId: g.questionClientId, correct: g.correct })),
  });
  await clearIdeaAttempts(userId, reviewClientId);

  const now = Date.now();
  const summaries = await listIdeaSummaries(userId, now);

  const summary = summaries.find((i) => i.clientId === params.clientId) ?? null;
  // `summary` is what the shared test component reads (book exams answer in
  // the same shape); `idea` stays for the phone, which reads that name.
  return NextResponse.json({
    score,
    passed: score >= PASS_SCORE,
    passScore: PASS_SCORE,
    results: graded,
    now,
    idea: summary,
    summary,
  });
}

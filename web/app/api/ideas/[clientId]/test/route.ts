import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { getIdea, listIdeaQuestions, recordIdeaTest } from "@/lib/db";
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
 * Marks a finished test.
 *
 * Grading happens here rather than in the browser so the answer key never
 * reaches the page before the test is over, and so a wrong answer cannot be
 * quietly reported as a right one -- the schedule reads these rows, and a
 * flattering score would buy a longer gap on nothing.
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
  const submitted = Array.isArray(body?.answers) ? body.answers : null;
  const reviewClientId = typeof body?.reviewClientId === "string" ? body.reviewClientId : null;
  const testIndex = Number(body?.testIndex);

  if (!submitted || !reviewClientId || !Number.isInteger(testIndex) || testIndex < 1) {
    return NextResponse.json(
      { error: "answers, reviewClientId and testIndex are required" },
      { status: 400 },
    );
  }
  if (submitted.length !== QUESTIONS_PER_TEST) {
    return NextResponse.json(
      { error: `a test is ${QUESTIONS_PER_TEST} questions` },
      { status: 400 },
    );
  }

  const questions = await listIdeaQuestions(userId, params.clientId);
  const byId = new Map(questions.map((q) => [q.client_id, q]));

  const graded = [];
  for (const answer of submitted) {
    const question = byId.get(answer?.questionClientId);
    if (!question) {
      return NextResponse.json(
        { error: `unknown question ${answer?.questionClientId}` },
        { status: 400 },
      );
    }
    graded.push({
      questionClientId: question.client_id,
      correct: answer?.chosenIndex === question.answer_index,
      answerIndex: question.answer_index,
      why: question.why,
      stem: question.stem,
      options: question.options,
      chosenIndex: typeof answer?.chosenIndex === "number" ? answer.chosenIndex : -1,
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

  const now = Date.now();
  const summaries = await listIdeaSummaries(userId, now);

  return NextResponse.json({
    score,
    passed: score >= PASS_SCORE,
    passScore: PASS_SCORE,
    results: graded,
    now,
    idea: summaries.find((i) => i.clientId === params.clientId) ?? null,
  });
}

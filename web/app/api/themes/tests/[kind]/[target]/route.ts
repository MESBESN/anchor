import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { isTestKind, pickQuestions, testSummary, type TestKind } from "@/lib/themes";
import {
  listTargetAnswers,
  listTargetQuestions,
  listTargetTests,
  listThemeAttempts,
  recordThemeTest,
} from "@/lib/themesDb";
import { passScoreFor } from "@/lib/ideas";

export const dynamic = "force-dynamic";

type Params = { params: { kind: string; target: string } };

/**
 * A test attached to a step, book, chapter or video. The same three calls as
 * an idea's test and a book's exam, in the same shapes, so the one test screen
 * (components/ideas/IdeaTest.tsx) runs all of them. GET gives the questions
 * without their key.
 */
export async function GET(request: NextRequest, { params }: Params) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isTestKind(params.kind)) return NextResponse.json({ error: "No such test" }, { status: 404 });
  const kind: TestKind = params.kind;
  const [questions, tests, answers] = await Promise.all([
    listTargetQuestions(userId, kind, params.target),
    listTargetTests(userId, kind, params.target),
    listTargetAnswers(userId, params.target),
  ]);
  if (questions.length === 0) return NextResponse.json({ error: "No test here" }, { status: 404 });
  const summary = testSummary(kind, params.target, questions.length, tests, Date.now());
  if (summary.state !== "ready") {
    return NextResponse.json(
      { error: "This test is not open yet.", nextAvailableAt: summary.nextAvailableAt },
      { status: 409 },
    );
  }
  return NextResponse.json({
    testIndex: tests.length + 1,
    questions: pickQuestions(questions, answers, tests.length).map((q) => ({
      clientId: q.client_id,
      stem: q.stem,
      options: q.options,
    })),
  });
}

/** Files a sitting from what the server marked as it went. */
export async function POST(request: NextRequest, { params }: Params) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isTestKind(params.kind)) return NextResponse.json({ error: "No such test" }, { status: 404 });
  const kind: TestKind = params.kind;
  const body = await request.json().catch(() => null);
  const reviewClientId = typeof body?.reviewClientId === "string" ? body.reviewClientId : null;
  const testIndex = Number(body?.testIndex);
  if (!reviewClientId || !Number.isInteger(testIndex) || testIndex < 1) {
    return NextResponse.json({ error: "reviewClientId and testIndex are required" }, { status: 400 });
  }
  const [questions, attempts] = await Promise.all([
    listTargetQuestions(userId, kind, params.target),
    listThemeAttempts(userId, reviewClientId),
  ]);
  const byId = new Map(questions.map((q) => [q.client_id, q]));
  if (attempts.length === 0 || attempts.some((a) => !byId.has(a.question_client_id))) {
    return NextResponse.json({ error: "Nothing in this sitting to file" }, { status: 400 });
  }
  const graded = attempts.map((a) => {
    const q = byId.get(a.question_client_id)!;
    return {
      questionClientId: q.client_id,
      correct: a.correct,
      answerIndex: q.answer_index,
      why: q.why ?? "",
      stem: q.stem,
      options: q.options,
      chosenIndex: a.chosen_index,
    };
  });
  const score = graded.filter((g) => g.correct).length;
  const passScore = passScoreFor(graded.length);
  await recordThemeTest({
    userId,
    reviewClientId,
    roadmapClientId: questions[0].roadmap_client_id,
    kind,
    target: params.target,
    testIndex,
    score,
    questionCount: graded.length,
    answers: graded.map((g) => ({ questionClientId: g.questionClientId, correct: g.correct })),
  });
  const tests = await listTargetTests(userId, kind, params.target);
  const now = Date.now();
  return NextResponse.json({
    score,
    passed: score >= passScore,
    passScore,
    results: graded,
    now,
    summary: testSummary(kind, params.target, questions.length, tests, now),
  });
}

import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { getBook, getBookSession, listBookQuestions, recordBookAnswer } from "@/lib/db";
import { notOpenProblem } from "@/lib/books";

export const dynamic = "force-dynamic";

/**
 * Records one answer and returns what it was worth.
 *
 * The key never leaves the server until a choice has been made. The workout
 * sends questions with the answer index and the rationales stripped out, and
 * they come back only in this response, for the question just answered -- so
 * the page cannot leak the key into its own markup, and so the reader cannot
 * see the explanation before committing to a guess. Reading the rationale
 * first would make the whole check a recognition exercise.
 *
 * First write wins, matching how a rating is settled: the point of the record
 * is what you first believed, not what you knew after the explanation.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: { slug: string; ordinal: string } },
) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const ordinal = Number(params.ordinal);
  if (!Number.isInteger(ordinal) || ordinal < 1) {
    return NextResponse.json({ error: "Bad section" }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const questionClientId = body?.questionClientId;
  const chosenIndex = body?.chosenIndex;
  if (typeof questionClientId !== "string" || !Number.isInteger(chosenIndex)) {
    return NextResponse.json(
      { error: "questionClientId and chosenIndex are required" },
      { status: 400 },
    );
  }

  const book = await getBook(userId, params.slug);
  if (!book) return NextResponse.json({ error: "No such book" }, { status: 404 });
  const closed = notOpenProblem(book.status);
  if (closed) return NextResponse.json({ error: closed }, { status: 409 });

  const session = await getBookSession(userId, params.slug, ordinal);
  if (!session) {
    return NextResponse.json({ error: "This section has not been started" }, { status: 409 });
  }
  if (session.read_at === null) {
    return NextResponse.json(
      { error: "The questions come after the reading, and after the recall." },
      { status: 409 },
    );
  }

  const questions = await listBookQuestions(userId, params.slug, ordinal);
  const question = questions.find((q) => q.client_id === questionClientId);
  if (!question) return NextResponse.json({ error: "No such question" }, { status: 404 });
  if (chosenIndex < 0 || chosenIndex >= question.options.length) {
    return NextResponse.json({ error: "That is not one of the options" }, { status: 400 });
  }

  const correct = chosenIndex === question.answer_index;
  await recordBookAnswer({
    userId,
    clientId: crypto.randomUUID(),
    sessionClientId: session.client_id,
    questionClientId,
    chosenIndex,
    correct,
  });

  return NextResponse.json({
    correct,
    correctIndex: question.answer_index,
    rationales: question.rationales,
  });
}

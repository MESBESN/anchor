import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import {
  commitEntry,
  getBook,
  getBookSession,
  insertBookCommit,
  listBookCommits,
  insertHabit,
  insertHabitVersion,
  listBookSections,
} from "@/lib/db";
import { INITIAL_VERSION } from "@/lib/habits";
import { commitKindFor, commitProblem, commitSentence, isCommitKind, notOpenProblem, sectionMode } from "@/lib/books";

export const dynamic = "force-dynamic";

const toMode = (v: string | null) => (v === "practice" ? "practice" : v === "interpretive" ? "interpretive" : null);

/**
 * Turns a chapter's lesson into a habit: "When X, I Y". Optional, offered on
 * the done screen, at most one per chapter. It used to be the step every
 * chapter ended on, which made a habit per chapter -- far more than a habit
 * list can hold, and most of them were never meant to be kept.
 *
 * A habit is created carrying the entry's client_id, so a book's page shows
 * what it changed, and the entry gets the if-then it became.
 *
 * The commitment's kind follows the section's mode rather than the reader's
 * choice: a practice section asks for an Act, an interpretive one for a
 * Notice. Letting the reader pick would let every hard section become a
 * reframe.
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

  const book = await getBook(userId, params.slug);
  if (!book) return NextResponse.json({ error: "No such book" }, { status: 404 });
  const closed = notOpenProblem(book.status);
  if (closed) return NextResponse.json({ error: closed }, { status: 409 });

  const session = await getBookSession(userId, params.slug, ordinal);
  if (!session) {
    return NextResponse.json({ error: "This section has not been started" }, { status: 409 });
  }
  if (!session.entry_client_id) {
    return NextResponse.json({ error: "Write the lesson first: the habit is made from it." }, { status: 409 });
  }
  const already = (await listBookCommits(userId, params.slug)).some((c) => c.session_client_id === session.client_id);
  if (already) {
    return NextResponse.json({ error: "This chapter already has its habit." }, { status: 409 });
  }

  const sections = await listBookSections(userId, params.slug);
  const section = sections.find((s) => s.ordinal === ordinal);
  const mode = sectionMode(
    { mode: book.mode === "practice" ? "practice" : "interpretive" },
    { mode: section ? toMode(section.mode) : null },
  );
  const kind = commitKindFor(mode);

  const body = await request.json().catch(() => null);
  const cue = typeof body?.cue === "string" ? body.cue.trim() : "";
  const response = typeof body?.response === "string" ? body.response.trim() : "";
  const anchor = typeof body?.anchor === "string" ? body.anchor.trim() : "";

  if (body?.kind !== undefined && (!isCommitKind(body.kind) || body.kind !== kind)) {
    return NextResponse.json(
      { error: `This section asks for ${kind === "act" ? "an Act" : "a Notice"} commitment.` },
      { status: 400 },
    );
  }

  const problem = commitProblem({ kind, cue, response, anchor });
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  const title = commitSentence({ kind, cue, response });

  // The commitment is claimed first, under an id that belongs to this
  // session, so a second press (or a retry after a failure part-way) finds
  // the same row and carries on with the same habit instead of making
  // another. Every write after it is keyed the same way and is a no-op when
  // repeated.
  const record = await insertBookCommit({
    userId,
    clientId: `${session.client_id}:commit`,
    bookClientId: params.slug,
    sectionOrdinal: ordinal,
    sessionClientId: session.client_id,
    kind,
    cue,
    response,
    anchor,
    habitClientId: crypto.randomUUID(),
  });
  const habitClientId = record.habit_client_id as string;

  const habit = await insertHabit({
    userId,
    clientId: habitClientId,
    entryClientId: session.entry_client_id,
  });
  await insertHabitVersion({
    userId,
    clientId: `${habitClientId}:0.0.0`,
    habitClientId,
    ...INITIAL_VERSION,
    title: commitSentence({ kind: record.kind === "notice" ? "notice" : "act", cue: record.cue, response: record.response }),
    note: record.anchor ? `Rides on: ${record.anchor}` : null,
  });

  // The lesson is already in the queue; this attaches the if-then it became.
  await commitEntry({
    userId,
    clientId: session.entry_client_id,
    precedent: null,
    cue: record.cue,
    response: record.response,
  });

  return NextResponse.json({ commit: record, habit, title }, { status: 201 });
}

import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import {
  commitEntry,
  completeBookSession,
  getBook,
  getBookSession,
  insertBookCommit,
  insertHabit,
  insertHabitVersion,
  listBookSections,
} from "@/lib/db";
import { INITIAL_VERSION } from "@/lib/habits";
import { commitKindFor, commitProblem, commitSentence, isCommitKind, notOpenProblem, sectionMode } from "@/lib/books";

export const dynamic = "force-dynamic";

const toMode = (v: string | null) => (v === "practice" ? "practice" : v === "interpretive" ? "interpretive" : null);

/**
 * The step that makes a book do something.
 *
 * Three things happen together, and they are the reason this feature is not a
 * reading log:
 *
 *   1. The entry is committed. A borrowed lesson needs a precedent and an
 *      if-then before it joins the review queue, and this is where they arrive.
 *      From here the existing schedule takes over: the lesson circles at rung 4
 *      until a review reports that the situation came up and it met it.
 *   2. A habit is created, carrying the entry's client_id. The book did not
 *      just get read; it changed the habit list, and the link is what lets a
 *      book's page show what it caused.
 *   3. The session is finished. A section is complete only once it has a
 *      commitment -- an optional last step is the step everyone skips.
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
  if (session.completed_at) {
    return NextResponse.json({ error: "This section is already committed." }, { status: 409 });
  }
  if (!session.entry_client_id) {
    return NextResponse.json(
      { error: "Extract the lesson first: the commitment is what puts it in the queue." },
      { status: 409 },
    );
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
  const precedent = typeof body?.precedent === "string" ? body.precedent.trim() : "";

  if (body?.kind !== undefined && (!isCommitKind(body.kind) || body.kind !== kind)) {
    return NextResponse.json(
      { error: `This section asks for ${kind === "act" ? "an Act" : "a Notice"} commitment.` },
      { status: 400 },
    );
  }

  const problem = commitProblem({ kind, cue, response, anchor });
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  // The precedent is the existing ceremony's third field: the time this nearly
  // happened to you. It is what a borrowed lesson has instead of an episode.
  if (!precedent) {
    return NextResponse.json(
      { error: "Name a time this nearly happened to you. Without one it stays a sentence." },
      { status: 400 },
    );
  }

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

  await commitEntry({
    userId,
    clientId: session.entry_client_id,
    precedent,
    cue: record.cue,
    response: record.response,
  });

  await completeBookSession(userId, session.client_id);

  return NextResponse.json({ commit: record, habit, title }, { status: 201 });
}

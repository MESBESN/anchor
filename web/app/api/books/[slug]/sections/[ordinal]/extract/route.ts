import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { notOpenProblem } from "@/lib/books";
import {
  completeBookSession,
  getBook,
  getBookSession,
  insertEntry,
  listBookSections,
  setSessionEntry,
} from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * The chapter's last move: the one lesson it left, written from memory, and
 * an optional quote. Saving it finishes the chapter.
 *
 * The lesson goes straight into the review queue. Its source is "learned" --
 * a book lesson is a borrowed lesson by definition -- so the queue's rule for
 * borrowed lessons still holds it at its rung until a review says it fired in
 * life. It used to wait as a candidate until a commitment put it in; with the
 * habit now optional, that would leave most lessons never reviewed, and the
 * spaced recall is the point.
 *
 * source_note names the book and section, so the harvest on a book's page and
 * the entry in the journal are the same row seen from two directions.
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

  const body = await request.json().catch(() => null);
  const lesson = typeof body?.lesson === "string" ? body.lesson.trim() : "";
  const quote = typeof body?.quote === "string" ? body.quote.trim() : "";
  if (!lesson) return NextResponse.json({ error: "Write the lesson in one line." }, { status: 400 });

  const session = await getBookSession(userId, params.slug, ordinal);
  if (!session) {
    return NextResponse.json({ error: "This section has not been started" }, { status: 409 });
  }
  if (session.read_at === null) {
    return NextResponse.json({ error: "Read the section first." }, { status: 409 });
  }
  if (session.entry_client_id) {
    return NextResponse.json(
      { error: "This section has already produced its lesson." },
      { status: 409 },
    );
  }

  const sections = await listBookSections(userId, params.slug);
  const section = sections.find((s) => s.ordinal === ordinal);
  const where = section
    ? [section.label, section.title].filter(Boolean).join(" ")
    : `section ${ordinal}`;

  // Named by its session, so two saves racing each other write one entry.
  const entry = await insertEntry({
    userId,
    clientId: `${session.client_id}:lesson`,
    lesson,
    // Every entry has a quote, the face it is reviewed from. Without one the
    // lesson is its own.
    quote: quote || lesson,
    // The quote's author is the book's, unless the reader names someone the
    // book was itself quoting.
    author: typeof body?.author === "string" && body.author.trim() ? body.author.trim() : book.author,
    origin: "web",
    source: "learned",
    sourceNote: `${book.title} — ${where}`,
    committedAt: new Date().toISOString(),
  });

  await setSessionEntry(userId, session.client_id, entry.client_id);
  await completeBookSession(userId, session.client_id);
  return NextResponse.json({ entry }, { status: 201 });
}

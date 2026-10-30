import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { notOpenProblem } from "@/lib/books";
import {
  getBook,
  getBookSession,
  insertEntry,
  listBookSections,
  setSessionEntry,
} from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Turns a section into an entry: the one lesson it left, and the quote that
 * carries it.
 *
 * The entry is a candidate, not a committed one. Its source is "learned" --
 * a book lesson is a borrowed lesson by definition, a sentence you agree with
 * rather than a mistake you paid for -- and the existing rule for borrowed
 * lessons applies unchanged: it joins the review queue only once it has a
 * precedent and an if-then, which is exactly what the commit step supplies.
 * Nothing new was needed here; the pile already worked this way.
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
  if (!lesson) return NextResponse.json({ error: "A lesson is required." }, { status: 400 });
  if (!quote) {
    return NextResponse.json(
      { error: "A quote is required: it is the cue you will be recalling the lesson from." },
      { status: 400 },
    );
  }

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

  const entry = await insertEntry({
    userId,
    clientId: body?.clientId ?? crypto.randomUUID(),
    lesson,
    quote,
    // The quote's author is the book's, unless the reader names someone the
    // book was itself quoting.
    author: typeof body?.author === "string" && body.author.trim() ? body.author.trim() : book.author,
    origin: "web",
    source: "learned",
    sourceNote: `${book.title} — ${where}`,
    // Captured, not committed. The commit step is what puts it in the queue.
    committedAt: null,
  });

  await setSessionEntry(userId, session.client_id, entry.client_id);
  return NextResponse.json({ entry }, { status: 201 });
}

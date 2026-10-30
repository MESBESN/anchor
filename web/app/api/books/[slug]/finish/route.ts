import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { getBook, insertBookCompletion, setBookStatus } from "@/lib/db";
import { getBookDetail, listBookSummaries } from "@/lib/bookState";
import { suggestNext } from "@/lib/books";

export const dynamic = "force-dynamic";

/**
 * Closes a book and asks what is next.
 *
 * Finishing is refused while sections remain, because the closing screen
 * reports what the book left behind and a half-read book has not left it yet.
 * The way out of a book you do not want to continue is set_aside, which keeps
 * the progress and makes no claim.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: { slug: string } },
) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const book = await getBook(userId, params.slug);
  if (!book) return NextResponse.json({ error: "No such book" }, { status: 404 });
  // Only the open book can close, and only once: finishing an unread book,
  // or the same book twice, would count a book that was never read.
  if (book.status === "finished") {
    return NextResponse.json({ error: "This book is already finished." }, { status: 409 });
  }
  if (book.status !== "reading") {
    return NextResponse.json({ error: "Start this book before finishing it." }, { status: 409 });
  }

  const detail = await getBookDetail(userId, params.slug);
  if (!detail) return NextResponse.json({ error: "No such book" }, { status: 404 });

  // A book whose contents are not in Anchor yet has nothing to have finished.
  if (book.pending_contents || detail.book.sectionCount === 0) {
    return NextResponse.json({ error: "This book's sections are not in Anchor yet." }, { status: 409 });
  }

  if (detail.nextOrdinal !== null) {
    const left = detail.book.sectionCount - detail.book.completedCount;
    return NextResponse.json(
      {
        error: `${left} ${left === 1 ? "section" : "sections"} still to go. Set the book aside instead if you are stopping here.`,
        nextOrdinal: detail.nextOrdinal,
      },
      { status: 409 },
    );
  }

  const body = await request.json().catch(() => null);
  const closingNote = typeof body?.closingNote === "string" ? body.closingNote.trim() : "";

  await insertBookCompletion({
    userId,
    // One completion per book, named by it, so a repeated request adds nothing.
    clientId: `${params.slug}:finished`,
    bookClientId: params.slug,
    closingNote,
  });
  await setBookStatus({ userId, slug: params.slug, status: "finished" });

  // What the book actually left behind, and the shelf to pick from next.
  const summaries = await listBookSummaries(userId);
  return NextResponse.json({
    finished: detail.book,
    lessons: detail.harvest.length,
    fired: detail.firedCount,
    accuracy: detail.accuracy,
    commits: detail.commits.length,
    next: suggestNext(
      summaries.map((b) => ({
        slug: b.slug,
        number: b.number,
        level: b.level,
        status: b.status,
        pendingContents: b.pendingContents,
        title: b.title,
        author: b.author,
      })),
    ).slice(0, 6),
  });
}

import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { activeBookRow, getBook, setBookStatus } from "@/lib/db";
import { isBookStatus } from "@/lib/books";

export const dynamic = "force-dynamic";

/**
 * Moves a book between unread, reading, finished and set_aside.
 *
 * One book is read at a time, and that rule is enforced here rather than in
 * the shelf's markup: a second "reading" is refused with the name of the book
 * already open, so the choice you are actually being asked to make -- finish
 * this one, or set it aside -- is the one the error states. Two open books is
 * the failure mode this whole feature is arranged against; two ideas is zero
 * ideas.
 *
 * Setting aside is deliberately not the same as finishing. A book abandoned at
 * chapter four has not been read, and letting it take the finishing screen
 * would make that screen a lie -- and finishing is the only way to switch
 * books if set_aside does not exist, so its absence would force the lie.
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: { slug: string } },
) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const book = await getBook(userId, params.slug);
  if (!book) return NextResponse.json({ error: "No such book" }, { status: 404 });

  const body = await request.json().catch(() => null);
  const status = body?.status;
  // Only opening and setting aside happen here. Finishing has its own route,
  // which checks every section is done and records the completion; letting
  // "finished" through here skipped both. Nothing goes back to unread.
  if (!isBookStatus(status) || (status !== "reading" && status !== "set_aside")) {
    return NextResponse.json({ error: "status must be reading or set_aside" }, { status: 400 });
  }
  if (book.status === "finished") {
    return NextResponse.json({ error: "This book is finished." }, { status: 409 });
  }
  if (status === "set_aside" && book.status !== "reading") {
    return NextResponse.json({ error: "Only the book you are reading can be set aside." }, { status: 409 });
  }

  if (status === "reading") {
    if (book.pending_contents) {
      return NextResponse.json(
        {
          error:
            "This book's contents have not been verified yet, so its sections are not in Anchor.",
        },
        { status: 409 },
      );
    }
    const active = await activeBookRow(userId);
    if (active && active.client_id !== params.slug) {
      return NextResponse.json(
        {
          error: `You are already reading ${active.title}. Finish it or set it aside first.`,
          activeSlug: active.client_id,
          activeTitle: active.title,
        },
        { status: 409 },
      );
    }
  }

  const updated = await setBookStatus({ userId, slug: params.slug, status });
  return NextResponse.json({ book: updated });
}

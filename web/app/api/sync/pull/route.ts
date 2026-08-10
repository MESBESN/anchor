import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import {
  entriesAfterSeq,
  habitCompletionsAfterSeq,
  habitVersionsAfterSeq,
  habitsAfterSeq,
  reviewsAfterSeq,
} from "@/lib/db";

// The phone sends the highest seq it has seen per table and gets back
// everything newer. seq is assigned by the database on insert and never
// changes, so nothing can slip behind the cursor the way it could when this
// paged on created_at — an entry authored last week but pushed today used to
// land before the cursor and stay invisible forever.
//
// Tombstoned rows are returned like any other, because a client that never
// hears about a deletion will keep re-pushing the record it thinks is alive.
export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cursor = (name: string): number => {
    const raw = Number(request.nextUrl.searchParams.get(name));
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  };

  const [entries, reviews, habits, habitVersions, habitCompletions] = await Promise.all([
    entriesAfterSeq(userId, cursor("entriesSeq")),
    reviewsAfterSeq(userId, cursor("reviewsSeq")),
    habitsAfterSeq(userId, cursor("habitsSeq")),
    habitVersionsAfterSeq(userId, cursor("habitVersionsSeq")),
    habitCompletionsAfterSeq(userId, cursor("habitCompletionsSeq")),
  ]);

  const maxSeq = (rows: { seq: number }[], fallback: number) =>
    rows.length > 0 ? Number(rows[rows.length - 1].seq) : fallback;

  return NextResponse.json({
    entries,
    reviews,
    habits,
    habitVersions,
    habitCompletions,
    cursors: {
      entriesSeq: maxSeq(entries, cursor("entriesSeq")),
      reviewsSeq: maxSeq(reviews, cursor("reviewsSeq")),
      habitsSeq: maxSeq(habits, cursor("habitsSeq")),
      habitVersionsSeq: maxSeq(habitVersions, cursor("habitVersionsSeq")),
      habitCompletionsSeq: maxSeq(habitCompletions, cursor("habitCompletionsSeq")),
    },
    syncedAt: new Date().toISOString(),
  });
}

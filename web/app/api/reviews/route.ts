import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { clearPendingReview, getPendingReview, insertReview } from "@/lib/db";

// Rating from the website. The server records the rating and forgets that
// anything was pending; it does not work out what comes next. The phone pulls
// this review on its next sync, folds it into the queue, and decides what is
// due — there is still exactly one scheduler.
export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const rating = Number(body?.rating);
  if (![1, 2, 3].includes(rating)) {
    return NextResponse.json({ error: "Rating must be 1, 2, or 3." }, { status: 400 });
  }

  // You can only rate what the phone said was pending. That is what keeps the
  // one-lesson-at-a-time rule true on this surface too, instead of the website
  // quietly becoming a place to rate anything you like.
  const pending = await getPendingReview(userId);
  if (!pending?.entry_client_id) {
    return NextResponse.json({ error: "Nothing is waiting to be rated." }, { status: 409 });
  }
  if (body?.entryClientId && body.entryClientId !== pending.entry_client_id) {
    return NextResponse.json({ error: "That lesson is no longer the one waiting." }, { status: 409 });
  }

  const review = await insertReview({
    userId,
    clientId: crypto.randomUUID(),
    entryClientId: pending.entry_client_id,
    appearanceIndex: pending.appearance_index ?? 1,
    rating,
    origin: "web",
  });

  // A null review means this appearance was already rated elsewhere — the
  // phone got there first. The appearance is rated either way, so this is a
  // success, not a conflict to show the reader.
  await clearPendingReview(userId);

  return NextResponse.json({ ok: true, recorded: review !== null });
}

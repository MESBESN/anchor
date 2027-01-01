import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { clearPendingReview, getEntry, getPendingReview, setPendingReview } from "@/lib/db";
import { notifyReviewReady } from "@/lib/push";

// The phone calls this when its queue promotes an entry, and again when that
// entry has been rated. The server only records what it is told: it never
// works out for itself what is due, so there is exactly one implementation of
// the schedule and no chance of the two drifting apart.
export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const writtenOn = body?.writtenOn ?? "earlier";
  const entryClientId = typeof body?.entryClientId === "string" ? body.entryClientId : null;
  const appearanceIndex = Number.isFinite(body?.appearanceIndex) ? body.appearanceIndex : null;
  const unlocksAt = typeof body?.unlocksAt === "string" ? body.unlocksAt : null;

  // No entry means the queue just went empty — the pending one was rated, and
  // nothing has unlocked yet. The website should show the wait, not a stale
  // review it would let you rate twice.
  if (!entryClientId) {
    await clearPendingReview(userId);
    if (unlocksAt) {
      await setPendingReview({
        userId,
        entryClientId: null,
        appearanceIndex: null,
        writtenOn: null,
        unlocksAt,
      });
    }
    return NextResponse.json({ ok: true, pending: false });
  }

  const delivering = body?.notify !== false;
  await setPendingReview({
    userId,
    entryClientId,
    appearanceIndex,
    writtenOn,
    unlocksAt,
    // Restating what is already pending is not a delivery, so it must not
    // restart the hour — otherwise opening the app would push the next review
    // further away every time.
    notified: delivering,
  });

  // Only push a notification when this is a newly promoted entry, not on the
  // bookkeeping calls — the whole point of the queue is that you are told
  // once, about one thing.
  if (delivering) {
    const entry = await getEntry(userId, entryClientId).catch(() => null);
    await notifyReviewReady(userId, writtenOn, entry?.photo_path ?? null);
  }

  return NextResponse.json({ ok: true, pending: true });
}

export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ pending: await getPendingReview(userId) });
}

import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { clearPendingReview, getPendingReview, insertReview, listReviews, retireFromWeb } from "@/lib/db";
import { deriveQueue } from "@/lib/queue";
import { MAX_APPEARANCES } from "@/lib/schedule";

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

  // You can only rate whatever is actually at the head of the queue — the
  // phone's announcement if there is one, otherwise the same head derived from
  // the log. That is what keeps one-lesson-at-a-time true here too, instead of
  // the website quietly becoming a place to rate anything you like.
  const pending = await getPendingReview(userId);
  let entryClientId = pending?.entry_client_id ?? null;
  let appearanceIndex = pending?.appearance_index ?? null;

  if (!entryClientId) {
    const derived = await deriveQueue(userId);
    if (derived.waiting) {
      return NextResponse.json(
        { error: "The next lesson has not unlocked yet." },
        { status: 409 },
      );
    }
    entryClientId = derived.entry?.client_id ?? null;
    appearanceIndex = derived.appearanceIndex;
  }

  if (!entryClientId) {
    return NextResponse.json({ error: "Nothing is waiting to be rated." }, { status: 409 });
  }
  if (body?.entryClientId && body.entryClientId !== entryClientId) {
    return NextResponse.json({ error: "That lesson is no longer the one waiting." }, { status: 409 });
  }

  // Only an explicit true is evidence. "The situation never came up" and "you
  // were not asked" are both absence, and collapsing either into a false would
  // make a lesson look like it had failed a test it was never given.
  const fired = body?.fired === true ? true : body?.fired === false ? false : null;

  const review = await insertReview({
    userId,
    clientId: crypto.randomUUID(),
    entryClientId,
    appearanceIndex: appearanceIndex ?? 1,
    rating,
    fired,
    origin: "web",
  });

  // A null review means this appearance was already rated elsewhere — the
  // phone got there first. The appearance is rated either way, so this is a
  // success, not a conflict to show the reader.
  await clearPendingReview(userId);

  // The final appearance rated here gets its ritual here. If the phone got
  // there first, the ritual is the phone's.
  const retiring = review !== null && (appearanceIndex ?? 1) >= MAX_APPEARANCES;
  return NextResponse.json({ ok: true, recorded: review !== null, retiring });
}

// The ritual's "Let it rest": retires the entry with its last word. Only for a
// lesson whose final appearance has actually been rated.
export async function PATCH(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  const entryClientId = typeof body?.entryClientId === "string" ? body.entryClientId : "";
  const note = typeof body?.note === "string" ? body.note.trim().slice(0, 4000) : "";

  const reviews = await listReviews(userId);
  const finished = reviews.some(
    (r) => r.entry_client_id === entryClientId && r.appearance_index >= MAX_APPEARANCES,
  );
  if (!finished) {
    return NextResponse.json({ error: "That lesson has not had its last appearance." }, { status: 409 });
  }
  await retireFromWeb({ userId, clientId: entryClientId, note: note || null });
  return NextResponse.json({ ok: true });
}

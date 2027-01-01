import { NextRequest, NextResponse } from "next/server";
import { getPendingReview, listUserIds, recordStatus, setPendingReview } from "@/lib/db";
import { deriveQueue } from "@/lib/queue";
import { notifyReviewReady } from "@/lib/push";

export const dynamic = "force-dynamic";

/**
 * Promotes whatever is due and sends the reminder. Run once a day by Vercel
 * Cron (vercel.json); daily is the most the Hobby plan allows.
 *
 * Until now the only thing that could announce a review was the phone, which
 * meant no phone, no notification — the reminder depended on a device being
 * awake to send it. This makes the schedule move on its own.
 *
 * It is careful about one thing above all: it never announces twice. If an
 * entry is already pending, nothing is sent, so running it more often cannot turn
 * into a queue of reminders for the same lesson. That is the rule the whole
 * app is built around — one lesson in front of you, nothing stacking up while
 * you are away — and a cron job is exactly the thing that would break it.
 *
 * Vercel sends CRON_SECRET as a Bearer token on its own runs. That token is
 * the only proof accepted: a header such as x-vercel-cron can be typed by
 * anyone. Without the variable the route stays open, so reminders keep working
 * on a site that has not set it.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userIds = await listUserIds();
  const promoted: { userId: number; entryClientId: string }[] = [];

  for (const userId of userIds) {
    await recordStatus(userId, "cron", {});
    const pending = await getPendingReview(userId);
    if (pending?.entry_client_id) continue;

    const derived = await deriveQueue(userId);
    if (derived.waiting || !derived.entry) continue;

    const writtenOn = formatWrittenOn(derived.entry.created_at);
    await setPendingReview({
      userId,
      entryClientId: derived.entry.client_id,
      appearanceIndex: derived.appearanceIndex,
      writtenOn,
      unlocksAt: null,
      // A reminder is about to go out, so the hour starts now.
      notified: true,
    });

    // The reminder deliberately carries only the date. Seeing the quote in a
    // notification would spend the recall that the review is for.
    await notifyReviewReady(userId, writtenOn, derived.entry.photo_path ?? null).catch(() => {});
    promoted.push({ userId, entryClientId: derived.entry.client_id });
  }

  return NextResponse.json({ ok: true, promoted: promoted.length });
}

function formatWrittenOn(value: unknown): string {
  const date = value instanceof Date ? value : new Date(String(value));
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

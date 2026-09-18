import { NextRequest, NextResponse } from "next/server";
import { getPendingReview, listUserIds, recordStatus, setPendingReview } from "@/lib/db";
import { deriveQueue } from "@/lib/queue";
import { notifyReviewReady } from "@/lib/push";

export const dynamic = "force-dynamic";

/**
 * Promotes whatever is due and sends the reminder. Run hourly by Vercel Cron.
 *
 * Until now the only thing that could announce a review was the phone, which
 * meant no phone, no notification — the reminder depended on a device being
 * awake to send it. This makes the schedule move on its own.
 *
 * It is careful about one thing above all: it never announces twice. If an
 * entry is already pending, nothing is sent, so a run every hour cannot turn
 * into a queue of reminders for the same lesson. That is the rule the whole
 * app is built around — one lesson in front of you, nothing stacking up while
 * you are away — and a cron job is exactly the thing that would break it.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const authorized =
    !secret ||
    request.headers.get("authorization") === `Bearer ${secret}` ||
    // Vercel signs its own cron invocations with this header.
    request.headers.get("x-vercel-cron") !== null;

  if (!authorized) {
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
    await notifyReviewReady(userId, writtenOn).catch(() => {});
    promoted.push({ userId, entryClientId: derived.entry.client_id });
  }

  return NextResponse.json({ ok: true, promoted: promoted.length });
}

function formatWrittenOn(value: unknown): string {
  const date = value instanceof Date ? value : new Date(String(value));
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

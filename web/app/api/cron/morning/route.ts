import { NextRequest, NextResponse } from "next/server";
import { calendarSlotsBetween, claimCalendarMorning, listCalendarMorning, pushSubscriptionsForUser } from "@/lib/db";
import { isTimeZone, localNow, morningDue, morningSummary } from "@/lib/calendar";
import { notifyMorningSummary } from "@/lib/push";

export const dynamic = "force-dynamic";

/**
 * The calendar's morning summary: one push a morning with today's planned
 * hours, in each account's own timezone. A day with nothing planned sends
 * nothing. Safe to run as often as wanted (Vercel's daily cron, or an hourly
 * pinger for an exact time): each account gets at most one a local day.
 *
 * Same proof as the other crons: CRON_SECRET as a Bearer token when it is set.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  let sent = 0;
  for (const row of await listCalendarMorning()) {
    const local = localNow(now, isTimeZone(row.time_zone) ? row.time_zone : "UTC");
    if (!morningDue({ enabled: row.enabled, minute: Number(row.minute), lastSentOn: row.last_sent_on }, local)) continue;
    // No browser to send to: nothing to claim, so allowing notifications later today still works.
    if ((await pushSubscriptionsForUser(row.user_id)).length === 0) continue;
    const summary = morningSummary(await calendarSlotsBetween(row.user_id, local.date, local.date));
    if (!summary) continue;
    if (!(await claimCalendarMorning(row.user_id, local.date))) continue;
    sent += await notifyMorningSummary(row.user_id, summary.title, summary.body).catch(() => 0);
  }
  return NextResponse.json({ ok: true, sent });
}

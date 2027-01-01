import { NextRequest, NextResponse } from "next/server";
import { sendRoutineReminders } from "@/lib/routineReminders";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Routine reminders by browser push. Each routine rings once a day at its
 * reminder time (in the time zone of the device that last saved it), with
 * the steps left, and not at all once it is done. The phone rings on its
 * own alarm; this is for the browsers you allowed.
 *
 * Needs to run about every 15 minutes, more often than Vercel's Hobby cron
 * allows, so .github/workflows/routine-reminders.yml calls it. CRON_SECRET
 * guards it (sent as a Bearer token).
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await sendRoutineReminders());
}

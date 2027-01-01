import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { getCalendarMorning, saveCalendarMorning } from "@/lib/db";
import { isMorningMinute, isTimeZone } from "@/lib/calendar";

export const dynamic = "force-dynamic";

/** The morning summary's setting: on or off, and the local time it goes out. */
export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const row = await getCalendarMorning(userId);
  return NextResponse.json({ enabled: row.enabled, minute: Number(row.minute), timeZone: row.time_zone });
}

export async function PUT(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body.enabled !== "boolean" || !isMorningMinute(body.minute) || !isTimeZone(body.timeZone)) {
    return NextResponse.json({ error: "That setting does not parse." }, { status: 400 });
  }
  await saveCalendarMorning(userId, { enabled: body.enabled, minute: body.minute, timeZone: body.timeZone });
  return NextResponse.json({ ok: true });
}

import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { notifyReviewReady } from "@/lib/push";

// The phone's hourly ReviewAlarm calls this (when online) right after it
// determines a lesson is due, so the same reminder shows up as a web push.
export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const writtenOn = body?.writtenOn ?? "earlier";

  await notifyReviewReady(userId, writtenOn);
  return NextResponse.json({ ok: true });
}

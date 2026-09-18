import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { recordStatus } from "@/lib/db";

/**
 * The phone's own view of its notifications, sent on every sync: whether it
 * is allowed to notify, whether exact alarms are allowed, when its alarms are
 * next set, and when the hourly check last ran. Only the phone knows these,
 * and the admin page needs them to say whether anything is broken.
 */
export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) || JSON.stringify(body).length > 4000) {
    return NextResponse.json({ error: "Expected a small JSON object" }, { status: 400 });
  }
  await recordStatus(userId, "phone", body);
  return NextResponse.json({ ok: true });
}

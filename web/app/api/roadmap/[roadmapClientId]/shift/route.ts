import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { shiftRoadmapDeadlines } from "@/lib/db";
import { isValidLocalDate } from "@/lib/work";

export const dynamic = "force-dynamic";

/**
 * Falling behind is planned for rather than punished: every deadline that has
 * not passed yet moves by the same number of days. The original date stays on
 * each category, so the delay is on the record rather than hidden.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: { roadmapClientId: string } },
) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const days = Number(body?.days);
  if (!Number.isInteger(days) || days === 0 || Math.abs(days) > 365) {
    return NextResponse.json({ error: "days must be a whole number between -365 and 365" }, { status: 400 });
  }
  if (!isValidLocalDate(body?.today)) {
    return NextResponse.json({ error: "today must be a YYYY-MM-DD date" }, { status: 400 });
  }

  const result = await shiftRoadmapDeadlines({
    userId,
    roadmapClientId: params.roadmapClientId,
    days,
    today: body.today,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 409 });
  return NextResponse.json({ ok: true, shifted: result.shifted });
}

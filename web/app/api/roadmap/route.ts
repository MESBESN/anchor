import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { loadRoadmaps } from "@/lib/db";
import { buildRoadmapViews } from "@/lib/roadmap";
import { isValidLocalDate } from "@/lib/work";

export const dynamic = "force-dynamic";

/**
 * Every roadmap with its steps worked out: which are unlocked, estimates, pace.
 * The browser sends its own date, because whether a deadline has passed is a
 * question about where you are standing.
 */
export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const today = request.nextUrl.searchParams.get("today");
  if (!isValidLocalDate(today)) {
    return NextResponse.json({ error: "today must be a YYYY-MM-DD date" }, { status: 400 });
  }

  const data = await loadRoadmaps(userId);
  return NextResponse.json({ roadmaps: buildRoadmapViews(data, today) });
}

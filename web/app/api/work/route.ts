import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { listProjects, listWorkGoals, listWorkNotes } from "@/lib/db";
import { earliestVisibleDay, isValidLocalDate, localDateString } from "@/lib/work";

// Everything the Work section needs, in one request. The two tabs read the
// same goals and the same notes, so fetching them separately would only buy a
// flicker when you switch between them.
export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // The client tells the server what day it is on: "today" is a property of
  // where you are standing, not of the server's clock.
  const dateParam = request.nextUrl.searchParams.get("date");
  const today = isValidLocalDate(dateParam) ? dateParam : localDateString();

  const [projects, goals, notes] = await Promise.all([
    listProjects(userId),
    listWorkGoals(userId),
    // One day either side of the visible window: yesterday's note supplies the
    // lines addressed to today, and today's supplies tomorrow's.
    listWorkNotes({ userId, from: earliestVisibleDay(today), to: today }),
  ]);

  return NextResponse.json({ today, projects, goals, notes });
}

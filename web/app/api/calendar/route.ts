import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { calendarSlotsBetween, listProjects, noteCalendarTimeZone, listWorkGoals, loadRoadmaps, timedHabits, upsertCalendarSlot } from "@/lib/db";
import { isTimeZone, readSlot, weekDays, weekGoals, weekRoadmap, weekStart } from "@/lib/calendar";
import { buildRoadmapViews } from "@/lib/roadmap";
import { isValidLocalDate } from "@/lib/work";

export const dynamic = "force-dynamic";

/**
 * One week of the calendar and everything else that week holds: the hours you
 * wrote, the habits that have a time, the week's Work goals and where the
 * roadmaps stand. The browser sends its own today, and the week to show.
 */
export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const params = request.nextUrl.searchParams;
  const today = params.get("today");
  if (!isValidLocalDate(today)) {
    return NextResponse.json({ error: "today must be a YYYY-MM-DD date" }, { status: 400 });
  }
  // The morning summary goes out in the browser's timezone; noted here so it is right without a visit to Settings.
  const tz = params.get("tz");
  if (isTimeZone(tz)) await noteCalendarTimeZone(userId, tz).catch(() => {});
  const week = params.get("week");
  const friday = weekStart(isValidLocalDate(week) ? week : today);
  const days = weekDays(friday);

  const [slots, habits, projects, goals, roadmaps] = await Promise.all([
    calendarSlotsBetween(userId, days[0], days[6]),
    timedHabits(userId),
    listProjects(userId),
    listWorkGoals(userId),
    loadRoadmaps(userId),
  ]);

  return NextResponse.json({
    friday,
    days,
    slots,
    habits,
    work: weekGoals(projects, goals, friday),
    roadmap: weekRoadmap(buildRoadmapViews(roadmaps, today), friday),
  });
}

/** One slot written. The server stamps the time, as Money does for the website's own edits. */
export async function PUT(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const slot = body ? readSlot(body, new Date().toISOString()) : null;
  if (!slot) return NextResponse.json({ error: "That slot does not parse." }, { status: 400 });

  await upsertCalendarSlot({ userId, ...slot });
  return NextResponse.json({ ok: true, slot });
}

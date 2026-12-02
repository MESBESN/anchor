import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { allJarGoals, ensureJarTables, getJarStart, insertJarWeeks, listJarWeeks, startJar, upsertJarGoal } from "@/lib/db";
import { readGoal } from "@/lib/jar";

// The phone's Jar sync: what it changed goes up, and the whole Jar comes back.
// It is a handful of rows, so there are no cursors: the reply is everything,
// removals included, plus the prices the watcher found. Goals settle by the
// newer edit; a week's limit and the start day by the first and the earliest.
export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await ensureJarTables();
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Bad request" }, { status: 400 });

  const goals = Array.isArray(body.goals) ? body.goals.slice(0, 50) : [];
  for (const raw of goals) {
    const goal = readGoal(raw ?? {});
    if (goal) await upsertJarGoal({ userId, ...goal });
  }
  const weeks = (Array.isArray(body.weeks) ? body.weeks : []).filter(
    (w: { weekStart?: unknown; limitMinor?: unknown }) =>
      typeof w?.weekStart === "string" && /^\d{4}-\d{2}-\d{2}$/.test(w.weekStart) && Number.isInteger(w.limitMinor) && (w.limitMinor as number) >= 0,
  );
  await insertJarWeeks(userId, weeks.slice(0, 200));
  if (typeof body.start === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.start)) await startJar(userId, body.start);

  const [all, limits, start] = await Promise.all([allJarGoals(userId), listJarWeeks(userId), getJarStart(userId)]);
  return NextResponse.json({ goals: all, weeks: limits, start });
}

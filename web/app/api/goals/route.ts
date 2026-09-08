import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { listGoalCriteria, listGoalStarred, listGoalSteps, listGoals } from "@/lib/db";
import { activeSteps, buildGoalView, ladderFrom, starredForWeek } from "@/lib/goals";

/**
 * Every goal and the state the server worked out for it.
 *
 * Not part of /api/sync/pull, and deliberately so — the same call Ideas
 * makes, for the same reason. Pull pages on a per-table cursor because
 * entries and reviews are an append-only log the phone replays. A goal's
 * state is a small computed summary that is cheaper to fetch whole than to
 * rebuild from rows, and rebuilding it on the phone would mean shipping a
 * second copy of the unlocking rules to keep in step with lib/goals.ts.
 *
 * What comes back is only what a phone can use: which steps are underway,
 * how much of each proof stands, and the starred problems. Not the ladder —
 * fifty steps of prose to draw a list of four is a waste of a mobile
 * connection, and the phone has nothing to do with the parts it would draw.
 */
export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rows = await listGoals(userId);
  const starred = await listGoalStarred(userId);

  const goals = await Promise.all(
    rows.map(async (row) => {
      const spec = ladderFrom(row);
      const [steps, criteria] = await Promise.all([
        listGoalSteps(userId, row.slug),
        listGoalCriteria(userId, row.slug),
      ]);
      const groups = buildGoalView({ spec, steps, criteria });
      const openGroup = groups.filter((group) => group.open).at(-1) ?? null;

      return {
        slug: row.slug,
        title: row.title,
        subtitle: row.subtitle,
        placed: row.placed_at !== null,
        group: openGroup
          ? { title: openGroup.title, passed: openGroup.passed, total: openGroup.total }
          : null,
        active: activeSteps(groups).map((step) => ({
          number: step.number,
          title: step.title,
          course: step.course ?? null,
          met: step.met.size,
          total: step.proof?.length ?? 0,
        })),
        starred: starredForWeek(starred.filter((s) => s.goal_slug === row.slug)).map((s) => ({
          clientId: s.client_id,
          label: s.label,
          stepNumber: s.step_number,
          attempts: s.attempts,
        })),
      };
    }),
  );

  return NextResponse.json({ goals });
}

import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUserId } from "@/lib/currentUser";
import { getGoal, listGoalCriteria, listGoalStarred, listGoalSteps } from "@/lib/db";
import { buildGoalView, ladderFrom, starredForWeek } from "@/lib/goals";
import { PageHeader } from "@/components/PageHeader";
import { GoalLadder } from "@/components/goals/GoalLadder";
import { Placement } from "@/components/goals/Placement";

export const dynamic = "force-dynamic";

export default async function GoalPage({ params }: { params: { slug: string } }) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");

  const row = await getGoal(userId, params.slug);
  if (!row) {
    return (
      <>
        <PageHeader title="Not found" description="No goal by that name on this account." />
        <Link href="/ladders" className="page-back">
          Back to ladders
        </Link>
      </>
    );
  }

  const spec = ladderFrom(row);
  const [steps, criteria, starred] = await Promise.all([
    listGoalSteps(userId, params.slug),
    listGoalCriteria(userId, params.slug),
    listGoalStarred(userId),
  ]);
  const groups = buildGoalView({ spec, steps, criteria });

  // Placement comes first and runs once. Until it has happened the ladder is
  // not the useful question -- "where am I" has to be answered before "what
  // next" means anything.
  if (!row.placed_at) {
    return (
      <>
        <Link href="/ladders" className="page-back">
          Back to ladders
        </Link>
        <PageHeader
          title={row.title}
          description="Before anything else: where are you already? Tick what is true, and the first one you leave is where you stand."
        />
        <Placement slug={params.slug} groups={groups} />
      </>
    );
  }

  return (
    <>
      <Link href="/ladders" className="page-back">
        Back to ladders
      </Link>
      <PageHeader
        title={row.title}
        description={row.subtitle ?? undefined}
      />
      <GoalLadder
        slug={params.slug}
        groups={groups}
        starred={starredForWeek(starred.filter((s) => s.goal_slug === params.slug)).map((s) => ({
          clientId: s.client_id,
          label: s.label,
          stepNumber: s.step_number,
          attempts: s.attempts,
          lastTriedOn: s.last_tried_on ? String(s.last_tried_on).slice(0, 10) : null,
        }))}
      />
    </>
  );
}

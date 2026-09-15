import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUserId } from "@/lib/currentUser";
import { listGoalCriteria, listGoalSteps, listGoals } from "@/lib/db";
import { activeSteps, buildGoalView, ladderFrom } from "@/lib/goals";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { GoalIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

export const metadata = { title: "Ladders — Anchor" };

/**
 * The goals, and where you stand in each.
 *
 * What a goal shows here is the group you are in and what is underway. Not a
 * percentage, and not a total: the ladder is fifty steps and saying so out
 * loud is the fastest way to make the next one feel pointless.
 */
export default async function GoalsPage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");

  const goals = await listGoals(userId);

  const cards = await Promise.all(
    goals.map(async (row) => {
      const spec = ladderFrom(row);
      const [steps, criteria] = await Promise.all([
        listGoalSteps(userId, row.slug),
        listGoalCriteria(userId, row.slug),
      ]);
      const groups = buildGoalView({ spec, steps, criteria });
      const open = groups.filter((group) => group.open).at(-1) ?? null;
      return {
        slug: row.slug,
        title: row.title,
        subtitle: row.subtitle,
        placed: row.placed_at !== null,
        group: open,
        active: activeSteps(groups),
      };
    }),
  );

  return (
    <>
      <PageHeader
        title="Ladders"
        description="The things you mean to be one in a billion at. One step at a time, and the total is nobody's business."
      />

      {cards.length === 0 ? (
        <EmptyState
          icon={<GoalIcon size={28} />}
          title="No goals seeded yet"
          body="A goal and its ladder live in content/goals. Run npm run seed-goals to carry them in."
        />
      ) : (
        <ul className="goal-cards">
          {cards.map((card) => (
            <li key={card.slug}>
              <Link href={`/ladders/${card.slug}`} className="goal-card">
                <span className="goal-card-head">
                  <span className="goal-card-name">{card.title}</span>
                  {card.subtitle && (
                    <span className="goal-card-subtitle">{card.subtitle}</span>
                  )}
                </span>

                {!card.placed ? (
                  <span className="goal-card-meta">
                    Not placed yet — walk the ladder and say where you already stand.
                  </span>
                ) : (
                  <>
                    <span className="goal-card-meta">
                      {card.group ? `${card.group.title} · ${card.group.passed} of ${card.group.total}` : ""}
                    </span>
                    <span className="goal-card-active">
                      {card.active.length === 0
                        ? "Nothing underway."
                        : card.active.map((step) => `${step.number} · ${step.title}`).join(" · ")}
                    </span>
                  </>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

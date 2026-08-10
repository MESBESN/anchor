import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUserId } from "@/lib/currentUser";
import { listEntries, listHabitCompletions, listHabitVersions, listHabits } from "@/lib/db";
import { buildHabitViews } from "@/lib/habits";
import { PageHeader } from "@/components/PageHeader";
import { HabitDetail } from "@/components/HabitDetail";

export const dynamic = "force-dynamic";

export default async function HabitDetailPage({ params }: { params: { clientId: string } }) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");

  const [habits, versions, completions, entries] = await Promise.all([
    listHabits(userId),
    listHabitVersions(userId),
    listHabitCompletions(userId),
    listEntries(userId),
  ]);

  const habit = buildHabitViews({ habits, versions, completions: [] }).find(
    (h) => h.clientId === params.clientId,
  );

  if (!habit) {
    return (
      <>
        <PageHeader title="Not found" description="That habit isn't on this account." />
        <Link href="/habits" className="page-back">
          Back to habits
        </Link>
      </>
    );
  }

  const days = completions
    .filter((c) => c.habit_client_id === habit.clientId && c.deleted_at === null)
    .map((c) => String(c.local_date).slice(0, 10));

  const source = habit.entryClientId
    ? entries.find((e) => e.client_id === habit.entryClientId)
    : undefined;

  return (
    <HabitDetail
      habit={habit}
      days={days}
      linkedEntry={source ? { quote: source.quote, author: source.author, lesson: source.lesson } : null}
    />
  );
}

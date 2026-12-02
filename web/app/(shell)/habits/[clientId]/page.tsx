import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUserId } from "@/lib/currentUser";
import { listEntries, listHabitCompletions, listHabitVersions, listHabits } from "@/lib/db";
import { buildHabitViews, toIsoDay } from "@/lib/habits";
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

  const mine = completions.filter((c) => c.habit_client_id === habit.clientId && c.deleted_at === null);
  const days = mine.map((c) => toIsoDay(c.local_date));
  const logs: Record<string, number | null> = {};
  for (const c of mine) logs[toIsoDay(c.local_date)] = c.amount === null || c.amount === undefined ? null : Number(c.amount);

  const source = habit.entryClientId
    ? entries.find((e) => e.client_id === habit.entryClientId)
    : undefined;

  return (
    <HabitDetail
      habit={habit}
      days={days}
      logs={logs}
      linkedEntry={source ? { quote: source.quote, author: source.author, lesson: source.lesson } : null}
    />
  );
}

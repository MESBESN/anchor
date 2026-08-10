import { redirect } from "next/navigation";
import { getCurrentUserId } from "@/lib/currentUser";
import { listEntries, listHabitCompletions, listHabitVersions, listHabits } from "@/lib/db";
import { buildHabitViews, byTimeThenCreated } from "@/lib/habits";
import { PageHeader } from "@/components/PageHeader";
import { HabitsBrowser } from "@/components/HabitsBrowser";

export const dynamic = "force-dynamic";

/**
 * Today's practices.
 *
 * The server does not decide what "today" is — the browser tells it, because a
 * day belongs to where you are standing, not to where the server is hosted.
 * So this page renders the habits and lets the client fill in which of them
 * are done for its own local date.
 */
export default async function HabitsPage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");

  const [habits, versions, completions, entries] = await Promise.all([
    listHabits(userId),
    listHabitVersions(userId),
    listHabitCompletions(userId),
    listEntries(userId),
  ]);

  const views = buildHabitViews({ habits, versions, completions: [] }).sort(byTimeThenCreated);

  // Every date each habit was done, so streaks can be computed against the
  // browser's own idea of today without another round trip.
  const completionDates: Record<string, string[]> = {};
  for (const completion of completions) {
    if (completion.deleted_at !== null) continue;
    const list = completionDates[completion.habit_client_id] ?? [];
    list.push(String(completion.local_date).slice(0, 10));
    completionDates[completion.habit_client_id] = list;
  }

  return (
    <>
      <PageHeader
        title="Habits"
        description="Every day, no exceptions. What a lesson turns into once you stop needing the reminder."
      />
      <HabitsBrowser
        habits={views}
        completionDates={completionDates}
        entries={entries.map((e) => ({ clientId: e.client_id, lesson: e.lesson }))}
      />
    </>
  );
}

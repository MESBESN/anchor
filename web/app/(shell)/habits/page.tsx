import { redirect } from "next/navigation";
import { getCurrentUserId } from "@/lib/currentUser";
import { listEntries, listHabitCompletions, listHabitVersions, listHabits } from "@/lib/db";
import { buildHabitViews, byTimeThenCreated, toIsoDay } from "@/lib/habits";
import { PageHeader } from "@/components/PageHeader";
import { HabitsBrowser } from "@/components/HabitsBrowser";
import { RoutinesSection } from "@/components/RoutinesSection";
import { listRoutineChecks, listRoutineItems, listRoutines } from "@/lib/routinesDb";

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

  const [habits, versions, completions, entries, routines, routineItems, routineChecks] = await Promise.all([
    listHabits(userId),
    listHabitVersions(userId),
    listHabitCompletions(userId),
    listEntries(userId),
    listRoutines(userId),
    listRoutineItems(userId),
    listRoutineChecks(userId),
  ]);

  const views = buildHabitViews({ habits, versions, completions: [] }).sort(byTimeThenCreated);

  // Every date each habit was done, so streaks can be computed against the
  // browser's own idea of today without another round trip.
  const completionDates: Record<string, string[]> = {};
  // And how much, for habits with a goal; null is a plain tick.
  const completionLogs: Record<string, Record<string, number | null>> = {};
  for (const completion of completions) {
    if (completion.deleted_at !== null) continue;
    const day = toIsoDay(completion.local_date);
    const list = completionDates[completion.habit_client_id] ?? [];
    list.push(day);
    completionDates[completion.habit_client_id] = list;
    (completionLogs[completion.habit_client_id] ??= {})[day] =
      completion.amount === null || completion.amount === undefined ? null : Number(completion.amount);
  }

  return (
    <>
      <PageHeader
        title="Habits"
        description="Every day, no exceptions. What a lesson turns into once you stop needing the reminder."
      />
      <RoutinesSection
        routines={routines}
        items={routineItems}
        checks={routineChecks}
        habits={views.map((v) => ({ clientId: v.clientId, title: v.title, archived: v.archived, goal: v.goal }))}
        completionDates={completionDates}
        completionLogs={completionLogs}
      />
      <HabitsBrowser
        habits={views}
        completionDates={completionDates}
        completionLogs={completionLogs}
        entries={entries.map((e) => ({ clientId: e.client_id, lesson: e.lesson }))}
      />
    </>
  );
}

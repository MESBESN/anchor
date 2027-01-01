import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import {
  calendarSlotsAfterSeq,
  entriesAfterSeq,
  getMoneySettings,
  habitCompletionsAfterSeq,
  habitVersionsAfterSeq,
  habitsAfterSeq,
  moneyAccountsAfterSeq,
  moneyEntriesAfterSeq,
  moneySubscriptionsAfterSeq,
  peopleAfterSeq,
  personNotesAfterSeq,
  projectsAfterSeq,
  reviewsAfterSeq,
  roadmapCategoriesAfterSeq,
  roadmapNodesAfterSeq,
  roadmapsAfterSeq,
  roadmapTimerSessionsAfterSeq,
  workGoalsAfterSeq,
  workNotesAfterSeq,
} from "@/lib/db";
import { themeItemsAfterSeq } from "@/lib/themesDb";

// The phone sends the highest seq it has seen per table and gets back
// everything newer. seq is assigned by the database on insert and never
// changes, so nothing can slip behind the cursor the way it could when this
// paged on created_at — an entry authored last week but pushed today used to
// land before the cursor and stay invisible forever.
//
// Tombstoned rows are returned like any other, because a client that never
// hears about a deletion will keep re-pushing the record it thinks is alive.
export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cursor = (name: string): number => {
    const raw = Number(request.nextUrl.searchParams.get(name));
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  };

  // The work tables travel one way only: the website writes them, the phone
  // displays them. They still page on seq like everything else, so a phone
  // that has been away catches up the same way.
  const [roadmaps, roadmapCategories, roadmapNodes, roadmapTimerSessions] = await Promise.all([
    roadmapsAfterSeq(userId, cursor("roadmapsSeq")),
    roadmapCategoriesAfterSeq(userId, cursor("roadmapCategoriesSeq")),
    roadmapNodesAfterSeq(userId, cursor("roadmapNodesSeq")),
    roadmapTimerSessionsAfterSeq(userId, cursor("roadmapTimerSessionsSeq")),
  ]);

  // A theme's books, chapters and videos (the Goals tab) travel down only;
  // marking one done is an API call.
  const themeItems = await themeItemsAfterSeq(userId, cursor("themeItemsSeq"));

  // Money is the exception to "the website writes, the phone shows": both edit
  // it and the newer edit wins, so tombstones come down like any other row and
  // the budget (a single small row) comes whole every time.
  const [moneyEntries, moneySubscriptions, moneyAccounts, moneySettings] = await Promise.all([
    moneyEntriesAfterSeq(userId, cursor("moneyEntriesSeq")),
    moneySubscriptionsAfterSeq(userId, cursor("moneySubscriptionsSeq")),
    moneyAccountsAfterSeq(userId, cursor("moneyAccountsSeq")),
    getMoneySettings(userId),
  ]);

  // The calendar is edited from both sides too, last write wins.
  const calendarSlots = await calendarSlotsAfterSeq(userId, cursor("calendarSlotsSeq"));

  const [
    entries,
    reviews,
    habits,
    habitVersions,
    habitCompletions,
    projects,
    workGoals,
    workNotes,
    people,
    personNotes,
  ] = await Promise.all([
      // A client that knows about candidates asks for them (`pile=1`); one that does not gets
    // committed entries only, so an older phone cannot start reviewing quotes
    // you never took on.
    entriesAfterSeq(userId, cursor("entriesSeq"), request.nextUrl.searchParams.get("pile") === "1"),
      reviewsAfterSeq(userId, cursor("reviewsSeq")),
      habitsAfterSeq(userId, cursor("habitsSeq")),
      habitVersionsAfterSeq(userId, cursor("habitVersionsSeq")),
      habitCompletionsAfterSeq(userId, cursor("habitCompletionsSeq")),
      projectsAfterSeq(userId, cursor("projectsSeq")),
      workGoalsAfterSeq(userId, cursor("workGoalsSeq")),
      workNotesAfterSeq(userId, cursor("workNotesSeq")),
      // People travels the same way Work does, and for the same reason: the
      // website writes the map, the phone shows it. The one thing coming back
      // the other way is the delivered reminder log, which has its own route
      // because the phone knows which of its own rows it has not sent and
      // needs no cursor to find them.
      peopleAfterSeq(userId, cursor("peopleSeq")),
      personNotesAfterSeq(userId, cursor("personNotesSeq")),
    ]);

  const maxSeq = (rows: { seq: number }[], fallback: number) =>
    rows.length > 0 ? Number(rows[rows.length - 1].seq) : fallback;

  return NextResponse.json({
    entries,
    reviews,
    habits,
    habitVersions,
    habitCompletions,
    projects,
    workGoals,
    workNotes,
    roadmaps,
    roadmapCategories,
    roadmapNodes,
    roadmapTimerSessions,
    themeItems,
    people,
    personNotes,
    moneyEntries,
    moneySubscriptions,
    moneyAccounts,
    moneySettings,
    calendarSlots,
    cursors: {
      calendarSlotsSeq: maxSeq(calendarSlots, cursor("calendarSlotsSeq")),
      moneyEntriesSeq: maxSeq(moneyEntries, cursor("moneyEntriesSeq")),
      moneySubscriptionsSeq: maxSeq(moneySubscriptions, cursor("moneySubscriptionsSeq")),
      moneyAccountsSeq: maxSeq(moneyAccounts, cursor("moneyAccountsSeq")),
      roadmapsSeq: maxSeq(roadmaps, cursor("roadmapsSeq")),
      roadmapCategoriesSeq: maxSeq(roadmapCategories, cursor("roadmapCategoriesSeq")),
      roadmapNodesSeq: maxSeq(roadmapNodes, cursor("roadmapNodesSeq")),
      roadmapTimerSessionsSeq: maxSeq(roadmapTimerSessions, cursor("roadmapTimerSessionsSeq")),
      themeItemsSeq: maxSeq(themeItems, cursor("themeItemsSeq")),
      entriesSeq: maxSeq(entries, cursor("entriesSeq")),
      reviewsSeq: maxSeq(reviews, cursor("reviewsSeq")),
      habitsSeq: maxSeq(habits, cursor("habitsSeq")),
      habitVersionsSeq: maxSeq(habitVersions, cursor("habitVersionsSeq")),
      habitCompletionsSeq: maxSeq(habitCompletions, cursor("habitCompletionsSeq")),
      projectsSeq: maxSeq(projects, cursor("projectsSeq")),
      workGoalsSeq: maxSeq(workGoals, cursor("workGoalsSeq")),
      workNotesSeq: maxSeq(workNotes, cursor("workNotesSeq")),
      peopleSeq: maxSeq(people, cursor("peopleSeq")),
      personNotesSeq: maxSeq(personNotes, cursor("personNotesSeq")),
    },
    syncedAt: new Date().toISOString(),
  });
}

import { readAmount, readVersionGoal } from "@/lib/habitGoal";
import { localDateString } from "@/lib/habits";
import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import {
  commitEntry,
  upsertCalendarSlot,
  entryExists,
  habitExists,
  insertEntry,
  insertHabit,
  insertHabitVersion,
  insertReview,
  markEntryRetired,
  setHabitArchived,
  setHabitPositionIfNewer,
  upsertHabitCompletion,
  upsertMoneyAccount,
  upsertMoneyEntry,
  upsertMoneySettings,
  upsertMoneySubscription,
  upsertRoadmapTimerSession,
} from "@/lib/db";
import { readAccount, readBudget, readEntry, readSubscription } from "@/lib/money";
import { applyNodeAction, NODE_ACTIONS, type NodeAction } from "@/lib/roadmapActions";
import { readSlot } from "@/lib/calendar";

// Called by the phone with whatever it has that the server does not.
// Everything here is append-only and deduped by (user_id, client_id), so
// pushing the same record twice is a no-op rather than a duplicate — which is
// what lets the phone re-push freely after a failed or partial sync.
export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const entries = Array.isArray(body?.entries) ? body.entries : [];
  const reviews = Array.isArray(body?.reviews) ? body.reviews : [];
  const habits = Array.isArray(body?.habits) ? body.habits : [];
  const habitVersions = Array.isArray(body?.habitVersions) ? body.habitVersions : [];
  const habitCompletions = Array.isArray(body?.habitCompletions) ? body.habitCompletions : [];

  for (const e of entries) {
    if (!e.clientId || !e.lesson || !e.quote) continue;
    await insertEntry({
      userId,
      clientId: e.clientId,
      lesson: e.lesson,
      quote: e.quote,
      author: e.author ?? null,
      happened: e.happened ?? null,
      felt: e.felt ?? null,
      origin: e.origin ?? "phone",
      // A phone that predates capture-and-commit sends none of this. Absent
      // source means lived and absent committedAt means committed as written,
      // so an older build keeps behaving exactly as it did rather than having
      // its entries quietly held out of the queue.
      source: e.source ?? "lived",
      sourceNote: e.sourceNote ?? null,
      precedent: e.precedent ?? null,
      cue: e.cue ?? null,
      response: e.response ?? null,
      committedAt: e.committedAt === undefined ? undefined : e.committedAt,
      createdAt: e.createdAt,
    });
    // A candidate committed on the phone arrives as a re-push of an entry the
    // server already has, and insertEntry deliberately ignores conflicts. The
    // commit is the one thing about a candidate that changes after writing, so
    // it travels the same way retirement does — as a write-once follow-up.
    if (e.committedAt) {
      await commitEntry({
        userId,
        clientId: e.clientId,
        precedent: e.precedent ?? null,
        cue: e.cue ?? null,
        response: e.response ?? null,
        committedAt: e.committedAt,
      });
    }
    // Retirement travels with the entry rather than as its own record: it is
    // a one-way transition, so re-sending it can only ever confirm what is
    // already true.
    if (e.retired) {
      await markEntryRetired({
        userId,
        clientId: e.clientId,
        retiredAt: e.retiredAt ?? new Date().toISOString(),
        retirementNote: e.retirementNote ?? null,
      });
    }
  }

  for (const r of reviews) {
    if (!r.clientId || !r.entryClientId) continue;
    // The foreign key that used to enforce this had to go when client_id
    // stopped being globally unique, so ownership is checked here instead —
    // otherwise a review could be attached to another account's entry.
    if (!(await entryExists(userId, r.entryClientId))) continue;
    await insertReview({
      userId,
      clientId: r.clientId,
      entryClientId: r.entryClientId,
      appearanceIndex: r.appearanceIndex,
      rating: r.rating,
      fired: typeof r.fired === "boolean" ? r.fired : null,
      origin: r.origin ?? "phone",
      createdAt: r.createdAt,
    });
  }

  for (const h of habits) {
    if (!h.clientId) continue;
    await insertHabit({
      userId,
      clientId: h.clientId,
      entryClientId: h.entryClientId ?? null,
      createdAt: h.createdAt,
    });
    if (typeof h.archivedAt === "string" || h.archivedAt === null) {
      await setHabitArchived({ userId, clientId: h.clientId, archivedAt: h.archivedAt ?? null });
    }
    // Position is the one last-write-wins field, so the newer arrangement
    // stands rather than whichever device synced most recently.
    if (typeof h.position === "number") {
      await setHabitPositionIfNewer({
        userId,
        clientId: h.clientId,
        position: h.position,
        updatedAt: h.positionUpdatedAt ?? new Date().toISOString(),
      });
    }
  }

  for (const v of habitVersions) {
    if (!v.clientId || !v.habitClientId || !v.title) continue;
    if (!(await habitExists(userId, v.habitClientId))) continue;
    await insertHabitVersion({
      userId,
      clientId: v.clientId,
      habitClientId: v.habitClientId,
      major: v.major ?? 0,
      minor: v.minor ?? 0,
      patch: v.patch ?? 0,
      title: v.title,
      note: v.note ?? null,
      atTime: v.atTime ?? null,
      createdAt: v.createdAt,
      goal: readVersionGoal(v, typeof v.createdAt === "string" ? v.createdAt.slice(0, 10) : localDateString()),
    });
  }

  for (const c of habitCompletions) {
    if (!c.clientId || !c.habitClientId || !c.localDate) continue;
    if (!(await habitExists(userId, c.habitClientId))) continue;
    await upsertHabitCompletion({
      userId,
      clientId: c.clientId,
      habitClientId: c.habitClientId,
      versionClientId: c.versionClientId ?? null,
      localDate: c.localDate,
      deletedAt: c.deletedAt ?? null,
      createdAt: c.createdAt,
      amount: readAmount(c.amount, 999_999),
    });
  }

  // Roadmaps are the one work surface the phone writes to: it measures time
  // (the website never does) and it can pick up and finish steps. Sessions go
  // first so a done click pushed alongside them logs the time just measured.
  const roadmapTimerSessions = Array.isArray(body?.roadmapTimerSessions) ? body.roadmapTimerSessions : [];
  const roadmapNodeActions = Array.isArray(body?.roadmapNodeActions) ? body.roadmapNodeActions : [];

  for (const s of roadmapTimerSessions) {
    if (typeof s?.clientId !== "string" || typeof s?.nodeClientId !== "string") continue;
    if (typeof s.startedAt !== "string") continue;
    await upsertRoadmapTimerSession({
      userId,
      clientId: s.clientId,
      nodeClientId: s.nodeClientId,
      startedAt: s.startedAt,
      endedAt: typeof s.endedAt === "string" ? s.endedAt : null,
      autoPaused: s.autoPaused === true,
      deleted: s.deleted === true,
    });
  }

  // Applied in the order they happened. Each one is guarded by when it was
  // made, so re-sending an action the server already has changes nothing.
  const actions = roadmapNodeActions
    .filter(
      (a: { nodeClientId?: unknown; action?: unknown; actedAt?: unknown }) =>
        typeof a?.nodeClientId === "string" &&
        NODE_ACTIONS.includes(a.action as NodeAction) &&
        typeof a.actedAt === "string",
    )
    .sort((a: { actedAt: string }, b: { actedAt: string }) => a.actedAt.localeCompare(b.actedAt));
  for (const a of actions) {
    await applyNodeAction({
      userId,
      nodeClientId: a.nodeClientId,
      action: a.action,
      localDate: a.localDate,
      actedAt: a.actedAt,
      enforceLimit: false,
    });
  }

  // Money is the one thing here the phone edits after writing, so it is not
  // append-only: each upsert keeps whichever side's edit is newer, and a record
  // that does not parse is skipped rather than guessed at.
  const moneyEntries = Array.isArray(body?.moneyEntries) ? body.moneyEntries : [];
  const moneySubscriptions = Array.isArray(body?.moneySubscriptions) ? body.moneySubscriptions : [];
  // moneyCards from a phone built before accounts is ignored: cards became accounts.
  const moneyAccounts = Array.isArray(body?.moneyAccounts) ? body.moneyAccounts : [];
  for (const raw of moneyEntries) {
    const entry = readEntry(raw ?? {});
    if (entry) await upsertMoneyEntry({ userId, ...entry });
  }
  for (const raw of moneySubscriptions) {
    const sub = readSubscription(raw ?? {});
    if (sub) await upsertMoneySubscription({ userId, ...sub });
  }
  for (const raw of moneyAccounts) {
    const account = readAccount(raw ?? {});
    if (account) await upsertMoneyAccount({ userId, ...account });
  }
  const budget = body?.moneySettings ? readBudget(body.moneySettings) : null;
  if (budget) await upsertMoneySettings({ userId, ...budget });

  // Calendar hours settle the same way money does: the newer edit wins.
  const calendarSlots = Array.isArray(body?.calendarSlots) ? body.calendarSlots : [];
  for (const raw of calendarSlots) {
    const slot = readSlot(raw ?? {});
    if (slot) await upsertCalendarSlot({ userId, ...slot });
  }

  return NextResponse.json({
    ok: true,
    moneyEntries: moneyEntries.length,
    calendarSlots: calendarSlots.length,
    entries: entries.length,
    reviews: reviews.length,
    habits: habits.length,
    habitVersions: habitVersions.length,
    habitCompletions: habitCompletions.length,
    roadmapTimerSessions: roadmapTimerSessions.length,
    roadmapNodeActions: actions.length,
  });
}

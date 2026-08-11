import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import {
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
} from "@/lib/db";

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
      createdAt: e.createdAt,
    });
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
    });
  }

  return NextResponse.json({
    ok: true,
    entries: entries.length,
    reviews: reviews.length,
    habits: habits.length,
    habitVersions: habitVersions.length,
    habitCompletions: habitCompletions.length,
  });
}

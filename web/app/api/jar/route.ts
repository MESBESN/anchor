import { NextRequest, NextResponse } from "next/server";
import { del } from "@vercel/blob";
import { resolveUserId } from "@/lib/currentUser";
import {
  getJarGoal,
  getJarStart,
  insertJarWeeks,
  listJarGoals,
  listJarWeeks,
  patchJarGoal,
  retireJarGoals,
  startJar,
  upsertJarGoal,
  ensureJarTables,
} from "@/lib/db";
import { priceOf, readGoal } from "@/lib/jar";

// The Jar's own records. The money it counts (entries, budgets) comes from
// /api/money, which the page has already loaded; the balance is computed in
// the browser, from both, against the day you are standing in.
export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await ensureJarTables();
  const [goals, weeks, start] = await Promise.all([listJarGoals(userId), listJarWeeks(userId), getJarStart(userId)]);
  return NextResponse.json({ goals, weeks, start });
}

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await ensureJarTables();
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const now = new Date().toISOString();
  const bad = (error = "Bad request") => NextResponse.json({ error }, { status: 400 });

  switch (body.op) {
    case "saveGoal": {
      const before = typeof body.clientId === "string" ? await getJarGoal(userId, body.clientId) : null;
      // The website never claims, retires or deletes through a save: those have
      // their own ops, so a stale form cannot undo them.
      const goal = readGoal(
        {
          ...body,
          photoUrl: body.photoUrl ?? before?.photo_url ?? null,
          createdAt: before?.created_at ?? now,
          claimedAt: before?.claimed_at ?? null,
          claimedPriceMinor: before?.claimed_price_minor ?? null,
          retiredAt: before?.retired_at ?? null,
          deletedAt: null,
        },
        now,
      );
      if (!goal) return bad();
      if (!goal.photoUrl) return bad("A goal needs a photo.");
      const live = (await listJarGoals(userId)).filter((g) => g.retired_at === null && g.client_id !== goal.clientId);
      if (live.some((g) => g.slot === goal.slot)) return NextResponse.json({ error: "That slot already has a goal." }, { status: 409 });
      await upsertJarGoal({ userId, ...goal });
      if (isDay(body.today)) await startJar(userId, body.today);
      if (before?.photo_url && before.photo_url !== goal.photoUrl) await del(before.photo_url).catch(() => {});
      break;
    }
    case "claim":
    case "claimAndReset": {
      const goal = typeof body.clientId === "string" ? await getJarGoal(userId, body.clientId) : null;
      if (!goal || goal.deleted_at || goal.retired_at) return bad();
      if (goal.claimed_at) break;
      await patchJarGoal(userId, goal.client_id, now, { claimedAt: now, claimedPriceMinor: priceOf(goal) });
      if (body.op === "claimAndReset") await retireJarGoals(userId, now);
      break;
    }
    // The Undo on "Got it": puts the price back, and the goal back on the path.
    case "unclaim": {
      if (typeof body.clientId !== "string") return bad();
      await patchJarGoal(userId, body.clientId, now, { claimedAt: null, claimedPriceMinor: null, retiredAt: null });
      break;
    }
    case "reset":
      await retireJarGoals(userId, now);
      break;
    case "deleteGoal": {
      if (typeof body.clientId !== "string") return bad();
      await patchJarGoal(userId, body.clientId, now, { deletedAt: now });
      break;
    }
    case "restoreGoal": {
      if (typeof body.clientId !== "string") return bad();
      await patchJarGoal(userId, body.clientId, now, { deletedAt: null });
      break;
    }
    // Weeks that closed since the page last looked, with the limit each ran
    // on. Written once; whichever device gets there first decides.
    case "settle": {
      const weeks = Array.isArray(body.weeks) ? body.weeks : [];
      const ok = weeks.filter(
        (w: { weekStart?: unknown; limitMinor?: unknown }) =>
          isDay(w?.weekStart) && Number.isInteger(w?.limitMinor) && (w.limitMinor as number) >= 0,
      );
      await insertJarWeeks(userId, ok.slice(0, 60));
      break;
    }
    default:
      return bad();
  }
  return NextResponse.json({ ok: true });
}

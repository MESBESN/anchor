import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { isValidLocalDate, isValidTime } from "@/lib/habits";
import { isRoutineItemKind, isRoutineTime } from "@/lib/routines";
import {
  PULL_LIMIT,
  ensureRoutineTables,
  routineChangesAfter,
  upsertRoutine,
  upsertRoutineCheck,
  upsertRoutineItem,
} from "@/lib/routinesDb";

export const dynamic = "force-dynamic";

type Obj = Record<string, unknown>;

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const when = (v: unknown): string | null => {
  const s = str(v);
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
const list = (v: unknown): Obj[] =>
  Array.isArray(v) ? (v.filter((x) => x && typeof x === "object" && !Array.isArray(x)) as Obj[]).slice(0, 500) : [];
const cursor = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

/**
 * Two-way routine sync for the phone. Dirty rows go up (last write wins on
 * updated_at, every accepted change a new seq), then everything past the
 * phone's three cursors comes down, tombstones included. `more` says a table
 * had more than one page, so the phone asks again.
 */
export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await ensureRoutineTables();

  const body = (await request.json().catch(() => null)) as Obj | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }

  for (const r of list(body.routines)) {
    const clientId = str(r.clientId);
    const updatedAt = when(r.updatedAt);
    if (!clientId || !updatedAt) continue;
    await upsertRoutine(userId, {
      clientId,
      name: (str(r.name) ?? "Routine").slice(0, 200),
      timeOfDay: isRoutineTime(r.timeOfDay) ? r.timeOfDay : "any",
      remindAt: isValidTime(r.remindAt) ? r.remindAt : null,
      position: typeof r.position === "number" ? Math.floor(r.position) : 0,
      archivedAt: when(r.archivedAt),
      createdAt: when(r.createdAt) ?? updatedAt,
      updatedAt,
      deletedAt: when(r.deletedAt),
      tz: str(r.tz)?.slice(0, 64) ?? null,
    });
  }

  for (const i of list(body.items)) {
    const clientId = str(i.clientId);
    const routineClientId = str(i.routineClientId);
    const updatedAt = when(i.updatedAt);
    if (!clientId || !routineClientId || !updatedAt || !isRoutineItemKind(i.kind)) continue;
    await upsertRoutineItem(userId, {
      clientId,
      routineClientId,
      position: typeof i.position === "number" ? Math.floor(i.position) : 0,
      kind: i.kind,
      title: str(i.title)?.slice(0, 300) ?? null,
      habitClientId: str(i.habitClientId),
      childRoutineClientId: str(i.childRoutineClientId),
      createdAt: when(i.createdAt) ?? updatedAt,
      updatedAt,
      deletedAt: when(i.deletedAt),
    });
  }

  for (const c of list(body.checks)) {
    const clientId = str(c.clientId);
    const targetClientId = str(c.targetClientId);
    const updatedAt = when(c.updatedAt);
    if (!clientId || !targetClientId || !updatedAt || !isValidLocalDate(c.localDate)) continue;
    await upsertRoutineCheck(userId, {
      clientId,
      targetClientId,
      kind: c.kind === "routine" ? "routine" : "step",
      localDate: c.localDate,
      createdAt: when(c.createdAt) ?? updatedAt,
      updatedAt,
      deletedAt: when(c.deletedAt),
    });
  }

  const cursors = (body.cursors ?? {}) as Obj;
  const changes = await routineChangesAfter(userId, {
    routines: cursor(cursors.routines),
    items: cursor(cursors.items),
    checks: cursor(cursors.checks),
  });
  const more =
    changes.routines.length >= PULL_LIMIT || changes.items.length >= PULL_LIMIT || changes.checks.length >= PULL_LIMIT;
  return NextResponse.json({ ...changes, more });
}

import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { isValidLocalDate, isValidTime, localDateString } from "@/lib/habits";
import { isRoutineTime } from "@/lib/routines";
import {
  addRoutineItem,
  createRoutine,
  deleteRoutine,
  editRoutine,
  editRoutineItem,
  reorderRoutineItems,
  reorderRoutines,
  tickStep,
} from "@/lib/routineActions";

export const dynamic = "force-dynamic";

type Obj = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 300) : []);
const tz = (v: unknown): string | null => str(v)?.slice(0, 64) ?? null;

/**
 * Every change the Habits page makes to routines, one operation per request:
 * { op: "create" | "edit" | "delete" | "reorder" | "addItem" | "editItem" |
 *   "removeItem" | "reorderItems" | "tick", ... }.
 * A habit line is ticked through /api/habits/[id]/completion, which ticks the
 * real habit and writes the routines down again.
 */
export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as Obj | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Bad request" }, { status: 400 });

  const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
  const ok = (extra: Obj = {}) => NextResponse.json({ ok: true, ...extra });
  const remindAt = body.remindAt === null || body.remindAt === "" ? null : isValidTime(body.remindAt) ? body.remindAt : undefined;

  switch (body.op) {
    case "create": {
      const name = str(body.name);
      if (!name) return bad("A routine needs a name.");
      const clientId = await createRoutine(userId, {
        name,
        timeOfDay: isRoutineTime(body.timeOfDay) ? body.timeOfDay : "any",
        remindAt: remindAt ?? null,
        tz: tz(body.tz),
      });
      return ok({ clientId });
    }
    case "edit": {
      const clientId = str(body.clientId);
      if (!clientId) return bad("Which routine?");
      const done = await editRoutine(userId, clientId, {
        name: str(body.name) ?? undefined,
        timeOfDay: isRoutineTime(body.timeOfDay) ? body.timeOfDay : undefined,
        remindAt,
        archived: typeof body.archived === "boolean" ? body.archived : undefined,
        tz: tz(body.tz),
      });
      return done ? ok() : bad("No such routine.", 404);
    }
    case "delete": {
      const clientId = str(body.clientId);
      return clientId && (await deleteRoutine(userId, clientId)) ? ok() : bad("No such routine.", 404);
    }
    case "reorder":
      await reorderRoutines(userId, ids(body.clientIds));
      return ok();
    case "addItem": {
      const routineClientId = str(body.routineClientId);
      if (!routineClientId) return bad("Which routine?");
      let result: "ok" | "cycle" | "missing";
      if (body.kind === "step") {
        const title = str(body.title);
        if (!title) return bad("A step needs a name.");
        result = await addRoutineItem(userId, routineClientId, { kind: "step", title });
      } else if (body.kind === "habit" && str(body.habitClientId)) {
        result = await addRoutineItem(userId, routineClientId, { kind: "habit", habitClientId: str(body.habitClientId)! });
      } else if (body.kind === "routine" && str(body.childRoutineClientId)) {
        result = await addRoutineItem(userId, routineClientId, { kind: "routine", childRoutineClientId: str(body.childRoutineClientId)! });
      } else {
        return bad("Bad line.");
      }
      if (result === "cycle") return bad("That routine already holds this one, so it can't go inside it.", 409);
      return result === "ok" ? ok() : bad("No such routine.", 404);
    }
    case "editItem": {
      const clientId = str(body.clientId);
      return clientId && (await editRoutineItem(userId, clientId, { title: str(body.title) ?? undefined }))
        ? ok()
        : bad("No such line.", 404);
    }
    case "removeItem": {
      const clientId = str(body.clientId);
      return clientId && (await editRoutineItem(userId, clientId, { deleted: true })) ? ok() : bad("No such line.", 404);
    }
    case "reorderItems":
      await reorderRoutineItems(userId, ids(body.clientIds));
      return ok();
    case "tick": {
      const clientId = str(body.clientId);
      const localDate = isValidLocalDate(body.localDate) ? body.localDate : localDateString();
      return clientId && (await tickStep(userId, clientId, localDate, body.done !== false)) ? ok() : bad("No such step.", 404);
    }
    default:
      return bad("Unknown operation.");
  }
}

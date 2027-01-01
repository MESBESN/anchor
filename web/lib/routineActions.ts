import {
  getRoutine,
  getRoutineItem,
  listRoutineItems,
  listRoutines,
  recomputeRoutineChecks,
  upsertRoutine,
  upsertRoutineCheck,
  upsertRoutineItem,
  type Routine,
  type RoutineItem,
} from "@/lib/routinesDb";
import { wouldCycle, type RoutineTime } from "@/lib/routines";

// What the website (and later the MCP) can do to routines. Each write stamps
// updated_at = now, so it wins over older edits on the phone and gets a new
// seq for the phone to pull.

const now = () => new Date().toISOString();

function routineInput(r: Routine, patch: Partial<Parameters<typeof upsertRoutine>[1]> = {}) {
  return {
    clientId: r.client_id,
    name: r.name,
    timeOfDay: r.time_of_day,
    remindAt: r.remind_at,
    position: r.position,
    archivedAt: r.archived_at,
    createdAt: r.created_at,
    updatedAt: now(),
    deletedAt: r.deleted_at,
    ...patch,
  };
}

function itemInput(i: RoutineItem, patch: Partial<Parameters<typeof upsertRoutineItem>[1]> = {}) {
  return {
    clientId: i.client_id,
    routineClientId: i.routine_client_id,
    position: i.position,
    kind: i.kind,
    title: i.title,
    habitClientId: i.habit_client_id,
    childRoutineClientId: i.child_routine_client_id,
    createdAt: i.created_at,
    updatedAt: now(),
    deletedAt: i.deleted_at,
    ...patch,
  };
}

export async function createRoutine(
  userId: number,
  input: { name: string; timeOfDay: RoutineTime; remindAt: string | null; tz?: string | null },
): Promise<string> {
  const existing = await listRoutines(userId);
  const clientId = crypto.randomUUID();
  const at = now();
  await upsertRoutine(userId, {
    clientId,
    name: input.name.trim().slice(0, 200),
    timeOfDay: input.timeOfDay,
    remindAt: input.remindAt,
    position: existing.reduce((m, r) => Math.max(m, r.position), -1) + 1,
    archivedAt: null,
    createdAt: at,
    updatedAt: at,
    deletedAt: null,
    tz: input.tz ?? null,
  });
  return clientId;
}

export async function editRoutine(
  userId: number,
  clientId: string,
  patch: { name?: string; timeOfDay?: RoutineTime; remindAt?: string | null; archived?: boolean; tz?: string | null },
): Promise<boolean> {
  const r = await getRoutine(userId, clientId);
  if (!r || r.deleted_at) return false;
  await upsertRoutine(
    userId,
    routineInput(r, {
      ...(patch.name?.trim() ? { name: patch.name.trim().slice(0, 200) } : {}),
      ...(patch.timeOfDay ? { timeOfDay: patch.timeOfDay } : {}),
      ...(patch.remindAt !== undefined ? { remindAt: patch.remindAt } : {}),
      ...(patch.archived !== undefined ? { archivedAt: patch.archived ? r.archived_at ?? now() : null } : {}),
      ...(patch.tz ? { tz: patch.tz } : {}),
    }),
  );
  return true;
}

/** Gone for good: the routine, its lines, and lines elsewhere pointing at it. */
export async function deleteRoutine(userId: number, clientId: string): Promise<boolean> {
  const r = await getRoutine(userId, clientId);
  if (!r || r.deleted_at) return false;
  const at = now();
  await upsertRoutine(userId, routineInput(r, { deletedAt: at }));
  const items = await listRoutineItems(userId);
  for (const i of items.filter((i) => i.routine_client_id === clientId || i.child_routine_client_id === clientId)) {
    await upsertRoutineItem(userId, itemInput(i, { deletedAt: at }));
  }
  return true;
}

export async function reorderRoutines(userId: number, clientIds: string[]): Promise<void> {
  const routines = await listRoutines(userId);
  for (const [index, id] of clientIds.entries()) {
    const r = routines.find((x) => x.client_id === id);
    if (r && r.position !== index) await upsertRoutine(userId, routineInput(r, { position: index }));
  }
}

export type AddItem =
  | { kind: "step"; title: string }
  | { kind: "habit"; habitClientId: string }
  | { kind: "routine"; childRoutineClientId: string };

/** "cycle" when nesting that routine here would make a loop; nothing is written then. */
export async function addRoutineItem(userId: number, routineClientId: string, add: AddItem): Promise<"ok" | "cycle" | "missing"> {
  const [routine, items] = await Promise.all([getRoutine(userId, routineClientId), listRoutineItems(userId)]);
  if (!routine || routine.deleted_at) return "missing";
  if (add.kind === "routine") {
    const child = await getRoutine(userId, add.childRoutineClientId);
    if (!child || child.deleted_at) return "missing";
    if (wouldCycle(childrenOf(items), routineClientId, add.childRoutineClientId)) return "cycle";
  }
  const at = now();
  await upsertRoutineItem(userId, {
    clientId: crypto.randomUUID(),
    routineClientId,
    position: items.filter((i) => i.routine_client_id === routineClientId).reduce((m, i) => Math.max(m, i.position), -1) + 1,
    kind: add.kind,
    title: add.kind === "step" ? add.title.trim().slice(0, 300) : null,
    habitClientId: add.kind === "habit" ? add.habitClientId : null,
    childRoutineClientId: add.kind === "routine" ? add.childRoutineClientId : null,
    createdAt: at,
    updatedAt: at,
    deletedAt: null,
  });
  return "ok";
}

export function childrenOf(items: RoutineItem[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const i of items) {
    if (i.kind === "routine" && i.child_routine_client_id) (out[i.routine_client_id] ??= []).push(i.child_routine_client_id);
  }
  return out;
}

export async function editRoutineItem(
  userId: number,
  clientId: string,
  patch: { title?: string; deleted?: boolean },
): Promise<boolean> {
  const i = await getRoutineItem(userId, clientId);
  if (!i || i.deleted_at) return false;
  await upsertRoutineItem(
    userId,
    itemInput(i, {
      ...(patch.title?.trim() && i.kind === "step" ? { title: patch.title.trim().slice(0, 300) } : {}),
      ...(patch.deleted ? { deletedAt: now() } : {}),
    }),
  );
  return true;
}

export async function reorderRoutineItems(userId: number, clientIds: string[]): Promise<void> {
  const items = await listRoutineItems(userId);
  for (const [index, id] of clientIds.entries()) {
    const i = items.find((x) => x.client_id === id);
    if (i && i.position !== index) await upsertRoutineItem(userId, itemInput(i, { position: index }));
  }
}

/** A step ticked (or taken back) on a day; the routines it sits in are written down again. */
export async function tickStep(userId: number, itemClientId: string, localDate: string, done: boolean): Promise<boolean> {
  const i = await getRoutineItem(userId, itemClientId);
  if (!i || i.deleted_at || i.kind !== "step") return false;
  const at = now();
  await upsertRoutineCheck(userId, {
    clientId: crypto.randomUUID(),
    targetClientId: itemClientId,
    kind: "step",
    localDate,
    createdAt: at,
    updatedAt: at,
    deletedAt: done ? null : at,
  });
  await recomputeRoutineChecks(userId, localDate);
  return true;
}

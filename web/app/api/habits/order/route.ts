import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { listHabits, setHabitPositions } from "@/lib/db";

// Saves the order habits were dragged into. Only ids that belong to this
// account are written, so a reordering request cannot be used to probe or
// touch anyone else's rows.
export async function PATCH(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const ids: unknown = body?.clientIds;
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string")) {
    return NextResponse.json({ error: "Send clientIds as an array of ids." }, { status: 400 });
  }

  const owned = new Set((await listHabits(userId)).map((h) => h.client_id));
  const ordered = (ids as string[]).filter((id) => owned.has(id));
  await setHabitPositions(userId, ordered);

  return NextResponse.json({ ok: true, ordered: ordered.length });
}

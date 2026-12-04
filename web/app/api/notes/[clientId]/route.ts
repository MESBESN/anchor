import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { softDeleteThoughtNote } from "@/lib/notesDb";

export async function DELETE(
  request: NextRequest,
  context: { params: { clientId: string } },
) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const clientId = decodeURIComponent(context.params.clientId || "").trim();
  if (!clientId) return NextResponse.json({ error: "Missing note id" }, { status: 400 });

  await softDeleteThoughtNote(userId, clientId);
  return NextResponse.json({ ok: true });
}

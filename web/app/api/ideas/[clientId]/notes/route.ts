import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { getIdea, updateIdeaNotes } from "@/lib/db";

export const dynamic = "force-dynamic";

/** The notes are the one part of an idea you write yourself. */
export async function PUT(
  request: NextRequest,
  { params }: { params: { clientId: string } },
) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const idea = await getIdea(userId, params.clientId);
  if (!idea) return NextResponse.json({ error: "No such idea" }, { status: 404 });

  const body = await request.json().catch(() => null);
  if (typeof body?.notes !== "string") {
    return NextResponse.json({ error: "notes must be a string" }, { status: 400 });
  }

  await updateIdeaNotes(userId, params.clientId, body.notes);
  return NextResponse.json({ ok: true });
}

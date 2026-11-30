import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { parsePositiveInt } from "@/lib/wardrobeAuth";
import { revokeWorkerToken } from "@/lib/wardrobeDb";

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = parsePositiveInt(params.id);
  if (!id) return NextResponse.json({ error: "Invalid token id." }, { status: 400 });

  const ok = await revokeWorkerToken(userId, id);
  if (!ok) return NextResponse.json({ error: "Token not found." }, { status: 404 });
  return NextResponse.json({ ok: true });
}

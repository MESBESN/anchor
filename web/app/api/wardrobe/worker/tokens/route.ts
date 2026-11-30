import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { createWorkerToken, listWorkerTokens } from "@/lib/wardrobeDb";

export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const tokens = await listWorkerTokens(userId);
  return NextResponse.json({ tokens });
}

export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const label =
    body && typeof (body as Record<string, unknown>).label === "string"
      ? String((body as Record<string, unknown>).label).slice(0, 60)
      : "Colab GPU Worker";

  const { token, plainToken } = await createWorkerToken(userId, label, 30);
  return NextResponse.json({ token, plainToken }, { status: 201 });
}

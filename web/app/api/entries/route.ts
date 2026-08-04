import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { insertEntry, listEntries } from "@/lib/db";

export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const entries = await listEntries(userId);
  return NextResponse.json({ entries });
}

export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const lesson = body?.lesson?.trim();
  const quote = body?.quote?.trim();
  if (!lesson || !quote) {
    return NextResponse.json({ error: "lesson and quote are required" }, { status: 400 });
  }

  const entry = await insertEntry({
    userId,
    clientId: crypto.randomUUID(),
    lesson,
    quote,
    author: body.author?.trim() || null,
    happened: body.happened?.trim() || null,
    felt: body.felt?.trim() || null,
    origin: "web",
  });

  return NextResponse.json({ entry }, { status: 201 });
}

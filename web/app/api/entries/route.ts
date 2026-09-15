import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { insertEntry, listEntries } from "@/lib/db";
import { type Source } from "@/lib/schedule";

const SOURCES: readonly string[] = ["lived", "witnessed", "learned"];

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

  const source: Source = SOURCES.includes(body?.source) ? body.source : "lived";
  const precedent = body?.precedent?.trim() || null;
  const cue = body?.cue?.trim() || null;
  const response = body?.response?.trim() || null;

  const entry = await insertEntry({
    userId,
    clientId: crypto.randomUUID(),
    lesson,
    quote,
    author: body.author?.trim() || null,
    happened: body.happened?.trim() || null,
    felt: body.felt?.trim() || null,
    origin: "web",
    source,
    sourceNote: body.sourceNote?.trim() || null,
    precedent,
    cue,
    response,
  });

  // Everything written on the web goes straight into the queue; there is no pile.
  return NextResponse.json({ entry, committed: true }, { status: 201 });
}

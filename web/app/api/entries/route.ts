import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { insertEntry, listEntries } from "@/lib/db";
import { isBorrowed, type Source } from "@/lib/schedule";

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

  // A lived lesson is committed the moment it is written: the mistake already
  // happened, and there is nothing left for you to supply. A borrowed one has
  // to bring a precedent and an if-then, and until it does it stays a
  // candidate — captured, readable, and out of the queue. Writing it down is
  // not the same act as deciding to live by it.
  const ready = !isBorrowed(source) || Boolean(precedent && cue && response);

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
    committedAt: ready ? undefined : null,
  });

  return NextResponse.json({ entry, committed: ready }, { status: 201 });
}

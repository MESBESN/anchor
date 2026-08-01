import { NextRequest, NextResponse } from "next/server";
import { isValidSessionCookieValue, SESSION_COOKIE_NAME } from "@/lib/auth";
import { insertEntry, listEntries } from "@/lib/db";

async function requireSession(request: NextRequest) {
  const session = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  return isValidSessionCookieValue(session);
}

export async function GET(request: NextRequest) {
  if (!(await requireSession(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const entries = await listEntries();
  return NextResponse.json({ entries });
}

export async function POST(request: NextRequest) {
  if (!(await requireSession(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const lesson = body?.lesson?.trim();
  const quote = body?.quote?.trim();
  if (!lesson || !quote) {
    return NextResponse.json({ error: "lesson and quote are required" }, { status: 400 });
  }

  const entry = await insertEntry({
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

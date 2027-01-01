import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { setThemeItemDone } from "@/lib/themesDb";
import { isValidLocalDate } from "@/lib/work";

export const dynamic = "force-dynamic";

/** A book, chapter or video marked done on the browser's own day, or undone. */
export async function POST(request: NextRequest, { params }: { params: { clientId: string } }) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null);
  const done = body?.done === true;
  if (done && !isValidLocalDate(body?.localDate)) {
    return NextResponse.json({ error: "localDate must be a YYYY-MM-DD date" }, { status: 400 });
  }
  const item = await setThemeItemDone(userId, params.clientId, done ? body.localDate : null);
  if (!item) return NextResponse.json({ error: "No such book, chapter or video" }, { status: 404 });
  return NextResponse.json({ ok: true, item });
}

import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { commitEntry } from "@/lib/db";

/**
 * Move a captured candidate into the review queue.
 *
 * All three fields are required, and that is the feature. A borrowed lesson
 * arrives without the thing a lived one gets for free — an episode with a
 * consequence attached — so it has to supply a substitute before the schedule
 * will carry it: a time it nearly happened to you, and an if-then that gives
 * it a moment to fire in. A quote you cannot answer those about is a quote you
 * are not ready to live by, and it is better left in the pile than quietly
 * rehearsed for a year to no effect.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clientId: string }> },
) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { clientId } = await params;
  const body = await request.json().catch(() => null);
  const precedent = body?.precedent?.trim();
  const cue = body?.cue?.trim();
  const response = body?.response?.trim();

  if (!precedent || !cue || !response) {
    return NextResponse.json(
      { error: "A precedent, a cue and a response are all required to commit." },
      { status: 400 },
    );
  }

  const entry = await commitEntry({ userId, clientId, precedent, cue, response });
  if (!entry) {
    return NextResponse.json({ error: "No such entry." }, { status: 404 });
  }

  return NextResponse.json({ entry });
}

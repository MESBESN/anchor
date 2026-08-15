import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { commitEntry, entryExists } from "@/lib/db";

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
  if (entry) return NextResponse.json({ entry });

  // Nothing was committed. That is either an entry this account does not have,
  // or one already taken on — worth separating, because the second case means
  // the answers just typed were discarded and reporting success would hide it.
  const exists = await entryExists(userId, clientId);
  return exists
    ? NextResponse.json(
        { error: "You have already taken this one on. It cannot be rewritten." },
        { status: 409 },
      )
    : NextResponse.json({ error: "No such entry." }, { status: 404 });
}

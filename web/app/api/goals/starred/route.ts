import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { deleteGoalStarred, insertGoalStarred, recordStarredAttempt } from "@/lib/db";
import { isValidLocalDate } from "@/lib/work";

/** Starring a problem that beat you. */
export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const clientId = typeof body?.clientId === "string" ? body.clientId : "";
  const slug = typeof body?.slug === "string" ? body.slug : "";
  const stepNumber = Number(body?.step);
  const label = typeof body?.label === "string" ? body.label.trim() : "";

  if (!clientId || !slug || !Number.isInteger(stepNumber) || !label) {
    return NextResponse.json({ error: "A problem needs a name." }, { status: 400 });
  }

  await insertGoalStarred({ userId, clientId, goalSlug: slug, stepNumber, label });
  return NextResponse.json({ ok: true });
}

/**
 * What happened when it came back.
 *
 * Clearing means you produced it cold. Failing again counts an attempt and
 * leaves the star exactly where it was, which is the whole mechanism: the list
 * is a record of what you cannot do, and a star that cleared on a second
 * *look* rather than a second *proof* would make it a list of things you have
 * seen — which is the failure mode this entire section is built against.
 *
 * The day travels from the browser, because the day a problem was tried
 * belongs to where you were standing.
 */
export async function PATCH(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const clientId = typeof body?.clientId === "string" ? body.clientId : "";
  const cleared = body?.cleared === true;
  const triedOn = isValidLocalDate(body?.triedOn) ? body.triedOn : "";

  if (!clientId || !triedOn) {
    return NextResponse.json({ error: "Unknown problem." }, { status: 400 });
  }

  await recordStarredAttempt({ userId, clientId, cleared, triedOn });
  return NextResponse.json({ ok: true });
}

/** For the star that was a typo. A cleared one is not deleted, it is cleared. */
export async function DELETE(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const clientId = typeof body?.clientId === "string" ? body.clientId : "";
  if (!clientId) {
    return NextResponse.json({ error: "Unknown problem." }, { status: 400 });
  }

  await deleteGoalStarred(userId, clientId);
  return NextResponse.json({ ok: true });
}

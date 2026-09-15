import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import {
  insertPersonReminder,
  listPeople,
  listPersonNotes,
  listPersonReminders,
} from "@/lib/db";
import { buildPersonViews, nextReminder } from "@/lib/people";
import { isValidLocalDate } from "@/lib/work";

/**
 * Who is due, and what to say about them.
 *
 * The answer is derived from the delivered log every time and stored nowhere,
 * so this endpoint is safe to ask twice and a reinstall picks the rotation up
 * where it was rather than starting again from the top.
 *
 * The phone asks this, not the server's own cron. A daily reminder wants a
 * local hour, and the server does not know what hour it is where you are.
 */
export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [people, notes, delivered] = await Promise.all([
    listPeople(userId),
    listPersonNotes(userId),
    listPersonReminders(userId),
  ]);

  const due = nextReminder({
    people: buildPersonViews({ people, notes }),
    delivered,
  });

  return NextResponse.json({ due });
}

/**
 * Recording one that was delivered.
 *
 * The day comes from the phone, because the day a reminder belongs to is the
 * day it was shown on, in the zone it was shown in. One row per day: a second
 * device that wakes up and fires as well lands on the row already there
 * instead of moving the rotation twice.
 */
export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const clientId = typeof body?.clientId === "string" ? body.clientId : "";
  const personClientId =
    typeof body?.personClientId === "string" ? body.personClientId : "";
  const noteClientId = typeof body?.noteClientId === "string" ? body.noteClientId : "";
  const sentOn = isValidLocalDate(body?.sentOn) ? body.sentOn : "";

  if (!clientId || !personClientId || !noteClientId || !sentOn) {
    return NextResponse.json({ error: "Incomplete reminder." }, { status: 400 });
  }

  await insertPersonReminder({ userId, clientId, personClientId, noteClientId, sentOn });
  return NextResponse.json({ ok: true });
}

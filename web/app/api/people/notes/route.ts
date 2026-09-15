import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { deletePersonNote, personExists, upsertPersonNote } from "@/lib/db";
import { parseNoteLine } from "@/lib/people";

type IncomingNote = {
  clientId?: unknown;
  parentClientId?: unknown;
  /** The raw line as typed, sigil and all. The server does the reading. */
  text?: unknown;
  position?: unknown;
};

/**
 * The map saves whole, not line by line.
 *
 * Tab, Shift+Tab, typing and marking a line with # all change the same
 * structure, so sending the structure is simpler than describing the edit —
 * and it makes the save idempotent, which is what lets it fire on a debounce
 * without any risk of a half-applied map.
 *
 * The sigil is read here rather than in the browser. The editor sends the
 * line as typed; the server decides what it means. That way the stored title
 * never carries a stray `#`, and the browser and the server cannot disagree
 * about which sentences the reminder may choose from.
 */
export async function PUT(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const personClientId =
    typeof body?.personClientId === "string" ? body.personClientId : "";
  if (!personClientId || !(await personExists(userId, personClientId))) {
    return NextResponse.json({ error: "Unknown person." }, { status: 400 });
  }

  const notes: IncomingNote[] = Array.isArray(body?.notes) ? body.notes : [];
  const removed: string[] = Array.isArray(body?.removed)
    ? body.removed.filter((id: unknown): id is string => typeof id === "string")
    : [];

  const known = new Set(
    notes.map((n) => (typeof n.clientId === "string" ? n.clientId : "")).filter(Boolean),
  );

  let saved = 0;
  for (let i = 0; i < notes.length; i++) {
    const note = notes[i];
    const clientId = typeof note.clientId === "string" ? note.clientId : "";
    const raw = typeof note.text === "string" ? note.text : "";
    const parsed = parseNoteLine(raw);
    if (!clientId || !parsed.title) continue;

    // A parent missing from this payload would orphan the line, which reads as
    // a branch appearing out of nowhere. Falling back to the root is the
    // honest repair.
    const parent =
      typeof note.parentClientId === "string" && known.has(note.parentClientId)
        ? note.parentClientId
        : null;

    await upsertPersonNote({
      userId,
      clientId,
      personClientId,
      parentClientId: parent,
      title: parsed.title,
      position: typeof note.position === "number" ? note.position : i,
      reminder: parsed.reminder,
    });
    saved += 1;
  }

  for (const clientId of removed) {
    await deletePersonNote(userId, clientId);
  }

  return NextResponse.json({ ok: true, saved, removed: removed.length });
}

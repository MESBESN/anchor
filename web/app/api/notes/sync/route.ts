import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { readNotePayload } from "@/lib/notes";
import { ensureThoughtNotesTable, listAllNotesForSync, upsertThoughtNote } from "@/lib/notesDb";

/**
 * Two-way Notes sync for Android (same shape as /api/jar/sync):
 * dirty notes go up, last-write-wins settles edits, and all notes (including
 * tombstones and server-generated AI analyses) come back down.
 */
export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await ensureThoughtNotesTable();
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }

  const incoming = Array.isArray((body as Record<string, unknown>).notes)
    ? ((body as Record<string, unknown>).notes as unknown[]).slice(0, 200)
    : [];

  for (const raw of incoming) {
    const payload = readNotePayload(raw);
    if (payload) await upsertThoughtNote({ userId, ...payload });
  }

  const notes = await listAllNotesForSync(userId);
  return NextResponse.json({ notes });
}

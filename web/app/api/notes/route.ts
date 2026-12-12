import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { readNotePayload } from "@/lib/notes";
import { listActiveNotes, upsertThoughtNote } from "@/lib/notesDb";

export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const notes = await listActiveNotes(userId);
    return NextResponse.json({ notes });
  } catch (err) {
    console.error("[api/notes] GET error:", err);
    return NextResponse.json({ error: "Could not load notes." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const raw = await request.json().catch(() => null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }

  const clientId =
    typeof (raw as Record<string, unknown>).clientId === "string" &&
    ((raw as Record<string, unknown>).clientId as string).trim()
      ? ((raw as Record<string, unknown>).clientId as string).trim()
      : crypto.randomUUID();

  const payload = readNotePayload({ ...(raw as Record<string, unknown>), clientId });
  if (!payload) return NextResponse.json({ error: "Invalid note payload" }, { status: 400 });

  try {
    const note = await upsertThoughtNote({ userId, ...payload, forceOverwrite: true });
    return NextResponse.json({ note });
  } catch (err) {
    console.error("[api/notes] POST error:", err);
    return NextResponse.json({ error: "Could not save your note." }, { status: 500 });
  }
}

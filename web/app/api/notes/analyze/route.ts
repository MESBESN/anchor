import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { analyzeThoughtNote } from "@/lib/noteAi";
import { noteContentHash, readNotePayload } from "@/lib/notes";
import { getNoteByClientId, saveNoteAnalysis, upsertThoughtNote } from "@/lib/notesDb";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const raw = await request.json().catch(() => null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  const obj = raw as Record<string, unknown>;

  let clientId = typeof obj.clientId === "string" ? obj.clientId.trim() : "";
  if (!clientId) clientId = crypto.randomUUID();

  try {
    let note = await getNoteByClientId(userId, clientId);

    // If the caller sent current draft fields, persist them first so analyzing
    // an unsaved draft or mobile edit never analyzes stale text.
    if (typeof obj.body === "string") {
      const payload = readNotePayload({ ...obj, clientId });
      if (!payload) return NextResponse.json({ error: "Invalid note payload" }, { status: 400 });
      note = await upsertThoughtNote({ userId, ...payload, forceOverwrite: true });
    }

    if (!note || note.deleted_at) {
      return NextResponse.json({ error: "Note not found" }, { status: 404 });
    }

    const result = await analyzeThoughtNote({
      field: note.field,
      title: note.title,
      body: note.body,
      oidcToken: request.headers.get("x-vercel-oidc-token"),
    });

    if (!result.ok) {
      const status = result.code === "EMPTY" ? 400 : result.code === "NOT_CONFIGURED" ? 503 : 502;
      return NextResponse.json({ error: result.error, code: result.code }, { status });
    }

    const analyzedBodyHash = noteContentHash(note.field, note.body);
    const updated = await saveNoteAnalysis({
      userId,
      clientId: note.client_id,
      analysis: result.analysis,
      analyzedBodyHash,
    });

    return NextResponse.json({ note: updated ?? note, analysis: result.analysis });
  } catch (err) {
    console.error("[api/notes/analyze] unexpected error:", err);
    return NextResponse.json(
      { error: "Unexpected server error while analyzing note." },
      { status: 500 },
    );
  }
}

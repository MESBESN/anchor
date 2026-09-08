import { NextRequest, NextResponse } from "next/server";
import { del } from "@vercel/blob";
import { resolveUserId } from "@/lib/currentUser";
import { deletePerson, getPerson, insertPerson, listPeople, updatePerson } from "@/lib/db";

export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const clientId = typeof body?.clientId === "string" ? body.clientId : "";
  if (!name || !clientId) {
    return NextResponse.json({ error: "A name is required." }, { status: 400 });
  }

  const existing = await listPeople(userId);
  const person = await insertPerson({ userId, clientId, name, position: existing.length });
  return NextResponse.json({ person });
}

/** Renaming, and archiving or bringing back. */
export async function PATCH(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const clientId = typeof body?.clientId === "string" ? body.clientId : "";
  if (!clientId) {
    return NextResponse.json({ error: "Unknown person." }, { status: 400 });
  }

  const name = typeof body?.name === "string" ? body.name.trim() : undefined;
  const archived = typeof body?.archived === "boolean" ? body.archived : undefined;
  if (name === "") {
    return NextResponse.json({ error: "A name is required." }, { status: 400 });
  }

  await updatePerson({ userId, clientId, name, archived });
  return NextResponse.json({ ok: true });
}

/**
 * Deleting a person, their map, and their photo.
 *
 * Archiving is what you want for someone you have stopped adding to; this is
 * for an entry that should not be on the page at all. The rows are
 * tombstoned, not dropped, so the phone stops showing them on the next pull
 * rather than keeping a copy of something the website no longer has. The
 * photo is a blob and is genuinely removed, since nothing can reach it once
 * the row it hung from is gone.
 */
export async function DELETE(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const clientId = typeof body?.clientId === "string" ? body.clientId : "";
  if (!clientId) {
    return NextResponse.json({ error: "Unknown person." }, { status: 400 });
  }

  const person = await getPerson(userId, clientId);
  await deletePerson(userId, clientId);
  if (person?.photo_url) {
    await del(person.photo_url).catch(() => {});
  }
  return NextResponse.json({ ok: true });
}

import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { deleteProject, insertProject, listProjects, updateProject } from "@/lib/db";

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

  const existing = await listProjects(userId);
  const project = await insertProject({
    userId,
    clientId,
    name,
    position: existing.length,
  });
  return NextResponse.json({ project });
}

/** Renaming, and finishing or reopening. */
export async function PATCH(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const clientId = typeof body?.clientId === "string" ? body.clientId : "";
  if (!clientId) {
    return NextResponse.json({ error: "Unknown project." }, { status: 400 });
  }

  const name = typeof body?.name === "string" ? body.name.trim() : undefined;
  const finished = typeof body?.finished === "boolean" ? body.finished : undefined;
  if (name === "" ) {
    return NextResponse.json({ error: "A name is required." }, { status: 400 });
  }

  await updateProject({ userId, clientId, name, finished });
  return NextResponse.json({ ok: true });
}

/**
 * Deleting a project, its goals and its notes.
 *
 * Finishing is what you want for a project you did; this is for one that
 * should not be on the page at all. The rows are tombstoned, not dropped, so
 * the phone stops showing it on the next pull rather than keeping a copy of
 * something the website no longer has.
 */
export async function DELETE(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const clientId = typeof body?.clientId === "string" ? body.clientId : "";
  if (!clientId) {
    return NextResponse.json({ error: "Unknown project." }, { status: 400 });
  }

  await deleteProject(userId, clientId);
  return NextResponse.json({ ok: true });
}

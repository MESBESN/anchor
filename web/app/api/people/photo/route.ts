import { NextRequest, NextResponse } from "next/server";
import { put, del } from "@vercel/blob";
import { resolveUserId } from "@/lib/currentUser";
import { getPerson, updatePerson } from "@/lib/db";

// The same path the profile picture takes, pointed at a person instead. A
// face is the fastest way to know whose map you are looking at, and it is the
// only thing here that is not text.

const MAX_BYTES = 5 * 1024 * 1024; // 5MB
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const clientId = form?.get("clientId");
  if (typeof clientId !== "string" || !clientId) {
    return NextResponse.json({ error: "Unknown person." }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
  }
  if (!ALLOWED_TYPES.has(file.type)) {
    return NextResponse.json({ error: "Use a JPEG, PNG, WebP, or GIF image." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "Image is too large (max 5MB)." }, { status: 400 });
  }

  const person = await getPerson(userId, clientId);
  if (!person) {
    return NextResponse.json({ error: "Unknown person." }, { status: 400 });
  }

  const extension = file.type.split("/")[1] ?? "jpg";
  const blob = await put(`people/${userId}-${clientId}-${Date.now()}.${extension}`, file, {
    access: "public",
    addRandomSuffix: true,
  });

  await updatePerson({ userId, clientId, photoUrl: blob.url });

  // Only after the row points at the new blob, so a failed write never leaves
  // the page showing a photo that has already been deleted.
  if (person.photo_url) {
    await del(person.photo_url).catch(() => {});
  }

  return NextResponse.json({ url: blob.url });
}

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
  if (person?.photo_url) {
    await del(person.photo_url).catch(() => {});
  }
  await updatePerson({ userId, clientId, photoUrl: null });
  return NextResponse.json({ ok: true });
}

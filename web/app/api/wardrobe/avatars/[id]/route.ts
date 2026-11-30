import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { parsePositiveInt } from "@/lib/wardrobeAuth";
import { deleteWardrobeAssets } from "@/lib/wardrobeBlob";
import {
  deleteWardrobeAvatar,
  getWardrobeAvatar,
  setActiveAvatar,
  updateWardrobeAvatar,
} from "@/lib/wardrobeDb";

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = parsePositiveInt(params.id);
  if (!id) return NextResponse.json({ error: "Invalid avatar id." }, { status: 400 });

  const avatar = await getWardrobeAvatar(userId, id);
  if (!avatar) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return NextResponse.json({ avatar });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = parsePositiveInt(params.id);
  if (!id) return NextResponse.json({ error: "Invalid avatar id." }, { status: 400 });

  const existing = await getWardrobeAvatar(userId, id);
  if (!existing) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const raw = body as Record<string, unknown>;

  let updated = existing;
  if (typeof raw.label === "string" && raw.label.trim()) {
    const next = await updateWardrobeAvatar(userId, id, { label: raw.label.trim().slice(0, 80) });
    if (next) updated = next;
  }

  if (raw.setActive === true) {
    await setActiveAvatar(userId, id);
  }

  return NextResponse.json({ avatar: updated, activeAvatarId: raw.setActive === true ? id : undefined });
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = parsePositiveInt(params.id);
  if (!id) return NextResponse.json({ error: "Invalid avatar id." }, { status: 400 });

  const paths = await deleteWardrobeAvatar(userId, id);
  if (paths.length > 0) {
    await deleteWardrobeAssets(paths).catch(() => undefined);
  }
  return NextResponse.json({ ok: true });
}

import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { parsePositiveInt } from "@/lib/wardrobeAuth";
import { deleteWardrobeAssets } from "@/lib/wardrobeBlob";
import { isFitType, isGarmentCategory, isOwnedWardrobePath, readSafeHttpUrl } from "@/lib/wardrobeCore";
import {
  deleteWardrobeGarment,
  getWardrobeGarment,
  updateWardrobeGarment,
} from "@/lib/wardrobeDb";

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = parsePositiveInt(params.id);
  if (!id) return NextResponse.json({ error: "Invalid garment id." }, { status: 400 });

  const existing = await getWardrobeGarment(userId, id);
  if (!existing) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const raw = body as Record<string, unknown>;

  const patch: Record<string, unknown> = {};
  if (typeof raw.name === "string" && raw.name.trim()) patch.name = raw.name.trim().slice(0, 120);
  if (raw.category !== undefined) {
    if (!isGarmentCategory(raw.category)) return NextResponse.json({ error: "Invalid category." }, { status: 400 });
    patch.category = raw.category;
  }
  if (raw.fitType !== undefined) {
    if (!isFitType(raw.fitType)) return NextResponse.json({ error: "Invalid fit." }, { status: 400 });
    patch.fitType = raw.fitType;
  }
  if (raw.backPath !== undefined) {
    if (raw.backPath === null || raw.backPath === "") {
      patch.backPath = null;
    } else if (isOwnedWardrobePath(userId, raw.backPath)) {
      patch.backPath = raw.backPath;
    } else {
      return NextResponse.json({ error: "Invalid back image path." }, { status: 400 });
    }
  }
  if (raw.sizeLabel !== undefined) {
    patch.sizeLabel = typeof raw.sizeLabel === "string" && raw.sizeLabel.trim() ? raw.sizeLabel.trim().slice(0, 32) : null;
  }
  if (raw.colorNote !== undefined) {
    patch.colorNote = typeof raw.colorNote === "string" && raw.colorNote.trim() ? raw.colorNote.trim().slice(0, 60) : null;
  }
  if (raw.fabricNote !== undefined) {
    patch.fabricNote = typeof raw.fabricNote === "string" && raw.fabricNote.trim() ? raw.fabricNote.trim().slice(0, 120) : null;
  }
  if (raw.sourceUrl !== undefined) {
    const safeUrl = readSafeHttpUrl(raw.sourceUrl);
    if (safeUrl === undefined) return NextResponse.json({ error: "Invalid source URL." }, { status: 400 });
    patch.sourceUrl = safeUrl;
  }

  const updated = await updateWardrobeGarment(userId, id, patch);
  return NextResponse.json({ garment: updated });
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = parsePositiveInt(params.id);
  if (!id) return NextResponse.json({ error: "Invalid garment id." }, { status: 400 });

  const paths = await deleteWardrobeGarment(userId, id);
  if (paths.length > 0) {
    await deleteWardrobeAssets(paths).catch(() => undefined);
  }
  return NextResponse.json({ ok: true });
}

import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { wardrobeStorageMode } from "@/lib/wardrobeBlob";
import { readProfileInput } from "@/lib/wardrobeCore";
import { getWardrobeProfile, upsertWardrobeProfile } from "@/lib/wardrobeDb";

export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const profile = await getWardrobeProfile(userId);
  return NextResponse.json({
    profile,
    storageMode: wardrobeStorageMode(),
  });
}

export async function PUT(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const parsed = readProfileInput(body as Record<string, unknown>);
  if (!parsed) {
    return NextResponse.json(
      { error: "Measurements must be realistic centimeter values (height 100–240 cm)." },
      { status: 400 },
    );
  }
  const profile = await upsertWardrobeProfile(userId, parsed);
  return NextResponse.json({ profile });
}

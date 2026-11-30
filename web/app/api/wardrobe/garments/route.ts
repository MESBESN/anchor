import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { readGarmentInput } from "@/lib/wardrobeCore";
import {
  createWardrobeGarment,
  listImportableJarGoals,
  listWardrobeGarments,
} from "@/lib/wardrobeDb";

export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [garments, jarGoals] = await Promise.all([
    listWardrobeGarments(userId),
    listImportableJarGoals(userId),
  ]);

  return NextResponse.json({ garments, jarGoals });
}

export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const input = readGarmentInput(body as Record<string, unknown>, userId);
  if (!input) {
    return NextResponse.json(
      { error: "Provide a garment name, valid category, and uploaded front photo." },
      { status: 400 },
    );
  }
  const garment = await createWardrobeGarment(userId, input);
  return NextResponse.json({ garment }, { status: 201 });
}

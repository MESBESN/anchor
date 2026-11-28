import { NextRequest, NextResponse } from "next/server";
import { put } from "@vercel/blob";
import { resolveUserId } from "@/lib/currentUser";

// A goal's photo goes up before the goal is saved, so a new goal can carry its
// photo from its first save: the route answers with the URL and the save names
// it. The save is what deletes the photo it replaces.

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "No photo uploaded." }, { status: 400 });
  if (!ALLOWED_TYPES.has(file.type)) return NextResponse.json({ error: "Use a JPEG, PNG or WebP photo." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "Photo is too large (max 5MB)." }, { status: 400 });

  const extension = file.type.split("/")[1] ?? "jpg";
  const blob = await put(`jar/${userId}-${Date.now()}.${extension}`, file, { access: "public", addRandomSuffix: true });
  return NextResponse.json({ url: blob.url });
}

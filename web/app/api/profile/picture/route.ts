import { NextRequest, NextResponse } from "next/server";
import { put, del } from "@vercel/blob";
import { resolveUserId } from "@/lib/currentUser";
import { getUserById, setProfilePicture } from "@/lib/db";

const MAX_BYTES = 5 * 1024 * 1024; // 5MB
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
  }
  if (!ALLOWED_TYPES.has(file.type)) {
    return NextResponse.json({ error: "Use a JPEG, PNG, WebP, or GIF image." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "Image is too large (max 5MB)." }, { status: 400 });
  }

  const extension = file.type.split("/")[1] ?? "jpg";
  const blob = await put(`profile-pictures/${userId}-${Date.now()}.${extension}`, file, {
    access: "public",
    addRandomSuffix: true,
  });

  const previous = await getUserById(userId);
  await setProfilePicture(userId, blob.url);

  if (previous?.profile_picture_url) {
    await del(previous.profile_picture_url).catch(() => {});
  }

  return NextResponse.json({ url: blob.url });
}

export async function DELETE(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await getUserById(userId);
  if (user?.profile_picture_url) {
    await del(user.profile_picture_url).catch(() => {});
  }
  await setProfilePicture(userId, null);
  return NextResponse.json({ ok: true });
}

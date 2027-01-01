import { NextRequest, NextResponse } from "next/server";
import { del } from "@vercel/blob";
import { SESSION_COOKIE_NAME } from "@/lib/auth";
import { resolveUserId } from "@/lib/currentUser";
import { deleteUserAndData, getUserById } from "@/lib/db";
import { deleteEntryPhotosOf } from "@/lib/entryPhotoBlob";
import { deleteWardrobeAssets } from "@/lib/wardrobeBlob";
import { listAllWardrobeBlobPaths } from "@/lib/wardrobeDb";

/**
 * Deletes the signed-in account and all of its data. The browser (session
 * cookie) and the phone (Bearer token) both call it. The body has to repeat
 * the account's email, so a stray request cannot delete anything.
 */
export async function DELETE(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const user = await getUserById(userId);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const typed = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (typed !== user.email.toLowerCase()) {
    return NextResponse.json({ error: "Type your email exactly to confirm." }, { status: 400 });
  }

  const wardrobePaths = await listAllWardrobeBlobPaths(userId).catch(() => []);
  const files = await deleteUserAndData(userId);
  // The account is already gone; a file that will not delete is not a reason to say otherwise.
  if (files.length > 0) await del(files).catch(() => undefined);
  if (wardrobePaths.length > 0) await deleteWardrobeAssets(wardrobePaths).catch(() => undefined);
  await deleteEntryPhotosOf(userId).catch(() => undefined);

  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, "", { maxAge: 0, path: "/" });
  return response;
}

// The phone sends POST: Android's HTTP client refuses a body on DELETE.
export const POST = DELETE;

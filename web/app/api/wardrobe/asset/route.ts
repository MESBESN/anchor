import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { getWardrobeAsset, wardrobeStorageMode } from "@/lib/wardrobeBlob";
import { isOwnedWardrobePath } from "@/lib/wardrobeCore";

export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (wardrobeStorageMode() === "unconfigured") {
    return NextResponse.json({ error: "Wardrobe storage is not configured." }, { status: 503 });
  }

  const pathname = request.nextUrl.searchParams.get("path");
  if (!isOwnedWardrobePath(userId, pathname)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const asset = await getWardrobeAsset(pathname);
  if (!asset) {
    return NextResponse.json({ error: "Asset not found." }, { status: 404 });
  }

  const body = Buffer.isBuffer(asset.stream) ? new Uint8Array(asset.stream) : asset.stream;
  const headers: Record<string, string> = {
    "Content-Type": asset.contentType,
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
  };
  if (asset.size !== undefined) {
    headers["Content-Length"] = String(asset.size);
  }
  return new NextResponse(body, { status: 200, headers });
}

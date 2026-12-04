import { NextRequest, NextResponse } from "next/server";
import { resolveWardrobeWorker } from "@/lib/wardrobeAuth";
import { getWardrobeAsset, headWardrobeAsset, wardrobeStorageMode } from "@/lib/wardrobeBlob";
import { isOwnedWardrobePath } from "@/lib/wardrobeCore";

export async function HEAD(request: NextRequest) {
  const auth = await resolveWardrobeWorker(request);
  if (!auth) return NextResponse.json({ error: "Unauthorized worker" }, { status: 401 });

  if (wardrobeStorageMode() === "unconfigured") {
    return NextResponse.json({ error: "Wardrobe storage is not configured." }, { status: 503 });
  }

  const pathname = request.nextUrl.searchParams.get("path");
  if (!isOwnedWardrobePath(auth.userId, pathname)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const meta = await headWardrobeAsset(pathname);
  if (!meta) {
    return NextResponse.json({ error: "Asset not found." }, { status: 404 });
  }

  return new NextResponse(null, {
    status: 200,
    headers: {
      "Content-Type": meta.contentType,
      "Content-Length": String(meta.size),
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(request: NextRequest) {
  const auth = await resolveWardrobeWorker(request);
  if (!auth) return NextResponse.json({ error: "Unauthorized worker" }, { status: 401 });

  if (wardrobeStorageMode() === "unconfigured") {
    return NextResponse.json({ error: "Wardrobe storage is not configured." }, { status: 503 });
  }

  const pathname = request.nextUrl.searchParams.get("path");
  if (!isOwnedWardrobePath(auth.userId, pathname)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const asset = await getWardrobeAsset(pathname);
  if (!asset) {
    return NextResponse.json({ error: "Asset not found." }, { status: 404 });
  }

  const body = Buffer.isBuffer(asset.stream) ? new Uint8Array(asset.stream) : asset.stream;
  const headers: Record<string, string> = {
    "Content-Type": asset.contentType,
    "Cache-Control": "no-store",
  };
  if (asset.size !== undefined) {
    headers["Content-Length"] = String(asset.size);
  }
  return new NextResponse(body, { status: 200, headers });
}

import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import {
  getWardrobeAsset,
  headWardrobeAsset,
  type WardrobeAssetRange,
  wardrobeStorageMode,
} from "@/lib/wardrobeBlob";
import { isOwnedWardrobePath } from "@/lib/wardrobeCore";

const MAX_RANGE_CHUNK_BYTES = 4 * 1024 * 1024;

function parseByteRange(header: string | null): WardrobeAssetRange | null {
  if (!header) return null;
  const match = header.trim().match(/^bytes=(\d+)-(\d+)$/i);
  if (!match) return null;
  const start = Number(match[1]);
  const end = Number(match[2]);
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    end < start ||
    end - start + 1 > MAX_RANGE_CHUNK_BYTES
  ) {
    return null;
  }
  return { start, end };
}

export async function HEAD(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (wardrobeStorageMode() === "unconfigured") {
    return NextResponse.json({ error: "Wardrobe storage is not configured." }, { status: 503 });
  }

  const pathname = request.nextUrl.searchParams.get("path");
  if (!isOwnedWardrobePath(userId, pathname)) {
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
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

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

  const range = parseByteRange(request.headers.get("range"));
  const asset = await getWardrobeAsset(pathname, range ?? undefined);
  if (!asset) {
    return NextResponse.json({ error: "Asset not found." }, { status: 404 });
  }

  const body = Buffer.isBuffer(asset.stream) ? new Uint8Array(asset.stream) : asset.stream;
  const headers: Record<string, string> = {
    "Content-Type": asset.contentType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
  };
  if (asset.size !== undefined) {
    headers["Content-Length"] = String(asset.size);
  }
  if (asset.isPartial && asset.contentRange) {
    headers["Content-Range"] = asset.contentRange;
    return new NextResponse(body, { status: 206, headers });
  }
  return new NextResponse(body, { status: 200, headers });
}

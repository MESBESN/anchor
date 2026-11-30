import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import {
  getPrivateBlobToken,
  putWardrobeAsset,
  wardrobeStorageMode,
} from "@/lib/wardrobeBlob";
import { inferContentType, isOwnedWardrobePath } from "@/lib/wardrobeCore";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_LOCAL_SPLAT_BYTES = 45 * 1024 * 1024;
const MAX_LOCAL_VIDEO_BYTES = 250 * 1024 * 1024;

const IMAGE_EXTS = new Set(["jpg", "jpeg", "png", "webp"]);
const SPLAT_EXTS = new Set(["spz", "splat", "ply"]);
const VIDEO_EXTS = new Set(["mp4", "mov", "webm"]);

function fileExt(name: string): string {
  const idx = name.lastIndexOf(".");
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : "";
}

export async function POST(request: NextRequest) {
  const mode = wardrobeStorageMode();
  if (mode === "unconfigured") {
    return NextResponse.json(
      { error: "Wardrobe private storage is not configured (WARDROBE_BLOB_READ_WRITE_TOKEN)." },
      { status: 503 },
    );
  }

  const contentType = request.headers.get("content-type") || "";

  // Direct client-to-Blob flow (@vercel/blob/client) for large 360 videos & .spz models.
  if (contentType.includes("application/json")) {
    if (mode !== "vercel-private") {
      return NextResponse.json(
        { error: "Direct Blob client uploads require WARDROBE_BLOB_READ_WRITE_TOKEN." },
        { status: 400 },
      );
    }

    const body = (await request.json().catch(() => null)) as HandleUploadBody | null;
    if (!body || typeof body !== "object" || !("type" in body)) {
      return NextResponse.json({ error: "Invalid upload payload." }, { status: 400 });
    }

    let authedUserId: number | null = null;
    if (body.type === "blob.generate-client-token") {
      authedUserId = await resolveUserId(request);
      if (!authedUserId) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    try {
      const jsonResponse = await handleUpload({
        body,
        request,
        token: getPrivateBlobToken(),
        onBeforeGenerateToken: async (pathname) => {
          if (!authedUserId || !isOwnedWardrobePath(authedUserId, pathname)) {
            throw new Error("Unauthorized upload path.");
          }
          const ext = fileExt(pathname);
          if (!IMAGE_EXTS.has(ext) && !SPLAT_EXTS.has(ext) && !VIDEO_EXTS.has(ext)) {
            throw new Error("Unsupported file type.");
          }
          return {
            allowedContentTypes: [
              "image/jpeg",
              "image/png",
              "image/webp",
              "video/mp4",
              "video/quicktime",
              "video/webm",
              "application/octet-stream",
            ],
            maximumSizeInBytes: VIDEO_EXTS.has(ext)
              ? MAX_LOCAL_VIDEO_BYTES
              : SPLAT_EXTS.has(ext)
                ? 80 * 1024 * 1024
                : MAX_IMAGE_BYTES,
            addRandomSuffix: false,
          };
        },
        onUploadCompleted: async () => {
          // Avatar/Garment creation explicitly commits the uploaded pathname.
        },
      });
      return NextResponse.json(jsonResponse);
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Upload authorization failed." },
        { status: 400 },
      );
    }
  }

  // Multipart upload: garment images in all modes, plus local-dev videos/splats.
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const kind = String(form?.get("kind") || "garment");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
  }

  const ext = fileExt(file.name);
  let folder = "garments";
  let maxBytes = MAX_IMAGE_BYTES;

  if (kind === "garment") {
    if (!IMAGE_EXTS.has(ext)) {
      return NextResponse.json({ error: "Use a JPEG, PNG, or WebP garment photo." }, { status: 400 });
    }
  } else if (kind === "splat") {
    if (!SPLAT_EXTS.has(ext)) {
      return NextResponse.json({ error: "Use a .spz, .splat, or .ply 3D model." }, { status: 400 });
    }
    folder = "avatars";
    maxBytes = MAX_LOCAL_SPLAT_BYTES;
  } else if (kind === "video") {
    if (!VIDEO_EXTS.has(ext)) {
      return NextResponse.json({ error: "Use an MP4, MOV, or WebM 360° video." }, { status: 400 });
    }
    folder = "captures";
    maxBytes = MAX_LOCAL_VIDEO_BYTES;
  } else {
    return NextResponse.json({ error: "Invalid upload kind." }, { status: 400 });
  }

  if (file.size <= 0 || file.size > maxBytes) {
    return NextResponse.json(
      { error: `File must be under ${Math.round(maxBytes / (1024 * 1024))} MB.` },
      { status: 400 },
    );
  }

  const pathname = `wardrobe/${userId}/${folder}/${Date.now()}-${randomBytes(4).toString("hex")}.${ext}`;
  const resolvedType = file.type || inferContentType(pathname);
  await putWardrobeAsset(pathname, file, resolvedType);

  return NextResponse.json({ path: pathname, contentType: resolvedType });
}

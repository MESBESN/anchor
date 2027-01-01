import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { getEntry, setEntryPhoto } from "@/lib/db";
import {
  entryPhotoPath,
  entryPhotoUrl,
  isOwnedEntryPhotoPath,
  MAX_PHOTO_BYTES,
  MAX_THUMB_BYTES,
  readPalette,
} from "@/lib/entryPhoto";
import { entryPhotoStorageMode, getEntryPhoto, putEntryPhoto } from "@/lib/entryPhotoBlob";
import { verifyEntryPhotoSignature } from "@/lib/entryPhotoSign";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" };

/** The first bytes of the file really are the image type it claims. */
function looksLike(ext: string, buf: Buffer): boolean {
  if (ext === "jpg") return buf[0] === 0xff && buf[1] === 0xd8;
  if (ext === "png") return buf[0] === 0x89 && buf[1] === 0x50;
  return buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP";
}

async function readImage(form: FormData, field: string, maxBytes: number) {
  const file = form.get(field);
  if (!(file instanceof Blob) || file.size === 0) return { error: `${field} is missing` };
  if (file.size > maxBytes) return { error: `${field} is too large` };
  const ext = TYPES[file.type];
  if (!ext) return { error: `${field} must be WebP, JPEG or PNG` };
  const buf = Buffer.from(await file.arrayBuffer());
  if (!looksLike(ext, buf)) return { error: `${field} is not a ${ext} image` };
  return { buf, ext };
}

const int = (v: FormDataEntryValue | null) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n < 20000 ? n : null;
};

/**
 * Attach a photo to a lesson. Both clients resize before sending (long edge
 * 1600 px and a 400 px thumbnail, about 80% quality) and work out the palette
 * from the pixels they already hold, so the server only checks and stores —
 * no image library on the server, nothing slow in the request.
 *
 * Form fields: clientId, full, thumb, palette (JSON array of hex), width,
 * height, updatedAt (ISO; when the photo was chosen, so the newer one wins).
 */
export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (entryPhotoStorageMode() === "unconfigured") {
    return NextResponse.json({ error: "Photo storage is not configured." }, { status: 503 });
  }

  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Expected a form upload" }, { status: 400 });

  const clientId = String(form.get("clientId") ?? "");
  const entry = clientId ? await getEntry(userId, clientId) : null;
  if (!entry) return NextResponse.json({ error: "No such entry" }, { status: 404 });

  const full = await readImage(form, "full", MAX_PHOTO_BYTES);
  if ("error" in full) return NextResponse.json({ error: full.error }, { status: 400 });
  const thumb = await readImage(form, "thumb", MAX_THUMB_BYTES);
  if ("error" in thumb) return NextResponse.json({ error: thumb.error }, { status: 400 });
  const palette = readPalette(form.get("palette"));
  if (!palette) return NextResponse.json({ error: "palette must be a list of hex colours" }, { status: 400 });

  const rawUpdated = String(form.get("updatedAt") ?? "");
  const updated = Number.isNaN(Date.parse(rawUpdated)) ? new Date() : new Date(rawUpdated);
  // A clock far in the future would freeze the photo forever; cap it at now.
  const updatedAt = new Date(Math.min(updated.getTime(), Date.now())).toISOString();

  const stamp = Date.now();
  const path = entryPhotoPath(userId, entry.client_id, stamp, "full", full.ext);
  const thumbPath = entryPhotoPath(userId, entry.client_id, stamp, "thumb", thumb.ext);
  await putEntryPhoto(path, full.buf);
  await putEntryPhoto(thumbPath, thumb.buf);

  const row = await setEntryPhoto({
    userId,
    clientId: entry.client_id,
    path,
    thumbPath,
    width: int(form.get("width")),
    height: int(form.get("height")),
    palette: JSON.stringify(palette),
    updatedAt,
  });
  const current = row ?? (await getEntry(userId, entry.client_id))!;
  return NextResponse.json({
    ok: true,
    // False when a newer photo from another device was already attached.
    applied: Boolean(row),
    photo: {
      path: current.photo_path,
      thumbPath: current.photo_thumb_path,
      width: current.photo_width,
      height: current.photo_height,
      palette: current.photo_palette,
      updatedAt: current.photo_updated_at,
      url: entryPhotoUrl(current.photo_path),
      thumbUrl: entryPhotoUrl(current.photo_thumb_path),
    },
  });
}

/**
 * Serve a photo to its owner (session cookie or phone Bearer token), or to
 * anyone holding a fresh signed link (web push images). Paths carry a
 * timestamp and are never overwritten, so they cache for good.
 */
export async function GET(request: NextRequest) {
  const pathname = request.nextUrl.searchParams.get("path") ?? "";
  const userId = await resolveUserId(request);
  const owner = userId !== null && isOwnedEntryPhotoPath(userId, pathname);
  const signed =
    !owner &&
    /^entries\/\d+\//.test(pathname) &&
    isOwnedEntryPhotoPath(Number(pathname.split("/")[1]), pathname) &&
    (await verifyEntryPhotoSignature(
      pathname,
      request.nextUrl.searchParams.get("exp"),
      request.nextUrl.searchParams.get("sig"),
    ));
  if (!owner && !signed) {
    return NextResponse.json({ error: userId ? "Forbidden" : "Unauthorized" }, { status: userId ? 403 : 401 });
  }

  const photo = await getEntryPhoto(pathname);
  if (!photo) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(photo.body as BodyInit, {
    status: 200,
    headers: {
      "Content-Type": photo.contentType,
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

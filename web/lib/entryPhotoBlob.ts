import { del, get, list, put } from "@vercel/blob";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

// Private storage for lesson photos, the same way wardrobeBlob.ts stores
// garments: a private Vercel Blob store in production, a local folder in dev.
//
// Its own token so the photos can live in their own store; without one it
// falls back to the wardrobe store's token, so one private store is enough.
// Files are never deleted here: a replaced photo leaves its old files behind,
// which is cheap and keeps the branch preview (which shares the live data)
// from ever removing anything.

const LOCAL_ROOT = path.resolve(process.cwd(), ".entry-photos-local");

function privateToken(): string | undefined {
  const t =
    process.env.ENTRY_PHOTO_BLOB_READ_WRITE_TOKEN?.trim() ||
    process.env.WARDROBE_BLOB_READ_WRITE_TOKEN?.trim();
  return t ? t : undefined;
}

export type EntryPhotoStorageMode = "vercel-private" | "local-dev" | "unconfigured";

export function entryPhotoStorageMode(): EntryPhotoStorageMode {
  if (privateToken()) return "vercel-private";
  if (process.env.NODE_ENV !== "production") return "local-dev";
  return "unconfigured";
}

function localFile(pathname: string): string {
  const abs = path.resolve(LOCAL_ROOT, pathname);
  if (!abs.startsWith(LOCAL_ROOT + path.sep)) throw new Error("Invalid photo path");
  return abs;
}

export function contentTypeFor(pathname: string): string {
  if (pathname.endsWith(".webp")) return "image/webp";
  if (pathname.endsWith(".png")) return "image/png";
  return "image/jpeg";
}

export async function putEntryPhoto(pathname: string, body: Buffer): Promise<void> {
  const mode = entryPhotoStorageMode();
  if (mode === "unconfigured") {
    throw new Error("Photo storage is not configured. Set ENTRY_PHOTO_BLOB_READ_WRITE_TOKEN.");
  }
  if (mode === "vercel-private") {
    await put(pathname, body, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: contentTypeFor(pathname),
      token: privateToken()!,
    });
    return;
  }
  const abs = localFile(pathname);
  await mkdir(path.dirname(abs), { recursive: true });
  await writeFile(abs, body);
}

export async function getEntryPhoto(
  pathname: string,
): Promise<{ body: ReadableStream<Uint8Array> | Uint8Array; contentType: string } | null> {
  const mode = entryPhotoStorageMode();
  if (mode === "unconfigured") return null;
  if (mode === "vercel-private") {
    const res = await get(pathname, { access: "private", token: privateToken()! }).catch(() => null);
    if (!res || res.statusCode !== 200 || !res.stream) return null;
    return { body: res.stream, contentType: res.blob.contentType || contentTypeFor(pathname) };
  }
  try {
    const data = await readFile(localFile(pathname));
    return { body: new Uint8Array(data), contentType: contentTypeFor(pathname) };
  } catch {
    return null;
  }
}

/**
 * Every photo an account ever stored (current and replaced ones alike), for
 * account deletion. Best effort: the account is gone either way.
 */
export async function deleteEntryPhotosOf(userId: number): Promise<void> {
  const prefix = `entries/${userId}/`;
  const mode = entryPhotoStorageMode();
  if (mode === "unconfigured") return;
  if (mode === "local-dev") {
    await rm(path.dirname(localFile(prefix + "x")), { recursive: true, force: true }).catch(() => undefined);
    return;
  }
  const token = privateToken()!;
  let cursor: string | undefined;
  do {
    const page = await list({ prefix, cursor, token, limit: 1000 });
    if (page.blobs.length) await del(page.blobs.map((b) => b.url), { token });
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
}

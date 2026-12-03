import { del, get, head, put } from "@vercel/blob";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { inferContentType, type WardrobeStorageMode } from "@/lib/wardrobeCore";

const LOCAL_ROOT = path.resolve(process.cwd(), ".wardrobe-local");

function privateToken(): string | undefined {
  const t = process.env.WARDROBE_BLOB_READ_WRITE_TOKEN?.trim();
  return t ? t : undefined;
}

export function wardrobeStorageMode(): WardrobeStorageMode {
  if (privateToken()) return "vercel-private";
  if (process.env.NODE_ENV !== "production") return "local-dev";
  return "unconfigured";
}

export function assertStorageConfigured(): WardrobeStorageMode {
  const mode = wardrobeStorageMode();
  if (mode === "unconfigured") {
    throw new Error(
      "Wardrobe private storage is not configured. Set WARDROBE_BLOB_READ_WRITE_TOKEN to a private Vercel Blob store token.",
    );
  }
  return mode;
}

function resolveLocalFile(pathname: string): string {
  const normalized = path.posix.normalize(pathname).replace(/^\/+/, "");
  if (normalized.startsWith("..") || path.isAbsolute(normalized)) {
    throw new Error("Invalid wardrobe storage path");
  }
  const abs = path.resolve(LOCAL_ROOT, normalized);
  if (!abs.startsWith(LOCAL_ROOT + path.sep)) {
    throw new Error("Invalid wardrobe storage path");
  }
  return abs;
}

export type WardrobeAssetBody = Buffer | Uint8Array | Blob | File | ReadableStream<Uint8Array> | string;

export async function putWardrobeAsset(
  pathname: string,
  body: WardrobeAssetBody,
  contentType?: string,
): Promise<{ pathname: string; contentType: string }> {
  const mode = assertStorageConfigured();
  const resolvedType = contentType || inferContentType(pathname);

  if (mode === "vercel-private") {
    const token = privateToken()!;
    const uploadBody = body instanceof Uint8Array && !Buffer.isBuffer(body) ? Buffer.from(body) : body;
    const blob = await put(pathname, uploadBody, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: resolvedType,
      token,
    });
    return { pathname: blob.pathname, contentType: blob.contentType || resolvedType };
  }

  const abs = resolveLocalFile(pathname);
  await mkdir(path.dirname(abs), { recursive: true });
  let buf: Buffer;
  if (Buffer.isBuffer(body)) {
    buf = body;
  } else if (body instanceof Uint8Array) {
    buf = Buffer.from(body);
  } else if (typeof body === "string") {
    buf = Buffer.from(body, "utf8");
  } else if (body instanceof Blob) {
    buf = Buffer.from(await body.arrayBuffer());
  } else {
    const reader = body.getReader();
    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) chunks.push(value);
    }
    buf = Buffer.concat(chunks);
  }
  await writeFile(abs, buf);
  return { pathname, contentType: resolvedType };
}

export type LoadedWardrobeAsset = {
  stream: ReadableStream<Uint8Array> | Buffer;
  contentType: string;
  size?: number;
  contentRange?: string;
  isPartial?: boolean;
};

export type WardrobeAssetRange = {
  start: number;
  end: number;
};

export async function headWardrobeAsset(
  pathname: string,
): Promise<{ size: number; contentType: string } | null> {
  const mode = assertStorageConfigured();

  if (mode === "vercel-private") {
    const token = privateToken()!;
    const info = await head(pathname, { token }).catch(() => null);
    if (!info) return null;
    return {
      size: info.size,
      contentType: info.contentType || inferContentType(pathname),
    };
  }

  const abs = resolveLocalFile(pathname);
  try {
    const info = await stat(abs);
    if (!info.isFile()) return null;
    return {
      size: info.size,
      contentType: inferContentType(pathname),
    };
  } catch {
    return null;
  }
}

export async function getWardrobeAsset(
  pathname: string,
  range?: WardrobeAssetRange,
): Promise<LoadedWardrobeAsset | null> {
  const mode = assertStorageConfigured();

  if (mode === "vercel-private") {
    const token = privateToken()!;
    const res = await get(pathname, {
      access: "private",
      token,
      ...(range ? { headers: { Range: `bytes=${range.start}-${range.end}` } } : {}),
    }).catch(() => null);
    if (!res || res.statusCode !== 200 || !res.stream) return null;
    const contentRange = res.headers.get("content-range") || undefined;
    return {
      stream: res.stream,
      contentType: res.blob.contentType || inferContentType(pathname),
      size: res.blob.size,
      contentRange,
      isPartial: Boolean(range && contentRange),
    };
  }

  const abs = resolveLocalFile(pathname);
  try {
    const info = await stat(abs);
    if (!info.isFile()) return null;
    const data = await readFile(abs);
    if (range) {
      const total = data.byteLength;
      const start = Math.max(0, Math.min(range.start, Math.max(0, total - 1)));
      const end = Math.max(start, Math.min(range.end, Math.max(0, total - 1)));
      const slice = data.subarray(start, end + 1);
      return {
        stream: slice,
        contentType: inferContentType(pathname),
        size: slice.byteLength,
        contentRange: `bytes ${start}-${end}/${total}`,
        isPartial: true,
      };
    }
    return {
      stream: data,
      contentType: inferContentType(pathname),
      size: info.size,
    };
  } catch {
    return null;
  }
}

export async function deleteWardrobeAssets(paths: string[]): Promise<void> {
  const unique = Array.from(new Set(paths.filter(Boolean)));
  if (unique.length === 0) return;
  const mode = wardrobeStorageMode();
  if (mode === "unconfigured") return;

  if (mode === "vercel-private") {
    const token = privateToken()!;
    await del(unique, { token }).catch(() => undefined);
    return;
  }

  await Promise.all(
    unique.map((p) => {
      try {
        return rm(resolveLocalFile(p), { force: true });
      } catch {
        return Promise.resolve();
      }
    }),
  );
}

export function getPrivateBlobToken(): string | undefined {
  return privateToken();
}

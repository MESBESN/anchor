"use client";

import { extractPalette, PHOTO_LONG_EDGE, THUMB_LONG_EDGE, type Palette } from "@/lib/entryPhoto";

export type PreparedPhoto = {
  full: Blob;
  thumb: Blob;
  width: number;
  height: number;
  palette: Palette;
};

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file could not be read as an image."));
    };
    img.src = url;
  });
}

function draw(img: HTMLImageElement, longEdge: number): HTMLCanvasElement {
  const scale = Math.min(1, longEdge / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function encode(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (webp) => {
        // Safari encodes "image/webp" as PNG; fall back to JPEG there.
        if (webp && webp.type === "image/webp") return resolve(webp);
        canvas.toBlob((jpeg) => (jpeg ? resolve(jpeg) : reject(new Error("Could not encode the photo."))), "image/jpeg", quality);
      },
      "image/webp",
      quality,
    );
  });
}

/**
 * Shrink a chosen photo in the browser (long edge 1600 px, ~80%), make a
 * 400 px thumbnail, and read its palette from a tiny copy — so only small
 * files travel and the server needs no image library.
 */
export async function preparePhoto(file: Blob): Promise<PreparedPhoto> {
  const img = await loadImage(file);
  const fullCanvas = draw(img, PHOTO_LONG_EDGE);
  const thumbCanvas = draw(img, THUMB_LONG_EDGE);
  const tiny = draw(img, 64);
  const data = tiny.getContext("2d")!.getImageData(0, 0, tiny.width, tiny.height).data;
  const [full, thumb] = await Promise.all([encode(fullCanvas, 0.8), encode(thumbCanvas, 0.75)]);
  return {
    full,
    thumb,
    width: fullCanvas.width,
    height: fullCanvas.height,
    palette: extractPalette(data),
  };
}

export async function uploadEntryPhoto(clientId: string, file: Blob): Promise<void> {
  const photo = await preparePhoto(file);
  const ext = (b: Blob) => (b.type === "image/webp" ? "webp" : "jpg");
  const form = new FormData();
  form.append("clientId", clientId);
  form.append("full", photo.full, `full.${ext(photo.full)}`);
  form.append("thumb", photo.thumb, `thumb.${ext(photo.thumb)}`);
  form.append("palette", JSON.stringify(photo.palette));
  form.append("width", String(photo.width));
  form.append("height", String(photo.height));
  form.append("updatedAt", new Date().toISOString());
  const res = await fetch("/api/entries/photo", { method: "POST", body: form });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error ?? "Couldn't attach that photo.");
  }
}

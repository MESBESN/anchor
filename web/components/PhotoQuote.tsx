"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { entryPhotoUrl, photoTheme, readPalette } from "@/lib/entryPhoto";

type PhotoFields = {
  photo_path?: string | null;
  photo_palette?: string | null;
};

export function hasPhoto(entry: PhotoFields): boolean {
  return Boolean(entry.photo_path);
}

/**
 * A quote laid over a blurred copy of its photo, in the photo's own colours.
 * The panel and text colours come from photoTheme, which guarantees readable
 * contrast whatever shows through. Fades in once the photo has loaded.
 */
export function PhotoQuote({ entry, children }: { entry: PhotoFields; children: ReactNode }) {
  const [loaded, setLoaded] = useState(false);
  const backdrop = useRef<HTMLImageElement>(null);
  const url = entryPhotoUrl(entry.photo_path);
  // A cached photo can finish loading before React attaches onLoad, and then
  // the card would stay invisible: check once after mount as well.
  useEffect(() => {
    if (backdrop.current?.complete && backdrop.current.naturalWidth > 0) setLoaded(true);
  }, [url]);
  const theme = photoTheme(readPalette(entry.photo_palette));
  if (!url) return <>{children}</>;

  const style = {
    "--photo-card": theme.card,
    "--photo-text": theme.text,
    "--photo-subtle": theme.subtle,
    "--photo-accent": theme.accent,
    "--photo-on-accent": theme.onAccent,
  } as CSSProperties;

  return (
    <div className={`photo-quote${loaded ? " is-loaded" : ""}`} style={style}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={backdrop} className="photo-quote-backdrop" src={url} alt="" aria-hidden="true" onLoad={() => setLoaded(true)} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="photo-quote-image" src={url} alt="" />
      <div className="photo-quote-panel">{children}</div>
    </div>
  );
}

export function PhotoThumb({ path }: { path: string | null | undefined }) {
  const url = entryPhotoUrl(path);
  if (!url) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="photo-thumb" src={url} alt="" loading="lazy" />;
}

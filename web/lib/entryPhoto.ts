// Photos on lessons: the palette taken from a photo, the colours a quote is
// drawn in over it, and the rules for where photo files may live.
//
// Pure: no Node or browser APIs, so the browser (which extracts the palette
// before upload), the server (which validates it) and the check script all
// share one copy. The Kotlin twin is app/.../review/PhotoPalette.kt; the
// numbers asserted in scripts/check-entry-photo.mjs match PhotoPaletteTest.kt.

export type Rgb = [number, number, number];

/** [dominant, vibrant, muted, dark, light], each "#rrggbb". */
export type Palette = string[];

export type PhotoTheme = {
  /** The panel the quote sits on. Drawn at PANEL_ALPHA over the blurred photo. */
  card: string;
  /** Quote text. At least 4.5:1 against the panel over any backdrop. */
  text: string;
  /** Author, dates, labels. Also at least 4.5:1. */
  subtle: string;
  /** Buttons and small marks. At least 3:1. */
  accent: string;
  /** Text drawn on the accent (button labels). At least 4.5:1. */
  onAccent: string;
};

export const PANEL_ALPHA = 0.82;
export const TEXT_CONTRAST = 4.5;
export const ACCENT_CONTRAST = 3;

// ---- colour maths ----------------------------------------------------------

const clamp255 = (n: number) => Math.max(0, Math.min(255, Math.round(n)));

export function toHex([r, g, b]: Rgb): string {
  return "#" + [r, g, b].map((c) => clamp255(c).toString(16).padStart(2, "0")).join("");
}

export function parseHex(hex: string): Rgb | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** a at weight (1 - t), b at weight t. */
export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function channel(c: number): number {
  const s = clamp255(c) / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function luminance([r, g, b]: Rgb): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrast(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Saturation and lightness, HSL, both 0..1. */
export function satLight([r, g, b]: Rgb): [number, number] {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const l = (max + min) / 2;
  if (max === min) return [0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  return [s, l];
}

// ---- palette ---------------------------------------------------------------

const MAX_SAMPLES = 4096;

/**
 * The palette of an image, from its RGBA bytes (canvas ImageData order).
 *
 * Colours are bucketed at 4 bits a channel and each bucket averaged, then five
 * roles are picked: the most common colour, the most vivid, a quiet one, a
 * dark and a light. A role the photo lacks falls back to the dominant colour
 * darkened or lightened, so the result always has five entries.
 */
export function extractPalette(rgba: ArrayLike<number>, pixelCount?: number): Palette {
  const total = pixelCount ?? Math.floor(rgba.length / 4);
  const step = Math.max(1, Math.floor(total / MAX_SAMPLES));
  const counts = new Map<number, [number, number, number, number]>();
  for (let i = 0; i < total; i += step) {
    const o = i * 4;
    if (rgba[o + 3] < 128) continue;
    const r = rgba[o];
    const g = rgba[o + 1];
    const b = rgba[o + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const acc = counts.get(key);
    if (acc) {
      acc[0]++;
      acc[1] += r;
      acc[2] += g;
      acc[3] += b;
    } else {
      counts.set(key, [1, r, g, b]);
    }
  }
  const buckets = Array.from(counts.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, [n, r, g, b]]) => ({ n, rgb: [r / n, g / n, b / n] as Rgb }));
  if (buckets.length === 0) return ["#808080", "#808080", "#808080", "#333333", "#dddddd"];

  const best = (score: (b: { n: number; rgb: Rgb }) => number) => {
    let top: Rgb | null = null;
    let topScore = 0;
    for (const b of buckets) {
      const s = score(b);
      if (s > topScore) {
        topScore = s;
        top = b.rgb;
      }
    }
    return top;
  };

  const dominant = best((b) => b.n)!;
  const vibrant = best((b) => {
    const [s, l] = satLight(b.rgb);
    if (s < 0.35 || l < 0.25 || l > 0.8) return 0;
    return b.n * s * s * (1 - Math.abs(l - 0.5));
  });
  const muted = best((b) => {
    const [s, l] = satLight(b.rgb);
    return s < 0.35 && l >= 0.3 && l <= 0.7 ? b.n : 0;
  });
  const dark = best((b) => (satLight(b.rgb)[1] < 0.3 ? b.n : 0));
  const light = best((b) => (satLight(b.rgb)[1] > 0.7 ? b.n : 0));

  return [
    dominant,
    vibrant ?? dominant,
    muted ?? dominant,
    dark ?? mix(dominant, [0, 0, 0], 0.6),
    light ?? mix(dominant, [255, 255, 255], 0.6),
  ].map(toHex);
}

/** A palette as stored (JSON array of hex), or null if it is not one. */
export function readPalette(raw: unknown): Palette | null {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(value) || value.length < 1 || value.length > 8) return null;
  const out: string[] = [];
  for (const v of value) {
    if (typeof v !== "string") return null;
    const rgb = parseHex(v);
    if (!rgb) return null;
    out.push(toHex(rgb));
  }
  while (out.length < 5) out.push(out[0]);
  return out;
}

// ---- theme -----------------------------------------------------------------

/** Checked as it will be stored, so rounding cannot tip a colour under the line. */
const rounded = (c: Rgb): Rgb => [clamp255(c[0]), clamp255(c[1]), clamp255(c[2])];

const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [255, 255, 255];
const INK: Rgb = [17, 17, 17];

/** Worst-case contrast of fg on the panel, the panel being translucent over anything. */
function panelContrast(fg: Rgb, card: Rgb): number {
  return Math.min(
    contrast(fg, mix(WHITE, card, PANEL_ALPHA)),
    contrast(fg, mix(BLACK, card, PANEL_ALPHA)),
  );
}

/**
 * The colours a quote is drawn in over its photo.
 *
 * The panel starts as the photo's dominant colour; the text is white or ink,
 * whichever reads better; then the panel is pushed away from the text until
 * the contrast holds against the panel laid over pure white and pure black —
 * so whatever the blurred photo shows through, the quote stays readable.
 */
export function photoTheme(palette: Palette | null | undefined): PhotoTheme {
  const p = (i: number, fallback: Rgb) => (palette && parseHex(palette[i] ?? "")) || fallback;
  const dominant = p(0, [60, 72, 88]);
  const vibrant = p(1, dominant);
  let accent = vibrant;

  const text = contrast(WHITE, dominant) >= contrast(INK, dominant) ? WHITE : INK;
  const away = text === WHITE ? BLACK : WHITE;
  let card = dominant;
  for (let t = 0.05; panelContrast(text, card) < TEXT_CONTRAST && t <= 1.0001; t += 0.05) {
    card = rounded(mix(dominant, away, t));
  }

  let subtle = rounded(mix(text, card, 0.3));
  for (let t = 0.25; panelContrast(subtle, card) < TEXT_CONTRAST && t >= 0; t -= 0.05) {
    subtle = rounded(mix(text, card, Math.max(0, t)));
  }

  for (let t = 0.1; contrast(accent, card) < ACCENT_CONTRAST && t <= 1.0001; t += 0.1) {
    accent = rounded(mix(vibrant, text, t));
  }
  // Pure black, not ink: white or black always reaches 4.5:1 on any colour.
  const onAccent = contrast(WHITE, accent) >= contrast(BLACK, accent) ? WHITE : BLACK;

  return {
    card: toHex(card),
    text: toHex(text),
    subtle: toHex(subtle),
    accent: toHex(accent),
    onAccent: toHex(onAccent),
  };
}

/** Worst-case contrast of the theme's text over its panel. What the checks assert. */
export function themeTextContrast(theme: PhotoTheme): number {
  return panelContrast(parseHex(theme.text)!, parseHex(theme.card)!);
}

export function themeSubtleContrast(theme: PhotoTheme): number {
  return panelContrast(parseHex(theme.subtle)!, parseHex(theme.card)!);
}

// ---- storage paths -----------------------------------------------------------

export const PHOTO_LONG_EDGE = 1600;
export const THUMB_LONG_EDGE = 400;
export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
export const MAX_THUMB_BYTES = 400 * 1024;

/** Where an entry's photo files live: entries/<user>/<entry>/<stamp>-full.webp */
export function entryPhotoPath(userId: number, clientId: string, stamp: number, kind: "full" | "thumb", ext: string): string {
  const safeClient = clientId.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 64);
  return `entries/${userId}/${safeClient}/${stamp}-${kind}.${ext}`;
}

export function isOwnedEntryPhotoPath(userId: number, pathname: unknown): pathname is string {
  if (!Number.isInteger(userId) || userId <= 0) return false;
  if (typeof pathname !== "string" || pathname.length === 0 || pathname.length > 256) return false;
  return new RegExp(`^entries/${userId}/[a-zA-Z0-9-]{1,64}/\\d{1,16}-(full|thumb)\\.(webp|jpg|png)$`).test(pathname);
}

/** The URL a signed-in browser or phone loads a photo from. */
export function entryPhotoUrl(pathname: string | null | undefined): string | null {
  return pathname ? `/api/entries/photo?path=${encodeURIComponent(pathname)}` : null;
}

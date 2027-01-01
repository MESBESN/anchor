// Guards the TypeScript copy of the photo palette and contrast rules against
// the Kotlin one: the same cases are asserted in PhotoPaletteTest.kt.
import assert from "node:assert/strict";
import {
  contrast,
  extractPalette,
  isOwnedEntryPhotoPath,
  entryPhotoPath,
  parseHex,
  photoTheme,
  readPalette,
  themeSubtleContrast,
  themeTextContrast,
} from "../lib/entryPhoto.ts";

const solid = (r, g, b, n = 100) => {
  const a = [];
  for (let i = 0; i < n; i++) a.push(r, g, b, 255);
  return a;
};

// A solid colour: every role falls back to it, darkened or lightened.
assert.deepEqual(extractPalette(solid(255, 0, 0)), ["#ff0000", "#ff0000", "#ff0000", "#660000", "#ff9999"]);
// Blue with a pale corner: the pale part becomes the light role.
assert.deepEqual(
  extractPalette([...solid(20, 30, 200, 60), ...solid(240, 240, 235, 40)]),
  ["#141ec8", "#141ec8", "#141ec8", "#080c50", "#f0f0eb"],
);
// Transparent pixels are ignored.
assert.equal(extractPalette([0, 0, 0, 0, 10, 200, 10, 255])[0], "#0ac80a");

// Exact themes, mirrored in Kotlin.
assert.deepEqual(photoTheme(["#ffffff"]), { card: "#ffffff", text: "#111111", subtle: "#585858", accent: "#888888", onAccent: "#000000" });
assert.deepEqual(photoTheme(["#000000"]), { card: "#000000", text: "#ffffff", subtle: "#b3b3b3", accent: "#666666", onAccent: "#ffffff" });
assert.deepEqual(photoTheme(["#1a2b4c", "#e0a030"]), { card: "#1a2b4c", text: "#ffffff", subtle: "#c6cad2", accent: "#e0a030", onAccent: "#000000" });
assert.equal(photoTheme(["#808080"]).card, "#999999");

// Readable whatever the photo: sweep the colour cube.
for (let r = 0; r <= 255; r += 51) {
  for (let g = 0; g <= 255; g += 51) {
    for (let b = 0; b <= 255; b += 51) {
      const hex = "#" + [r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("");
      const theme = photoTheme([hex, "#" + [b, r, g].map((c) => c.toString(16).padStart(2, "0")).join("")]);
      assert.ok(themeTextContrast(theme) >= 4.5, `text on ${hex}`);
      assert.ok(themeSubtleContrast(theme) >= 4.5, `subtle on ${hex}`);
      assert.ok(contrast(parseHex(theme.accent), parseHex(theme.card)) >= 3, `accent on ${hex}`);
      assert.ok(contrast(parseHex(theme.onAccent), parseHex(theme.accent)) >= 4.5, `button label on ${hex}`);
    }
  }
}
// No palette still gives a usable theme.
assert.ok(themeTextContrast(photoTheme(null)) >= 4.5);

assert.deepEqual(readPalette('["#ABCDEF"]'), ["#abcdef", "#abcdef", "#abcdef", "#abcdef", "#abcdef"]);
assert.equal(readPalette("nope"), null);
assert.equal(readPalette(["#12345g"]), null);

const path = entryPhotoPath(7, "abc-123", 1700000000000, "full", "webp");
assert.equal(path, "entries/7/abc-123/1700000000000-full.webp");
assert.ok(isOwnedEntryPhotoPath(7, path));
assert.ok(!isOwnedEntryPhotoPath(8, path));
assert.ok(!isOwnedEntryPhotoPath(7, "entries/7/../8/1-full.webp"));
assert.ok(!isOwnedEntryPhotoPath(7, "wardrobe/7/x.webp"));

console.log("entry photo checks passed");

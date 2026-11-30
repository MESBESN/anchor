import assert from "node:assert/strict";
import {
  assetUrlForPath,
  inferContentType,
  isOwnedWardrobePath,
  isValidJobTransition,
  readGarmentInput,
  readProfileInput,
  sortGarmentsForLayering,
} from "../lib/wardrobeCore.ts";

// Profile validation
const goodProfile = readProfileInput({
  heightCm: "178.5",
  chestCm: 98,
  waistCm: 80,
  hipsCm: 96,
  shoulderCm: 46,
  inseamCm: 81,
  preferredFit: "regular",
});
assert.deepEqual(goodProfile, {
  heightCm: 178.5,
  chestCm: 98,
  waistCm: 80,
  hipsCm: 96,
  shoulderCm: 46,
  inseamCm: 81,
  preferredFit: "regular",
});
assert.equal(readProfileInput({ heightCm: 40 }), null);
assert.equal(readProfileInput({ heightCm: 180, preferredFit: "baggy" }), null);

// Ownership & path traversal guards
assert.equal(isOwnedWardrobePath(7, "wardrobe/7/avatars/twin.spz"), true);
assert.equal(isOwnedWardrobePath(7, "wardrobe/8/avatars/twin.spz"), false);
assert.equal(isOwnedWardrobePath(7, "wardrobe/7/../8/avatars/twin.spz"), false);
assert.equal(isOwnedWardrobePath(7, "wardrobe/7/avatars\\twin.spz"), false);
assert.equal(isOwnedWardrobePath(7, "wardrobe/7/avatars/twin\0.spz"), false);
assert.equal(isOwnedWardrobePath(7, "wardrobe/7//twin.spz"), false);
assert.equal(isOwnedWardrobePath(0, "wardrobe/0/twin.spz"), false);

// Garment validation
const goodGarment = readGarmentInput(
  {
    name: " Navy Overshirt ",
    category: "outerwear",
    frontPath: "wardrobe/7/garments/front.jpg",
    backPath: "wardrobe/7/garments/back.jpg",
    sizeLabel: "M",
    fitType: "oversized",
    sourceUrl: "https://www.zara.com/tr/en/overshirt",
  },
  7,
);
assert.equal(goodGarment?.name, "Navy Overshirt");
assert.equal(goodGarment?.backPath, "wardrobe/7/garments/back.jpg");
assert.equal(
  readGarmentInput(
    {
      name: "Shirt",
      category: "top",
      frontPath: "wardrobe/99/garments/front.jpg",
    },
    7,
  ),
  null,
);
assert.equal(
  readGarmentInput(
    {
      name: "Shirt",
      category: "top",
      frontPath: "wardrobe/7/garments/front.jpg",
      sourceUrl: "javascript:alert(1)",
    },
    7,
  ),
  null,
);

// Layering order: bottom -> one_piece -> top -> outerwear -> shoes
const layered = sortGarmentsForLayering([
  { id: 1, category: "outerwear" },
  { id: 2, category: "shoes" },
  { id: 3, category: "top" },
  { id: 4, category: "bottom" },
]);
assert.deepEqual(
  layered.map((g) => g.category),
  ["bottom", "top", "outerwear", "shoes"],
);

// Content types & URL encoding
assert.equal(inferContentType("wardrobe/7/avatars/twin.spz"), "application/octet-stream");
assert.equal(inferContentType("wardrobe/7/garments/pic.webp"), "image/webp");
assert.equal(
  assetUrlForPath("wardrobe/7/avatars/twin.spz"),
  "/api/wardrobe/asset?path=wardrobe%2F7%2Favatars%2Ftwin.spz",
);

// Job transitions
assert.equal(isValidJobTransition("queued", "claimed"), true);
assert.equal(isValidJobTransition("running", "done"), true);
assert.equal(isValidJobTransition("done", "running"), false);
assert.equal(isValidJobTransition("failed", "queued"), false);

console.log("check-wardrobe: ok");

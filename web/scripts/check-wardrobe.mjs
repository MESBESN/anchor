import assert from "node:assert/strict";
import {
  assetUrlForPath,
  collectOwnedWardrobePaths,
  isJobStale,
  MAX_JOB_ATTEMPTS,
  staleJobAction,
  workerArtifactFolder,
  workerUploadLimit,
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

// Worker uploads: GLB and MP4 allowed with their own limits, unknown types refused
const MB = 1024 * 1024;
assert.equal(inferContentType("wardrobe/7/garments/job-3-ab12cd-jeans.glb"), "model/gltf-binary");
assert.equal(inferContentType("wardrobe/7/outfits/preview.mp4"), "video/mp4");
assert.equal(workerUploadLimit("twin.glb"), 40 * MB);
assert.equal(workerUploadLimit("TWIN.GLB"), 40 * MB);
assert.equal(workerUploadLimit("preview.mp4"), 25 * MB);
assert.equal(workerUploadLimit("splat.spz"), 80 * MB);
assert.equal(workerUploadLimit("metrics.json"), 5 * MB);
assert.equal(workerUploadLimit("script.exe"), null);
assert.equal(workerUploadLimit("noextension"), null);
assert.equal(workerArtifactFolder("build_avatar"), "avatars");
assert.equal(workerArtifactFolder("build_garment"), "garments");
assert.equal(workerArtifactFolder("bake_outfit_3d"), "outfits");
assert.equal(workerArtifactFolder("tryon_preview"), "outfits");

// Stale jobs: requeued until the attempt cap, then failed
const now = new Date("2027-01-01T12:00:00Z");
const ago = (min) => new Date(now.getTime() - min * 60 * 1000).toISOString();
assert.equal(isJobStale({ status: "claimed", heartbeat_at: ago(11), updated_at: ago(11) }, now), true);
assert.equal(isJobStale({ status: "running", heartbeat_at: ago(9), updated_at: ago(30) }, now), false);
assert.equal(isJobStale({ status: "claimed", heartbeat_at: null, updated_at: ago(15) }, now), true);
assert.equal(isJobStale({ status: "queued", heartbeat_at: ago(60), updated_at: ago(60) }, now), false);
assert.equal(isJobStale({ status: "done", heartbeat_at: ago(60), updated_at: ago(60) }, now), false);
assert.equal(staleJobAction(1), "requeue");
assert.equal(staleJobAction(MAX_JOB_ATTEMPTS - 1), "requeue");
assert.equal(staleJobAction(MAX_JOB_ATTEMPTS), "fail");

// Account deletion: nested JSON paths are found, other users' paths and junk ignored
assert.deepEqual(
  collectOwnedWardrobePaths(7, {
    splatPath: "wardrobe/7/avatars/job-1-a-twin.spz",
    canonicalRenders: { front: "wardrobe/7/avatars/front.png", side: "wardrobe/8/avatars/side.png" },
    list: ["wardrobe/7/garments/job-2-b-jeans.glb", 42, null, "../etc/passwd"],
    note: "done",
  }).sort(),
  [
    "wardrobe/7/avatars/front.png",
    "wardrobe/7/avatars/job-1-a-twin.spz",
    "wardrobe/7/garments/job-2-b-jeans.glb",
  ],
);
assert.deepEqual(collectOwnedWardrobePaths(7, null), []);

// Schema: every added column is in schema.sql and in ensureWardrobeColumns, additive only
const { readFileSync } = await import("node:fs");
const schema = readFileSync(new URL("../lib/schema.sql", import.meta.url), "utf8");
const dbSource = readFileSync(new URL("../lib/wardrobeDb.ts", import.meta.url), "utf8");
for (const [table, column] of [
  ["wardrobe_jobs", "attempts"],
  ["wardrobe_jobs", "uploaded_paths_json"],
  ["wardrobe_avatars", "twin_glb_path"],
  ["wardrobe_garments", "glb_path"],
  ["wardrobe_garments", "preview_path"],
  ["wardrobe_outfits", "baked_glb_path"],
]) {
  assert.match(schema, new RegExp(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${column} `));
  assert.match(dbSource, new RegExp(`ALTER TABLE IF EXISTS ${table} ADD COLUMN IF NOT EXISTS ${column} `));
}
const deletionFn = dbSource.slice(dbSource.indexOf("export async function listAllWardrobeBlobPaths"));
for (const column of ["twin_glb_path", "glb_path", "preview_path", "baked_glb_path", "uploaded_paths_json", "result_json"]) {
  assert.ok(deletionFn.includes(column), `account deletion must read ${column}`);
}
assert.ok(!/\b(DROP|DELETE FROM wardrobe_jobs)\b/.test(dbSource.slice(dbSource.indexOf("sweepStaleWardrobeJobs"))), "sweep must not delete");

console.log("check-wardrobe: ok");

# Wardrobe research: a 3D twin, clothes by barcode, try-on with animation

Research session 7 of the Anchor rework. No app code is changed here. The proof of
concept is `colab/twin_and_jeans.ipynb`. It embeds the Blender script
`colab/twin_and_jeans.py`, and `colab/build_notebook.py` regenerates the notebook
from that script.

## 1. Summary

**Recommendation:** build a **mesh twin** (a rigged body mesh fitted to your
measurements, later to your photos and video) alongside the existing Gaussian-splat
avatar. The splat looks photoreal but cannot be dressed or animated. The mesh twin
wears **template garments** (parametric jeans, T-shirt, hoodie and so on) that are
scaled to the garment's size and textured from your photos. Both are skinned to
**one shared skeleton**, so every garment plays the same short try-on clips.
Everything is computed on Colab (or Kaggle) by the existing GPU worker queue, stored
as small **compressed GLB files** in the existing private blob storage, and shown
with **three.js** on the web and **SceneView/Filament** on Android.

**What the proof of concept showed.** It was run here with Blender 4.2 on CPU,
through the PyPI `bpy` module; Colab itself could not be run from this session.

| Step | Result |
|---|---|
| Body from 6 tape measurements | chest, waist and hips within **0.1 cm** of target on 4 test bodies (155–195 cm tall, 88–120 cm chest), height within 0.2 cm |
| Jeans template + cloth drape (40 frames) | about 40 s on CPU; cloth in Blender is CPU-only |
| Rig, skinning, 2 s try-on clip | under 1 s |
| GLB export (body 28k tris + jeans 12k tris + 512² denim texture + clip) | **1.29 MB** raw → **243 KB Draco** / **310 KB meshopt** (the clip is 4 KB) |
| Load + first frame in three.js (headless Chromium) | 149 ms (Draco), 270 ms (meshopt); skin and clip play |
| Render 540×720, 32 samples | about 1 s a frame expected on a T4 (estimate); 36-frame turntable + 48-frame clip in 2–5 min |

**What it did not show:** likeness. The PoC body is a smooth mannequin with
average proportions between the measured rings: no face, no texture. "About 90% like
me" needs Phase 4 (below), and even then it will be recognisable at arm's length,
not in a close-up of the face.

## 2. What Anchor already has (build on it, don't replace it)

From `web/lib/wardrobe*.ts`, `web/app/api/wardrobe/*`, the wardrobe block of
`web/lib/schema.sql` and `scripts/wardrobe-worker/`:

- **`wardrobe_profiles`**: height, chest, waist, hips, shoulder and inseam (cm),
  preferred fit, and the active avatar. These are exactly the PoC's inputs.
- **`wardrobe_avatars`**: 360° video → COLMAP → Gaussian splat (`.spz`), plus
  `cameras_path`, canonical renders and `height_scale_factor`. The raw video is
  deleted once the build finishes. The COLMAP cameras are useful later for
  projecting video frames onto the mesh twin (Phase 4).
- **`wardrobe_garments`**: name, category (`top|bottom|outerwear|one_piece|shoes`),
  front/back photo paths, cutout, size label, fit, colour and fabric notes, source URL.
- **`wardrobe_outfits`**: garment ids, fit overrides, preview renders,
  `baked_splat_path`.
- **`wardrobe_jobs`**: a queue per user (`queued → claimed → running → done|failed|cancelled`)
  with progress, stage label, payload and result JSON, and a heartbeat. Job types
  declared: `build_avatar`, `tryon_preview`, `bake_outfit_3d`. Only `build_avatar`
  is ever enqueued today.
- **`wardrobe_worker_tokens`**: `aw_...` bearer tokens, stored hashed, with an expiry,
  revocable, one user each.
- **Worker API**: `POST worker/claim`, `PATCH worker/jobs/:id`,
  `POST worker/upload` (direct-to-blob for big files, multipart for small ones,
  80 MB cap, extensions `spz splat ply json png jpg jpeg webp`),
  `GET/HEAD worker/download`. Every path goes through `isOwnedWardrobePath` under
  `wardrobe/<userId>/`.
- **Viewing**: `GET /api/wardrobe/asset?path=`, an auth-checked proxy to the
  **private** Vercel Blob store, with byte ranges.
- **Worker**: `scripts/wardrobe-worker/worker.py` and a Colab/Kaggle notebook. It
  claims jobs, downloads, runs COLMAP + gsplat, and uploads.

Gaps found while reading. Points 1–3 and 5 are **fixed** (see REWORK_STATUS.md,
section 7); point 4 belongs with the new job types:

1. ~~`worker/upload` refuses `.glb` and `.mp4`.~~ Fixed: `glb` (40 MB), `mp4`/`webm`
   (25 MB), with a limit per file type (`WORKER_UPLOAD_LIMITS` in `wardrobeCore.ts`).
2. ~~Worker outputs always go under `wardrobe/<uid>/avatars/`.~~ Fixed: the folder
   follows the job type (`avatars/`, `garments/`, `outfits/`).
3. ~~Stuck jobs stay `claimed` forever.~~ Fixed: a `claimed`/`running` job with no
   heartbeat for 10 min is requeued, and failed after 3 claims (its avatar too). The
   sweep runs before each claim and whenever the jobs list is read. `worker.py`
   now sends a heartbeat every minute during long steps.
4. The `PATCH` handler only has completion logic for `build_avatar`. The new job
   types need their own branches, each validating the paths it is given.
5. ~~`listAllWardrobeBlobPaths` misses new columns.~~ Fixed: it also reads the new
   GLB/preview columns, paths inside job results, and every path a worker was
   allowed to upload (`wardrobe_jobs.uploaded_paths_json`).

## 3. Recommended pipeline

```
 phone / web                         Anchor (Vercel)                       Colab / Kaggle GPU
 ───────────                         ───────────────                       ──────────────────
 measurements ───────────────►  wardrobe_profiles
 (later) 360° video ─────────►  wardrobe_avatars ── job build_twin_mesh ──► body fit → rig → GLB
 barcode scan ──► /garments/lookup ──► UPCitemdb (cached)
 1-2 photos ─────────────────►  wardrobe_garments ─ job build_garment ────► template → scale →
                                                                             texture → drape → GLB
 tap garment ◄── GLB via /api/wardrobe/asset ◄── private Blob ◄── worker/upload
 (three.js / SceneView: twin + garment share one skeleton, play "TryOn" clip)
```

### 3.1 Body shape (the twin)

| Option | What it gives | Licence | Verdict |
|---|---|---|---|
| **PoC loft** (`twin_and_jeans.py`) | Body from measured girth rings plus average proportions, fused by voxel remesh, calibrated by slicing | ours, built on Blender (GPL; the output is yours) | Good enough to prove dressing and animation. Crude hands, no face. |
| **MPFB2** (MakeHuman for Blender) | Realistic base mesh with face, hands, proportion and measurement modifiers, ready rigs | code GPL-3.0; **assets CC0** | **Phase 1 pick.** Runs in headless Blender. Fit its modifiers to the profile with the same slicing check the PoC uses. |
| **SMPL-X** (MPI) | The research standard. Most photo/video shape estimators output it. | **non-commercial research licence**, needs registration; model files must not be redistributed | Use only if Phase 4 needs an SMPL-X estimator. Download the model at runtime with your own account; never commit it. |
| **Anny** (NAVER LABS, 2025) | Open parametric body model built on MakeHuman data | reported as Apache-2.0 (**check before use**) | Worth a look in Phase 4 as a permissive SMPL-X alternative. |

Shape from photos or video (Phase 4): estimators such as **4DHumans/HMR 2.0**
(MIT code, needs SMPL), **SMPLer-X**, **Multi-HMR** (CC BY-NC-SA) or **PIXIE**
(non-commercial) give a first guess. Shape from a single image is usually off by
a few centimetres in girth, so **the tape measurements stay the ground truth** for
proportions. The better route for Anchor: the existing 360° capture already yields
COLMAP cameras. Optimise the body parameters so the body's silhouette matches
the masked frames (rembg is already in the worker), while holding the measured
girths. That is a small optimisation on the GPU, and no non-commercial model is
needed if the body is MPFB2.

### 3.2 Texture and likeness

- **Skin:** one tone, sampled from the face and hands in the video or photos.
- **Head:** project 3–5 frames (front, ¾, side) onto the head using the known
  cameras (Blender camera projection, or a small PyTorch rasteriser), blending by
  normal angle. The capture is done in clothes, so only project the head and hands.
  The rest of the body stays skin tone under the garments.
- **Hair:** pick a hair mesh from MPFB2's CC0 library and tint it from a photo. Hair
  is the hardest part of likeness, and a wrong hair shape hurts likeness more than
  anything else.
- **Research option (not recommended yet):** animatable Gaussian avatars
  (GaussianAvatar, 3DGS-Avatar, ExAvatar, HUGS) are photoreal *and* animatable.
  But they need 30–90 min of GPU training, the code is research-grade, most
  licences are non-commercial, and dressing them in separate garments is unsolved.
  Revisit in a year.

**Honest likeness estimate:** measurements + MPFB2 + skin tone + projected head
texture + matching hair ≈ "clearly you" in a full-body view on a phone. The face in
close-up will look like a good game character of you, not a photo. The existing
splat stays the "photo-real me" view.

### 3.3 Rigging and animation

- **PoC:** our own 20-bone skeleton. Weights come from distance to each bone
  segment, garments copy the weights of the nearest body vertex, and there are no
  `bpy.ops` in the weighting, so it is deterministic and headless-safe. Good enough
  for gentle clips; armpits and the groin bend softly.
- **Phase 1:** MPFB2's bundled rig and weights, with bones named to one standard
  (Mixamo-style humanoid names) so clips can be retargeted.
- **Clips:** 3–5 short clips keyed once on the standard rig: a turn, a step (as in
  the PoC), hands on hips, a short walk loop, arms raised for tops. Every garment is
  skinned to the same skeleton, so every clip works for every garment, and each
  clip costs about 4 KB. Free extra motion: the CMU motion-capture database (free for
  any use) and Mixamo (free with an Adobe account, but manual download only).
- **Auto-rigging tools** (RigNet, UniRig, Mixamo's auto-rigger) are not needed
  because we control the body topology.

### 3.4 Garments: barcode + photo → template garment

1. **Scan** the barcode: Android with **ML Kit Barcode Scanning** (on-device, free),
   web with the **BarcodeDetector** API (Chrome on Android) and **zxing-js**
   (Apache-2.0) as the fallback.
2. **Look it up** server-side through a new `/api/wardrobe/garments/lookup` route,
   which caches results in the DB so a code is asked only once. Options:

   | Service | Cost / limit | Clothing coverage |
   |---|---|---|
   | UPCitemdb trial API | free, ~100 requests/day, no key | patchy; often title + brand, sometimes colour/size |
   | UPCitemdb paid, Barcode Lookup, Go-UPC, EAN-Search | roughly $20–100/month | better, still gaps for small brands |
   | Open Products Facts (ODbL) | free | very sparse for clothes |
   | GS1 company prefix | free (GEPIR-style lookups, limited) | tells you the **brand owner**, not the product |

   **Limits:** clothing EANs are often one per size and colour, retailer-internal, or
   simply not in any public database. Treat the lookup as a **pre-fill** (name,
   brand, size such as `W32 L32`, colour) that you confirm. The photos and the size
   label are the real inputs. Store the barcode on the garment (new column), so a
   second scan finds it.
3. **Photos:** a flat lay, front (and back), in daylight. rembg/SAM 2 (MIT/Apache-2.0)
   cuts the garment out; the existing `cutout_front_path` column is meant for this.
   Optional: an A4 sheet in the photo as a scale reference, so the silhouette widths
   can be measured.
4. **Template:** pick the template for the category (jeans, chinos, shorts,
   T-shirt, shirt, hoodie, jacket, dress, skirt). Set its parameters from the size
   label (waist, inseam, S/M/L chart), the fit (`slim|regular|oversized` = ease)
   and the silhouette (leg opening, length, sleeve length). The PoC's jeans are the
   first such template: rise, ease, leg opening and waist from the label.
5. **Texture:** the dominant colour (done in the PoC) plus a fabric preset (denim
   twill, jersey, knit, canvas). For prints and logos, project the cutout photo onto
   the template's front and back panels (planar projection, in UV space).
6. **Drape** on the twin with Blender's cloth solver (waistband or shoulders
   pinned), freeze the draped shape, skin it to the skeleton, and export
   `garment.glb` with no body inside it.

Better templates later: **GarmentCode** (ETH Zürich; parametric sewing patterns
as code; the repository states MIT, **check before use**) produces real sewing
patterns and simulates them with **NVIDIA Warp** (GPU; Apache-2.0 in recent
versions, **check**). That brings seams, pockets and real panel shapes, and it
would also move the cloth solve onto the Colab GPU. Image-to-pattern research
(Sewformer, ChatGarment) exists but is not reliable enough for now. Marvelous
Designer / CLO would give the best quality, but they are paid desktop apps with no
headless Colab use.

### 3.5 Cloth simulation: what is realistic

- Blender's cloth solver is **CPU-only**. On Colab the GPU helps with rendering
  (Cycles), ML steps (segmentation, body fitting) and Warp, but not with Blender
  cloth. One drape takes about 40 s on a laptop-class CPU, so this is fine.
- **Drape once, then skin** (what the PoC does, and what games do). The garment keeps
  its draped folds and moves rigidly with the bones. There is no swinging hem or
  sliding fabric during the clip. Cheap: the clip costs about 4 KB, and it works
  in real time on every phone.
- **Per-clip cloth bake** (a later extra): simulate the clip and store the result as
  vertex animation (morph targets, or a vertex-animation texture). Real cloth
  motion, but about 50 KB–1 MB per clip per garment, and several minutes of CPU each.
  Only for a "hero" clip, if ever.
- **Fit is approximate.** The result is "how it roughly sits on my proportions",
  not a size recommender. Stretch, fabric weight and brand-specific cuts are
  guessed from presets.

### 3.6 Export, compression and viewing

- **Format:** glTF 2.0 binary (**GLB**): one twin GLB, one GLB per garment (same
  skeleton, same bone names), and optionally one baked outfit GLB.
- **Compression:** `gltf-transform optimize` (MIT) with Draco geometry
  (`KHR_draco_mesh_compression`, Apache-2.0 decoder) or meshopt
  (`EXT_meshopt_compression`, MIT). Use **Draco for both clients** (smallest; PoC:
  243 KB), and textures as **KTX2/Basis** (`KHR_texture_basisu`) or plain JPEG.
  WebP textures are fine for three.js, but check Filament support on a device
  before relying on them. Blender's own Draco export needs the Draco library that
  ships with the full Blender build; the PyPI `bpy` build lacks it, which is why the
  PoC compresses in a separate step.
- **Web:** three.js (MIT) `GLTFLoader` + `DRACOLoader` (+ `MeshoptDecoder`), or
  `<model-viewer>` (Apache-2.0) for the simplest viewer. On tap: fetch the garment
  GLB, bind its `SkinnedMesh` to the twin's `Skeleton` (same bone names), fade it in
  (soft, short; `prefers-reduced-motion` → no fade, no autoplay), and play the
  `TryOn` clip with an `AnimationMixer` crossfade. This fits the web's blue design
  (accent background, one clean row per garment, details on tap).
- **Android:** **SceneView** (Apache-2.0, Compose, built on **Filament**) loads GLB,
  plays its animations, and supports Draco and KTX2. Rebinding separate garment
  GLBs onto one skeleton is fiddlier in Filament, so **start Android with baked outfit
  GLBs** (the existing `bake_outfit_3d` job: twin + garments merged into one file,
  re-baked when the outfit changes). Move to per-garment GLBs later. Gold design,
  short motion, respects the system's animation scale.

## 4. How it plugs into the existing job queue

New job types (add to `JOB_TYPES` in `wardrobeCore.ts`; the DB column is free text):

| Job | Target | Payload (server → worker) | Result (worker → server) | Server on `done` |
|---|---|---|---|---|
| `build_twin_mesh` | avatar id | profile measurements, optional photo paths, optional `cameras_path` | `twinGlbPath`, `thumbnailPath`, `metrics` (achieved girths) | set `wardrobe_avatars.twin_glb_path`, `twin_metrics_json` |
| `build_garment` | garment id | category, template key + params, photo/cutout paths, `twinGlbPath` | `garmentGlbPath`, `thumbnailPath`, `previewPath` (mp4/webp), `templateParams` | set `wardrobe_garments.glb_path`, `preview_path`, `status='ready'` |
| `bake_outfit_3d` (exists) | outfit id | garment GLB paths in layering order (`sortGarmentsForLayering`) | `outfitGlbPath` | set `wardrobe_outfits.baked_glb_path` |
| `tryon_preview` (exists) | outfit id | as above + clip name | `previewPath` | set `preview_renders_json` |

Additive schema changes (`ADD COLUMN IF NOT EXISTS`, plus an `ensure…()` function in
code, as PLAN.md requires):

```sql
ALTER TABLE wardrobe_avatars  ADD COLUMN IF NOT EXISTS twin_glb_path TEXT;
ALTER TABLE wardrobe_avatars  ADD COLUMN IF NOT EXISTS twin_metrics_json JSONB NOT NULL DEFAULT '{}';
ALTER TABLE wardrobe_avatars  ADD COLUMN IF NOT EXISTS rig_version TEXT;
ALTER TABLE wardrobe_garments ADD COLUMN IF NOT EXISTS barcode TEXT;
ALTER TABLE wardrobe_garments ADD COLUMN IF NOT EXISTS brand TEXT;
ALTER TABLE wardrobe_garments ADD COLUMN IF NOT EXISTS template_key TEXT;
ALTER TABLE wardrobe_garments ADD COLUMN IF NOT EXISTS template_params_json JSONB NOT NULL DEFAULT '{}';
ALTER TABLE wardrobe_garments ADD COLUMN IF NOT EXISTS glb_path TEXT;
ALTER TABLE wardrobe_garments ADD COLUMN IF NOT EXISTS preview_path TEXT;
ALTER TABLE wardrobe_garments ADD COLUMN IF NOT EXISTS build_status TEXT NOT NULL DEFAULT 'none';
ALTER TABLE wardrobe_outfits  ADD COLUMN IF NOT EXISTS baked_glb_path TEXT;
CREATE TABLE IF NOT EXISTS wardrobe_barcode_cache (
  barcode TEXT PRIMARY KEY, source TEXT NOT NULL, result_json JSONB NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
); -- shared, holds no personal data: product facts only
```

New routes: `POST /api/wardrobe/avatars/:id/mesh` (enqueue `build_twin_mesh`),
`POST /api/wardrobe/garments/:id/build`, and `GET /api/wardrobe/garments/lookup?barcode=`.
Each route calls `cancelActiveJobsForTarget` first, like the avatar retry does.

Worker (`worker.py`): add a dispatch on `job_type`. The handlers run Blender as a
subprocess (`blender -b --factory-startup -P step.py -- job.json`) and then
`gltf-transform optimize`, reusing `AnchorWorkerClient` (claim, progress, upload,
PATCH). Send a heartbeat via `PATCH {progressPct, stageLabel}` at least every
minute, so the requeue rule from §2 can tell a live worker from a dead one. Cache
Blender (~400 MB), the node modules and the MPFB2 assets in Google Drive, so that
a new session starts in about 30 s instead of about 3 min.

## 5. Privacy and security

- Body measurements, the twin and body photos are **sensitive personal data**.
  Everything stays in the **private** blob store under `wardrobe/<uid>/`, and
  is served only through auth-checked routes that verify ownership
  (`isOwnedWardrobePath`). There are never public URLs.
- **Delivery:** keep the existing proxy (`/api/wardrobe/asset`). At about 0.2–0.6 MB
  per model the function bandwidth is negligible. If the blob store offers
  short-lived signed download URLs, hand out 5-minute URLs instead, to skip the
  function. File names already carry a random suffix and are never rewritten, so
  clients can cache them for a long time (`private, max-age=31536000, immutable`)
  and keep a disk LRU cache on the phone (about 50 MB).
- **Raw inputs are deleted after the build**, as the existing code already does for
  the 360° video. Keep garment photos only if the garment list shows them (it does
  today); otherwise keep the cutout and drop the original.
- **Third parties:** the barcode lookup sends only the barcode number, from the
  server, and the result is cached. No face or body photo goes to any external API.
  Colab/Kaggle process the data on Google's or Kaggle's machines, which are wiped at
  disconnect. Nothing is kept in Drive unless the owner chooses to, and only the
  owner's own worker token can read their files.
- **Worker tokens:** already hashed, expiring, revocable and per-user. In Colab use
  the Secrets panel, never a notebook cell with the token in it (the PoC notebook
  reads `ANCHOR_WORKER_TOKEN` from Secrets, or from a `getpass` prompt).
- **Account deletion:** extend `listAllWardrobeBlobPaths` with every new path
  column (§2, point 5).

## 6. Colab GPU time: honest limits

- **Free Colab:** usually a T4 (16 GB), but it is **not guaranteed**: usage limits
  change, a GPU can be unavailable at busy times, idle sessions disconnect after
  about 90 min, and sessions end after at most about 12 h. Jobs only run while you
  have the worker notebook open, so Anchor must show "Queued — open the Colab
  worker" honestly rather than a spinner.
- **Colab Pro** (about $10/month, compute units; student offers vary by country and
  year, so check the current one) gives priority GPUs, longer sessions and
  background execution. A T4 costs roughly 2 units an hour, so 100 units ≈ 50 T4 hours.
- **Kaggle:** about 30 GPU hours a week for free. The existing worker notebook
  already supports it. A good backup.
- **Per-job budget on a T4 (estimates):** session start about 3 min (about 30 s with
  the Drive cache), twin mesh 2–5 min, garment 2–4 min (the drape on CPU dominates),
  outfit bake under 1 min, 2 s preview render 1–2 min. Adding 10 garments in one
  sitting ≈ 40 min. That fits the free tier comfortably.
- **Paid fallback if you ever want always-on:** a pay-per-second GPU host (Modal,
  RunPod and similar) running the same worker; cents per job. Not needed for one user.

## 7. Storage and size budget

| Asset | Size (Draco + compressed textures) |
|---|---|
| Twin GLB (about 25k tris, 1024² texture, 5 clips) | 0.3–0.6 MB |
| Garment GLB (about 8–12k tris, 512–1024² texture) | 0.1–0.3 MB |
| Garment thumbnail (WebP) | 20–40 KB |
| 2 s preview clip (540×720 MP4) | 0.15–0.3 MB |
| Garment photos after resize (front + back) | about 0.5 MB |
| Baked outfit GLB | 0.5–1 MB |

100 garments + 20 outfits + the twin ≈ **110–130 MB** in the private store, and about
0.3 MB per garment tap over the network (one fetch, then cached). The splat avatar
(`.spz`, tens of MB) remains the biggest single file.

## 8. Phased build plan

| Phase | What | Effort | Done when |
|---|---|---|---|
| **0. PoC** (this session) | Notebook: measured body, jeans template, drape, rig, clip, renders, compressed GLB, token check | done | Owner runs it on Colab and sends back `metrics.json` + `turntable.mp4` |
| **1. Mesh twin in the queue** | §2 fixes (GLB upload, folders by job type, stale-job requeue, PATCH branches, deletion paths); `build_twin_mesh` with MPFB2 fitted to the profile (PoC loft as fallback); standard rig + 3 clips; worker dispatch; `/wardrobe` shows the twin in three.js | 3–4 sessions | The twin appears on the website from "Build my twin" with no manual steps |
| **2. Garments** | Barcode scan (web) + cached lookup route; templates for jeans + T-shirt first, then hoodie and shorts; photo cutout + colour + fabric preset + panel projection; `build_garment`; garment list, tap → try-on with crossfade | 4–6 sessions | Barcode + 2 photos → garment on the twin in under 5 min of worker time |
| **3. Android** | Wardrobe screen with SceneView; baked outfit GLB through `bake_outfit_3d`; authenticated download + disk cache; ML Kit barcode scan | 3–5 sessions | The same twin and outfits on the phone, loaded from cache in under 1 s |
| **4. Likeness** | Silhouette fit to the existing 360° capture (COLMAP cameras + rembg masks) under the measurement constraints; head and hand texture projection; hair from the CC0 library | 5–10 sessions, research-y | The owner rates it as "clearly me" at full-body distance |
| **5. Realism extras** | More templates; GarmentCode patterns + Warp GPU cloth; optional per-clip cloth bake for one hero clip; layering (tucked, open jacket) | open-ended | As wanted |

## 9. Owner: how to run the PoC

1. Open `wardrobe/research/colab/twin_and_jeans.ipynb` in Colab: GitHub tab → this
   repository → branch `claude/anchor-rework`. Set the runtime to T4 GPU.
2. Fill in the 🟡 cells: measurements, skin tone, jeans fit and colour, and
   optionally the barcode and 1–2 photos of the jeans.
3. Run all. After 5–10 min you get a turntable, the try-on clip, a 3D viewer and a zip.
4. Optional: add `ANCHOR_WORKER_TOKEN` in Colab Secrets and run the last cell to
   check the token against your Anchor site. It changes nothing in the queue.
5. Keep the zip private, since it contains your body. Share back only
   `metrics.json` and `turntable.mp4` if you want the next session to tune the body.

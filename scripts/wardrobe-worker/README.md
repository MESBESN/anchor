# Anchor Wardrobe — Free Cloud GPU Worker

Builds your photorealistic 3D Gaussian Splat Twin from a 360° walk-around video on **free Google Colab (T4)** or **Kaggle (2×T4)** GPUs so your Mac stays idle and monthly hosting stays **$0**.

## 1. One-Time Setup in Anchor (`web/`)

1. **Create a separate private Vercel Blob store** (keeps body scans & 3D models out of Anchor's public bucket):
   ```bash
   vercel blob create-store anchor-wardrobe-private --access private
   ```
   Copy the generated read-write token into your Vercel environment variables (and `web/.env.local` for local testing) as:
   ```bash
   WARDROBE_BLOB_READ_WRITE_TOKEN=vercel_blob_rw_...
   ```
   *(When running locally in `next dev` without that env var, Anchor automatically uses a git-ignored `web/.wardrobe-local/` folder.)*

2. **Apply the database schema**:
   ```bash
   cd web
   npm run init-db
   ```

## 2. How to Film the Clearest 360° Capture

- **Clothing**: Fitted t-shirt and fitted pants/shorts (avoid baggy jackets during the base scan so your true silhouette is captured).
- **Lighting**: Bright, even, diffused light (outdoors in shade or evenly lit room — avoid harsh backlight).
- **Pose**: Relaxed A-pose (arms slightly away from your sides, hands open, feet shoulder-width apart), holding still.
- **Camera motion**: Have someone walk slowly in a full 360° circle around you over **30–45 seconds** — one smooth pass at chest height, plus a slightly higher pass focusing cleanly on your head and shoulders.

## 3. Running the Free GPU Worker

1. Open `/wardrobe` in Anchor, fill out your real body measurements, and upload your 360° video.
2. In the **Free Cloud GPU Worker** card, click **Generate Token** and copy the `aw_...` token.
3. Open `scripts/wardrobe-worker/anchor_gpu_worker.ipynb` in Google Colab (with **T4 GPU** enabled) or Kaggle (**GPU T4 x2**).
4. Paste your Anchor URL and `aw_...` token and run the cells.
5. As soon as the `.spz` 3D Twin finishes uploading, Anchor marks your 3D Twin **ready** and **immediately deletes the raw 360° video** from private storage.

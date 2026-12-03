#!/usr/bin/env python3
"""
Anchor Wardrobe Free Cloud CUDA GPU Worker (Milestone 1: build_avatar).

Runs on Google Colab (T4 GPU) or Kaggle (2xT4 GPU) with zero local Mac load.
Polls Anchor's /api/wardrobe/worker/* endpoints using a revocable worker token,
processes queued 360-degree capture videos into compressed 3D Gaussian Splats,
renders 8 canonical viewpoints, uploads outputs privately, and lets Anchor
auto-purge the raw capture video.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any, Callable

import requests


def run_cmd(cmd: list[str], cwd: Path | None = None, env: dict[str, str] | None = None) -> None:
    print("+", " ".join(cmd), flush=True)
    subprocess.run(cmd, cwd=str(cwd) if cwd else None, env=env, check=True)


class AnchorWorkerClient:
    def __init__(self, base_url: str, token: str) -> None:
        self.base_url = base_url.rstrip("/")
        self.session = requests.Session()
        self.session.headers.update({"Authorization": f"Bearer {token}"})

    def claim_next(self) -> dict[str, Any] | None:
        res = self.session.post(f"{self.base_url}/api/wardrobe/worker/claim", timeout=30)
        res.raise_for_status()
        data = res.json()
        return data if data.get("job") else None

    def update_job(
        self,
        job_id: int,
        *,
        status: str | None = None,
        progress_pct: int | None = None,
        stage_label: str | None = None,
        error_message: str | None = None,
        result: dict[str, Any] | None = None,
    ) -> None:
        payload: dict[str, Any] = {}
        if status is not None:
            payload["status"] = status
        if progress_pct is not None:
            payload["progressPct"] = progress_pct
        if stage_label is not None:
            payload["stageLabel"] = stage_label
        if error_message is not None:
            payload["errorMessage"] = error_message
        if result is not None:
            payload["result"] = result
        res = self.session.patch(
            f"{self.base_url}/api/wardrobe/worker/jobs/{job_id}",
            json=payload,
            timeout=30,
        )
        res.raise_for_status()

    def download_asset(self, remote_path: str, dest: Path) -> None:
        with self.session.get(
            f"{self.base_url}/api/wardrobe/worker/download",
            params={"path": remote_path},
            stream=True,
            timeout=180,
        ) as res:
            res.raise_for_status()
            with open(dest, "wb") as f:
                for chunk in res.iter_content(chunk_size=1024 * 256):
                    if chunk:
                        f.write(chunk)

    def upload_artifact(self, job_id: int, local_path: Path, name: str | None = None) -> str:
        artifact_name = name or local_path.name
        with open(local_path, "rb") as f:
            res = self.session.post(
                f"{self.base_url}/api/wardrobe/worker/upload",
                data={"jobId": str(job_id), "name": artifact_name},
                files={"file": (artifact_name, f)},
                timeout=300,
            )
        res.raise_for_status()
        return str(res.json()["path"])


def extract_sharp_frames(video_path: Path, raw_dir: Path, target_count: int = 84) -> list[Path]:
    """Extract evenly spaced frames, then keep the sharpest subset via Laplacian variance."""
    import cv2

    raw_dir.mkdir(parents=True, exist_ok=True)
    candidates_dir = raw_dir / "_candidates"
    candidates_dir.mkdir(parents=True, exist_ok=True)

    run_cmd(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(video_path),
            "-vf",
            "fps=4,scale='min(1280,iw)':-2",
            "-q:v",
            "2",
            str(candidates_dir / "frame_%04d.jpg"),
        ]
    )

    all_frames = sorted(candidates_dir.glob("frame_*.jpg"))
    if len(all_frames) < 12:
        raise RuntimeError(f"Only {len(all_frames)} frames extracted from video; need at least 12.")

    scored: list[tuple[float, int, Path]] = []
    for idx, frame_path in enumerate(all_frames):
        img = cv2.imread(str(frame_path), cv2.IMREAD_GRAYSCALE)
        if img is None:
            continue
        sharpness = float(cv2.Laplacian(img, cv2.CV_64F).var())
        scored.append((sharpness, idx, frame_path))

    # Divide timeline into buckets so we keep full 360 coverage while picking sharpest per bucket.
    buckets = min(target_count, len(scored))
    bucket_size = len(scored) / buckets
    kept: list[Path] = []
    for b in range(buckets):
        start = int(math.floor(b * bucket_size))
        end = max(start + 1, int(math.floor((b + 1) * bucket_size)))
        best = max(scored[start:end], key=lambda item: item[0])
        out_path = raw_dir / f"img_{b:04d}.jpg"
        shutil.copy2(best[2], out_path)
        kept.append(out_path)

    shutil.rmtree(candidates_dir, ignore_errors=True)
    return kept


def isolate_subject_frames(
    frames: list[Path],
    clean_dir: Path,
    on_progress: Callable[[int, int], None] | None = None,
) -> list[Path]:
    """Remove background with rembg (BiRefNet human/general) onto clean neutral light paper."""
    from PIL import Image
    from rembg import new_session, remove

    clean_dir.mkdir(parents=True, exist_ok=True)
    try:
        session = new_session("birefnet-general-lite")
    except Exception:
        session = new_session("u2net_human_seg")

    outputs: list[Path] = []
    total = len(frames)
    for idx, frame in enumerate(frames, start=1):
        out_path = clean_dir / f"{frame.stem}.png"
        with Image.open(frame) as im:
            rgba = remove(im.convert("RGB"), session=session)
            bg = Image.new("RGBA", rgba.size, (254, 250, 234, 255))
            composited = Image.alpha_composite(bg, rgba.convert("RGBA")).convert("RGB")
            composited.save(out_path, format="PNG")
        outputs.append(out_path)
        if idx == 1 or idx % 5 == 0 or idx == total:
            print(f"Isolating body {idx}/{total}...", flush=True)
            if on_progress is not None:
                on_progress(idx, total)
    return outputs


def run_colmap_sfm(images_dir: Path, colmap_dir: Path) -> Path:
    """Estimate 360 camera poses using COLMAP (or GLOMAP when available)."""
    db_path = colmap_dir / "database.db"
    sparse_dir = colmap_dir / "sparse"
    colmap_dir.mkdir(parents=True, exist_ok=True)
    sparse_dir.mkdir(parents=True, exist_ok=True)

    run_cmd(
        [
            "colmap",
            "feature_extractor",
            "--database_path",
            str(db_path),
            "--image_path",
            str(images_dir),
            "--ImageReader.single_camera",
            "1",
            "--ImageReader.camera_model",
            "SIMPLE_RADIAL",
        ]
    )
    run_cmd(
        [
            "colmap",
            "exhaustive_matcher",
            "--database_path",
            str(db_path),
        ]
    )

    if shutil.which("glomap"):
        run_cmd(
            [
                "glomap",
                "mapper",
                "--database_path",
                str(db_path),
                "--image_path",
                str(images_dir),
                "--output_path",
                str(sparse_dir),
            ]
        )
    else:
        run_cmd(
            [
                "colmap",
                "mapper",
                "--database_path",
                str(db_path),
                "--image_path",
                str(images_dir),
                "--output_path",
                str(sparse_dir),
            ]
        )

    model_dir = sparse_dir / "0"
    if not model_dir.exists():
        raise RuntimeError("COLMAP could not reconstruct camera poses. Film slower in even light.")
    return colmap_dir


def ensure_fused_ssim_shim(work_dir: Path) -> Path | None:
    """Provide a pure-PyTorch CUDA fused_ssim shim when the C++ fused-ssim wheel fails to build."""
    try:
        __import__("fused_ssim")
        return None
    except ImportError:
        pass

    shim_root = work_dir / "_shims"
    pkg_dir = shim_root / "fused_ssim"
    pkg_dir.mkdir(parents=True, exist_ok=True)
    (pkg_dir / "__init__.py").write_text(
        '''import torch
import torch.nn.functional as F


def _gaussian_window(window_size: int, channels: int, device: torch.device, dtype: torch.dtype) -> torch.Tensor:
    coords = torch.arange(window_size, device=device, dtype=dtype) - window_size // 2
    g = torch.exp(-(coords ** 2) / (2.0 * 1.5 ** 2))
    g = g / g.sum()
    kernel = (g[:, None] * g[None, :]).unsqueeze(0).unsqueeze(0)
    return kernel.expand(channels, 1, window_size, window_size).contiguous()


def fused_ssim(img1: torch.Tensor, img2: torch.Tensor, padding: str = "same", train: bool = True) -> torch.Tensor:
    channels = img1.shape[1]
    window_size = 11
    pad = window_size // 2 if padding == "same" else 0
    window = _gaussian_window(window_size, channels, img1.device, img1.dtype)

    mu1 = F.conv2d(img1, window, padding=pad, groups=channels)
    mu2 = F.conv2d(img2, window, padding=pad, groups=channels)
    mu1_sq = mu1 * mu1
    mu2_sq = mu2 * mu2
    mu1_mu2 = mu1 * mu2

    sigma1_sq = F.conv2d(img1 * img1, window, padding=pad, groups=channels) - mu1_sq
    sigma2_sq = F.conv2d(img2 * img2, window, padding=pad, groups=channels) - mu2_sq
    sigma12 = F.conv2d(img1 * img2, window, padding=pad, groups=channels) - mu1_mu2

    c1 = 0.01 ** 2
    c2 = 0.03 ** 2
    ssim_map = ((2.0 * mu1_mu2 + c1) * (2.0 * sigma12 + c2)) / (
        (mu1_sq + mu2_sq + c1) * (sigma1_sq + sigma2_sq + c2)
    )
    return ssim_map.mean()
'''
    )
    print("Using pure-PyTorch CUDA fused_ssim shim.", flush=True)
    return shim_root


def train_gaussian_splat(
    colmap_dir: Path,
    out_dir: Path,
    steps: int = 12000,
    shim_dir: Path | None = None,
) -> Path:
    """Train 3D Gaussian Splat on CUDA using brush CLI or gsplat trainer."""
    out_dir.mkdir(parents=True, exist_ok=True)
    ply_path = out_dir / "avatar.ply"

    brush_bin = shutil.which("brush_app") or shutil.which("brush")
    if brush_bin:
        run_cmd(
            [
                brush_bin,
                str(colmap_dir),
                "--with-viewer=false",
                "--total-steps",
                str(steps),
                "--export-path",
                str(out_dir),
                "--export-name",
                "avatar.ply",
            ]
        )
        if ply_path.exists():
            return ply_path

    # Fallback: gsplat simple_trainer (installed via pip/git in Colab setup cell)
    trainer = os.environ.get("GSPLAT_TRAINER_PATH", "/content/gsplat/examples/simple_trainer.py")
    if Path(trainer).exists():
        env = os.environ.copy()
        extra_paths = [str(Path(trainer).parent)]
        if shim_dir is not None:
            extra_paths.insert(0, str(shim_dir))
        if env.get("PYTHONPATH"):
            extra_paths.append(env["PYTHONPATH"])
        env["PYTHONPATH"] = os.pathsep.join(extra_paths)

        run_cmd(
            [
                sys.executable,
                trainer,
                "default",
                "--data_dir",
                str(colmap_dir),
                "--data_factor",
                "1",
                "--result_dir",
                str(out_dir),
                "--max_steps",
                str(steps),
                "--disable_viewer",
                "--save_ply",
            ],
            env=env,
        )
        plys = sorted((out_dir / "ply").glob("*.ply")) if (out_dir / "ply").exists() else []
        if not plys:
            plys = sorted(out_dir.rglob("*.ply"))
        if plys:
            shutil.copy2(plys[-1], ply_path)
            return ply_path

    raise RuntimeError("Neither brush CLI nor gsplat trainer found on PATH.")


def compress_ply_to_spz(ply_path: Path) -> Path:
    """Compress raw .ply (~80-150 MB) into ~3-8 MB .spz when spz package is available."""
    spz_path = ply_path.with_suffix(".spz")
    try:
        import spz  # type: ignore

        cloud = spz.load_ply(str(ply_path))
        spz.save_spz(cloud, spz.PackOptions(), str(spz_path))
        if spz_path.exists() and spz_path.stat().st_size > 0:
            return spz_path
    except Exception as exc:
        print(f"SPZ compression skipped ({exc}); uploading .ply instead.", flush=True)
    return ply_path


def select_canonical_views(frames: list[Path], out_dir: Path) -> dict[str, Path]:
    """Pick 8 evenly spaced 360 viewpoints from the clean subject frames as canonical renders."""
    out_dir.mkdir(parents=True, exist_ok=True)
    labels = [
        "front",
        "front_right",
        "right",
        "back_right",
        "back",
        "back_left",
        "left",
        "front_left",
    ]
    selected: dict[str, Path] = {}
    if not frames:
        return selected
    for i, label in enumerate(labels):
        idx = min(len(frames) - 1, round(i * (len(frames) - 1) / len(labels)))
        dest = out_dir / f"canonical_{label}.png"
        shutil.copy2(frames[idx], dest)
        selected[label] = dest
    return selected


def process_build_avatar(client: AnchorWorkerClient, payload: dict[str, Any]) -> None:
    job = payload["job"]
    job_id = int(job["id"])
    avatar = payload.get("avatar") or {}
    profile = payload.get("profile") or {}
    raw_video_path = (job.get("payload_json") or {}).get("rawVideoPath") or avatar.get("raw_video_path")
    if not raw_video_path:
        raise RuntimeError("Job missing rawVideoPath.")

    with tempfile.TemporaryDirectory(prefix=f"anchor-job-{job_id}-") as tmp:
        work = Path(tmp)
        video_file = work / "capture.mp4"

        client.update_job(job_id, status="running", progress_pct=10, stage_label="Downloading 360° video")
        client.download_asset(raw_video_path, video_file)

        client.update_job(job_id, progress_pct=22, stage_label="Extracting sharpest 360° frames")
        raw_frames = extract_sharp_frames(video_file, work / "raw_frames")

        client.update_job(job_id, progress_pct=38, stage_label="Isolating body from background")
        clean_dir = work / "colmap" / "images"

        def on_mask_progress(done: int, total: int) -> None:
            pct = 38 + round((done / max(1, total)) * 16)
            client.update_job(
                job_id,
                progress_pct=min(54, pct),
                stage_label=f"Isolating body ({done}/{total})",
            )

        clean_frames = isolate_subject_frames(raw_frames, clean_dir, on_progress=on_mask_progress)

        client.update_job(job_id, progress_pct=55, stage_label="Estimating 360° camera poses (COLMAP)")
        colmap_dir = run_colmap_sfm(clean_dir, work / "colmap")

        client.update_job(job_id, progress_pct=78, stage_label="Training 3D Gaussian Splat on CUDA")
        shim_dir = ensure_fused_ssim_shim(work)
        ply_path = train_gaussian_splat(colmap_dir, work / "splat_out", shim_dir=shim_dir)

        client.update_job(job_id, progress_pct=90, stage_label="Compressing .spz & preparing canonical views")
        final_splat = compress_ply_to_spz(ply_path)
        canonical_files = select_canonical_views(clean_frames, work / "canonical")

        cameras_meta = work / "cameras.json"
        cameras_meta.write_text(
            json.dumps(
                {
                    "frame_count": len(clean_frames),
                    "height_cm": profile.get("height_cm"),
                    "angles": list(canonical_files.keys()),
                },
                indent=2,
            )
        )

        client.update_job(job_id, progress_pct=95, stage_label="Uploading private 3D Twin")
        splat_remote = client.upload_artifact(job_id, final_splat, final_splat.name)
        cameras_remote = client.upload_artifact(job_id, cameras_meta, "cameras.json")

        canonical_remote: dict[str, str] = {}
        thumb_remote: str | None = None
        for angle, local_img in canonical_files.items():
            uploaded = client.upload_artifact(job_id, local_img, local_img.name)
            canonical_remote[angle] = uploaded
            if angle == "front":
                thumb_remote = uploaded

        client.update_job(
            job_id,
            status="done",
            progress_pct=100,
            stage_label="3D Twin ready (raw video purged)",
            result={
                "splatPath": splat_remote,
                "camerasPath": cameras_remote,
                "thumbnailPath": thumb_remote,
                "canonicalRenders": canonical_remote,
            },
        )
        print(f"Job #{job_id} complete -> {splat_remote}", flush=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="Anchor Wardrobe Cloud GPU Worker")
    parser.add_argument("--url", default=os.environ.get("ANCHOR_URL", ""), help="Anchor web URL")
    parser.add_argument(
        "--token",
        default=os.environ.get("WARDROBE_WORKER_TOKEN", ""),
        help="Wardrobe worker bearer token (aw_...)",
    )
    parser.add_argument("--once", action="store_true", help="Process at most one queued job and exit")
    parser.add_argument("--poll-seconds", type=int, default=8, help="Polling interval when idle")
    args = parser.parse_args()

    if not args.url or not args.token:
        print("Set ANCHOR_URL and WARDROBE_WORKER_TOKEN (or pass --url and --token).", file=sys.stderr)
        return 1

    client = AnchorWorkerClient(args.url, args.token)
    print(f"Anchor Wardrobe GPU Worker connected to {args.url}", flush=True)

    while True:
        claimed = None
        try:
            claimed = client.claim_next()
            if not claimed:
                if args.once:
                    print("No queued jobs.")
                    return 0
                time.sleep(args.poll_seconds)
                continue

            job = claimed["job"]
            job_id = int(job["id"])
            job_type = job["job_type"]
            print(f"Claimed job #{job_id} ({job_type})", flush=True)

            if job_type == "build_avatar":
                process_build_avatar(client, claimed)
            else:
                client.update_job(
                    job_id,
                    status="failed",
                    error_message=f"Job type '{job_type}' requires Milestone 2/3 worker update.",
                )

            if args.once:
                return 0
        except KeyboardInterrupt:
            print("Worker stopped.")
            return 0
        except Exception as exc:
            print(f"Worker error: {exc}", file=sys.stderr, flush=True)
            if claimed and claimed.get("job"):
                try:
                    client.update_job(
                        int(claimed["job"]["id"]),
                        status="failed",
                        stage_label="Failed",
                        error_message=str(exc)[:480],
                    )
                except Exception as report_exc:
                    print(f"Failed to report job error: {report_exc}", file=sys.stderr)
            if args.once:
                return 1
            time.sleep(args.poll_seconds)


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""
Anchor Wardrobe Free Cloud CUDA GPU Worker (Milestone 1: build_avatar).

Runs on Google Colab (T4 GPU) or Kaggle (2xT4 GPU) with zero local Mac load.
Pipeline:
  1. Extract sharpest 360° frames (ffmpeg + Laplacian filter).
  2. Run COLMAP SfM on original unmasked frames for rock-solid camera poses.
  3. Segment human subject cleanly (u2net_human_seg on CPU or BiRefNet on CUDA).
  4. Train a self-contained CUDA 3D Gaussian Splat directly via `gsplat` (no example scripts).
  5. Compress to .spz, upload artifacts privately, and let Anchor purge the raw video.
"""

from __future__ import annotations

import argparse
import gzip
import json
import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
from pathlib import Path
from typing import Any, Callable


BG_RGB_UINT8 = (254, 250, 234)
BG_RGB_FLOAT = (254.0 / 255.0, 250.0 / 255.0, 234.0 / 255.0)


def run_cmd(cmd: list[str], cwd: Path | None = None, env: dict[str, str] | None = None) -> None:
    print("+", " ".join(cmd), flush=True)
    subprocess.run(cmd, cwd=str(cwd) if cwd else None, env=env, check=True)


def _infer_content_type(name: str) -> str:
    ext = Path(name).suffix.lower()
    if ext == ".json":
        return "application/json"
    if ext in {".jpg", ".jpeg"}:
        return "image/jpeg"
    if ext == ".png":
        return "image/png"
    if ext == ".webp":
        return "image/webp"
    if ext == ".glb":
        return "model/gltf-binary"
    if ext == ".mp4":
        return "video/mp4"
    if ext == ".webm":
        return "video/webm"
    return "application/octet-stream"


class Heartbeat:
    """Pings the job every minute while a long step (COLMAP, training) runs without
    progress updates. Anchor requeues a claimed job whose heartbeat is over 10 minutes old."""

    def __init__(self, client: "AnchorWorkerClient", job_id: int, every_seconds: int = 60) -> None:
        self._client, self._job_id, self._every = client, job_id, every_seconds
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._run, daemon=True)

    def _run(self) -> None:
        import requests

        while not self._stop.wait(self._every):
            try:
                # An empty PATCH changes nothing but the heartbeat. Own request: Session is not thread-safe.
                requests.patch(
                    f"{self._client.base_url}/api/wardrobe/worker/jobs/{self._job_id}",
                    json={},
                    headers={"Authorization": self._client.session.headers["Authorization"]},
                    timeout=30,
                )
            except Exception as exc:  # a missed beat is not fatal
                print(f"Heartbeat failed: {exc}", file=sys.stderr, flush=True)

    def __enter__(self) -> "Heartbeat":
        self._thread.start()
        return self

    def __exit__(self, *exc: object) -> None:
        self._stop.set()


class AnchorWorkerClient:
    def __init__(self, base_url: str, token: str) -> None:
        import requests

        self._requests = requests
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
        size_bytes = local_path.stat().st_size
        content_type = _infer_content_type(artifact_name)

        if size_bytes >= 3_500_000:
            init_res = self.session.post(
                f"{self.base_url}/api/wardrobe/worker/upload",
                json={
                    "jobId": job_id,
                    "name": artifact_name,
                    "contentType": content_type,
                    "sizeBytes": size_bytes,
                },
                timeout=30,
            )
            init_res.raise_for_status()
            ticket = init_res.json()
            if ticket.get("mode") == "direct" and ticket.get("uploadUrl"):
                raw_bytes = local_path.read_bytes()
                base_headers = dict(ticket.get("headers") or {})

                if ticket.get("mpuUrl") and size_bytes > 5 * 1024 * 1024:
                    mpu_url = str(ticket["mpuUrl"])
                    create_res = self._requests.post(
                        mpu_url,
                        headers={**base_headers, "x-mpu-action": "create"},
                        timeout=60,
                    )
                    if not create_res.ok:
                        raise RuntimeError(
                            f"Direct MPU create failed ({create_res.status_code}): {create_res.text[:300]}"
                        )
                    mpu_info = create_res.json()
                    upload_id = str(mpu_info["uploadId"])
                    encoded_key = urllib.parse.quote(str(mpu_info["key"]), safe="")

                    part_size = 5 * 1024 * 1024
                    parts: list[dict[str, Any]] = []
                    total_parts = math.ceil(size_bytes / part_size)
                    for idx in range(total_parts):
                        start = idx * part_size
                        end = min(size_bytes, start + part_size)
                        part_num = idx + 1
                        part_res = self._requests.post(
                            mpu_url,
                            data=raw_bytes[start:end],
                            headers={
                                **base_headers,
                                "x-mpu-action": "upload",
                                "x-mpu-key": encoded_key,
                                "x-mpu-upload-id": upload_id,
                                "x-mpu-part-number": str(part_num),
                                "x-content-length": str(end - start),
                            },
                            timeout=300,
                        )
                        if not part_res.ok:
                            raise RuntimeError(
                                f"Direct MPU part {part_num}/{total_parts} failed ({part_res.status_code}): {part_res.text[:300]}"
                            )
                        parts.append({"partNumber": part_num, "etag": part_res.json()["etag"]})

                    complete_res = self._requests.post(
                        mpu_url,
                        json=parts,
                        headers={
                            **base_headers,
                            "content-type": "application/json",
                            "x-mpu-action": "complete",
                            "x-mpu-key": encoded_key,
                            "x-mpu-upload-id": upload_id,
                        },
                        timeout=120,
                    )
                    if not complete_res.ok:
                        raise RuntimeError(
                            f"Direct MPU complete failed ({complete_res.status_code}): {complete_res.text[:300]}"
                        )
                else:
                    put_res = self._requests.put(
                        str(ticket["uploadUrl"]),
                        data=raw_bytes,
                        headers={**base_headers, "x-content-length": str(size_bytes)},
                        timeout=600,
                    )
                    if not put_res.ok:
                        raise RuntimeError(
                            f"Direct blob upload failed ({put_res.status_code}): {put_res.text[:300]}"
                        )

                head_res = self.session.head(
                    f"{self.base_url}/api/wardrobe/worker/download",
                    params={"path": ticket["path"]},
                    timeout=30,
                )
                if head_res.ok:
                    remote_len = int(head_res.headers.get("content-length") or 0)
                    if remote_len != size_bytes:
                        raise RuntimeError(
                            f"Upload verification failed: local {size_bytes} bytes != remote {remote_len} bytes"
                        )

                print(
                    f"Uploaded {artifact_name} ({size_bytes / (1024 * 1024):.1f} MB) directly -> {ticket['path']}",
                    flush=True,
                )
                return str(ticket["path"])

        with open(local_path, "rb") as f:
            res = self.session.post(
                f"{self.base_url}/api/wardrobe/worker/upload",
                data={"jobId": str(job_id), "name": artifact_name},
                files={"file": (artifact_name, f, content_type)},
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


def _onnx_cuda_works() -> bool:
    """Detect cleanly whether onnxruntime-gpu can actually load CUDA libraries."""
    try:
        import onnxruntime as ort

        if "CUDAExecutionProvider" not in ort.get_available_providers():
            return False
        # Verify CUDA runtime shared libs can actually be loaded by checking preload_dlls / libcudart.
        if hasattr(ort, "preload_dlls"):
            try:
                ort.preload_dlls(cuda=True, cudnn=True)
            except Exception:
                pass
        import ctypes

        for lib in ("libcublasLt.so.12", "libcublasLt.so.13"):
            try:
                ctypes.CDLL(lib)
                if lib == "libcublasLt.so.13":
                    return True
            except OSError:
                continue
        return False
    except Exception:
        return False


def isolate_subject_frames(
    frames: list[Path],
    masked_dir: Path,
    masks_dir: Path,
    on_progress: Callable[[int, int], None] | None = None,
) -> list[Path]:
    """Segment the person from background onto warm paper RGB while preserving exact .jpg filenames."""
    from PIL import Image
    from rembg import new_session, remove

    masked_dir.mkdir(parents=True, exist_ok=True)
    masks_dir.mkdir(parents=True, exist_ok=True)

    use_cuda = _onnx_cuda_works()
    if use_cuda:
        model_name = "birefnet-general-lite"
        providers = ["CUDAExecutionProvider", "CPUExecutionProvider"]
    else:
        model_name = "u2net_human_seg"
        providers = ["CPUExecutionProvider"]

    print(f"Masking {len(frames)} frames with {model_name} ({providers[0]})...", flush=True)
    try:
        session = new_session(model_name, providers=providers)
    except Exception:
        session = new_session("u2net_human_seg", providers=["CPUExecutionProvider"])

    outputs: list[Path] = []
    total = len(frames)
    for idx, frame in enumerate(frames, start=1):
        out_img_path = masked_dir / frame.name
        out_mask_path = masks_dir / f"{frame.stem}.png"
        with Image.open(frame) as im:
            rgb = im.convert("RGB")
            rgba = remove(rgb, session=session).convert("RGBA")
            alpha = rgba.getchannel("A")
            alpha.save(out_mask_path, format="PNG")
            bg = Image.new("RGBA", rgba.size, (*BG_RGB_UINT8, 255))
            composited = Image.alpha_composite(bg, rgba).convert("RGB")
            composited.save(out_img_path, format="JPEG", quality=95)
        outputs.append(out_img_path)
        if idx == 1 or idx % 5 == 0 or idx == total:
            print(f"Isolating body {idx}/{total}...", flush=True)
            if on_progress is not None:
                on_progress(idx, total)
    return outputs


def _colmap_help_flag(subcommand: str, candidates: tuple[str, ...], env: dict[str, str]) -> list[str]:
    """Pick the supported COLMAP CLI flag across 3.8-3.11+ releases."""
    res = subprocess.run(
        ["colmap", subcommand, "--help"],
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    help_text = (res.stdout or "") + "\n" + (res.stderr or "")
    for flag in candidates:
        if flag in help_text:
            return [f"--{flag}", "0"]
    return []


def run_colmap_sfm(raw_images_dir: Path, colmap_dir: Path) -> Path:
    """Estimate 360° camera poses on original unmasked frames, then export TXT model."""
    db_path = colmap_dir / "database.db"
    sparse_dir = colmap_dir / "sparse"
    sparse_txt = colmap_dir / "sparse_txt"
    colmap_dir.mkdir(parents=True, exist_ok=True)
    sparse_dir.mkdir(parents=True, exist_ok=True)
    sparse_txt.mkdir(parents=True, exist_ok=True)

    # OpenCV sets QT_QPA_PLATFORM_PLUGIN_PATH to cv2/qt/plugins which aborts headless COLMAP.
    colmap_env = os.environ.copy()
    colmap_env.pop("QT_QPA_PLATFORM_PLUGIN_PATH", None)
    colmap_env.pop("QT_PLUGIN_PATH", None)
    colmap_env["QT_QPA_PLATFORM"] = "offscreen"

    extract_gpu_flags = _colmap_help_flag(
        "feature_extractor",
        ("FeatureExtraction.use_gpu", "SiftExtraction.use_gpu"),
        colmap_env,
    )
    match_gpu_flags = _colmap_help_flag(
        "exhaustive_matcher",
        ("FeatureMatching.use_gpu", "SiftMatching.use_gpu"),
        colmap_env,
    )

    run_cmd(
        [
            "colmap",
            "feature_extractor",
            "--database_path",
            str(db_path),
            "--image_path",
            str(raw_images_dir),
            "--ImageReader.single_camera",
            "1",
            "--ImageReader.camera_model",
            "SIMPLE_RADIAL",
            *extract_gpu_flags,
        ],
        env=colmap_env,
    )
    run_cmd(
        [
            "colmap",
            "exhaustive_matcher",
            "--database_path",
            str(db_path),
            *match_gpu_flags,
        ],
        env=colmap_env,
    )

    if shutil.which("glomap"):
        run_cmd(
            [
                "glomap",
                "mapper",
                "--database_path",
                str(db_path),
                "--image_path",
                str(raw_images_dir),
                "--output_path",
                str(sparse_dir),
            ],
            env=colmap_env,
        )
    else:
        run_cmd(
            [
                "colmap",
                "mapper",
                "--database_path",
                str(db_path),
                "--image_path",
                str(raw_images_dir),
                "--output_path",
                str(sparse_dir),
            ],
            env=colmap_env,
        )

    model_dir = sparse_dir / "0"
    if not model_dir.exists():
        raise RuntimeError("COLMAP could not reconstruct camera poses. Film slower in even light.")

    run_cmd(
        [
            "colmap",
            "model_converter",
            "--input_path",
            str(model_dir),
            "--output_path",
            str(sparse_txt),
            "--output_type",
            "TXT",
        ],
        env=colmap_env,
    )
    return sparse_txt


def _qvec_to_rotmat(qvec: list[float]) -> Any:
    import numpy as np

    w, x, y, z = qvec
    return np.array(
        [
            [1 - 2 * y * y - 2 * z * z, 2 * x * y - 2 * w * z, 2 * x * z + 2 * w * y],
            [2 * x * y + 2 * w * z, 1 - 2 * x * x - 2 * z * z, 2 * y * z - 2 * w * x],
            [2 * x * z - 2 * w * y, 2 * y * z + 2 * w * x, 1 - 2 * x * x - 2 * y * y],
        ],
        dtype=np.float32,
    )


def load_colmap_txt(
    sparse_txt: Path,
    masked_images_dir: Path,
    masks_dir: Path,
    max_side: int = 960,
) -> tuple[list[dict[str, Any]], Any, Any, float]:
    """Load COLMAP TXT cameras, poses, masked images, and foreground-filtered 3D points."""
    import numpy as np
    from PIL import Image

    cameras: dict[int, tuple[int, int, float, float, float, float]] = {}
    for line in (sparse_txt / "cameras.txt").read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split()
        cam_id = int(parts[0])
        model = parts[1]
        w, h = int(parts[2]), int(parts[3])
        params = [float(p) for p in parts[4:]]
        if model in ("SIMPLE_PINHOLE", "SIMPLE_RADIAL", "RADIAL"):
            fx = fy = params[0]
            cx, cy = params[1], params[2]
        elif model in ("PINHOLE", "OPENCV", "OPENCV_FISHEYE"):
            fx, fy, cx, cy = params[0], params[1], params[2], params[3]
        else:
            fx = fy = params[0]
            cx, cy = w / 2.0, h / 2.0
        cameras[cam_id] = (w, h, fx, fy, cx, cy)

    views: list[dict[str, Any]] = []
    cam_centers: list[Any] = []
    image_lines = [
        l.strip()
        for l in (sparse_txt / "images.txt").read_text().splitlines()
        if l.strip() and not l.strip().startswith("#")
    ]
    for i in range(0, len(image_lines), 2):
        parts = image_lines[i].split()
        qvec = [float(parts[1]), float(parts[2]), float(parts[3]), float(parts[4])]
        tvec = np.array([float(parts[5]), float(parts[6]), float(parts[7])], dtype=np.float32)
        cam_id = int(parts[8])
        name = " ".join(parts[9:])
        img_path = masked_images_dir / Path(name).name
        if not img_path.exists() or cam_id not in cameras:
            continue

        R = _qvec_to_rotmat(qvec)
        viewmat = np.eye(4, dtype=np.float32)
        viewmat[:3, :3] = R
        viewmat[:3, 3] = tvec
        cam_centers.append(-R.T @ tvec)

        orig_w, orig_h, fx, fy, cx, cy = cameras[cam_id]
        with Image.open(img_path) as im:
            im_rgb = im.convert("RGB")
            cur_w, cur_h = im_rgb.size
            scale = min(1.0, max_side / max(cur_w, cur_h))
            new_w = max(16, int(round(cur_w * scale)))
            new_h = max(16, int(round(cur_h * scale)))
            if (new_w, new_h) != (cur_w, cur_h):
                im_rgb = im_rgb.resize((new_w, new_h), Image.Resampling.LANCZOS)
            arr = np.asarray(im_rgb, dtype=np.float32) / 255.0

        sx = new_w / orig_w
        sy = new_h / orig_h
        K = np.array(
            [[fx * sx, 0.0, cx * sx], [0.0, fy * sy, cy * sy], [0.0, 0.0, 1.0]],
            dtype=np.float32,
        )

        mask_arr = None
        mask_path = masks_dir / f"{img_path.stem}.png"
        if mask_path.exists():
            with Image.open(mask_path) as m_im:
                m_resized = m_im.convert("L").resize((new_w, new_h), Image.Resampling.BILINEAR)
                mask_arr = np.asarray(m_resized, dtype=np.float32) / 255.0

        views.append(
            {
                "name": img_path.name,
                "width": new_w,
                "height": new_h,
                "K": K,
                "viewmat": viewmat,
                "image": arr,
                "mask": mask_arr,
            }
        )

    if len(views) < 6:
        raise RuntimeError(f"Only {len(views)} camera views matched COLMAP poses; need at least 6.")

    pts_xyz: list[list[float]] = []
    pts_rgb: list[list[float]] = []
    for line in (sparse_txt / "points3D.txt").read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split()
        pts_xyz.append([float(parts[1]), float(parts[2]), float(parts[3])])
        pts_rgb.append([float(parts[4]) / 255.0, float(parts[5]) / 255.0, float(parts[6]) / 255.0])

    xyz = np.array(pts_xyz, dtype=np.float32)
    rgb = np.array(pts_rgb, dtype=np.float32)
    if len(xyz) == 0:
        raise RuntimeError("COLMAP reconstructed 0 3D points.")

    # Focus initial 3D points on the subject when at least 500 points fall inside >= 2 masks.
    if all(v["mask"] is not None for v in views):
        fg_hits = np.zeros(len(xyz), dtype=np.int32)
        ones = np.ones((len(xyz), 1), dtype=np.float32)
        pts_h = np.concatenate([xyz, ones], axis=1)
        for v in views[: min(24, len(views))]:
            cam_pts = (v["viewmat"] @ pts_h.T)[:3]
            z = cam_pts[2]
            valid = z > 0.05
            proj = v["K"] @ cam_pts
            u = np.round(proj[0] / np.where(valid, z, 1.0)).astype(np.int32)
            vv = np.round(proj[1] / np.where(valid, z, 1.0)).astype(np.int32)
            in_bounds = valid & (u >= 0) & (u < v["width"]) & (vv >= 0) & (vv < v["height"])
            idx_in = np.where(in_bounds)[0]
            if len(idx_in) > 0:
                m_vals = v["mask"][vv[idx_in], u[idx_in]]
                fg_hits[idx_in[m_vals > 0.35]] += 1
        fg_mask = fg_hits >= 2
        if int(fg_mask.sum()) >= 500:
            xyz = xyz[fg_mask]
            rgb = rgb[fg_mask]
            print(f"Focused initial point cloud on subject: {len(xyz)} points.", flush=True)

    centers = np.stack(cam_centers, axis=0)
    center_mean = centers.mean(axis=0)
    dists = np.linalg.norm(centers - center_mean, axis=1)
    scene_scale = max(0.5, float(np.max(dists) * 1.1))
    return views, xyz, rgb, scene_scale


def _ssim(img1: Any, img2: Any) -> Any:
    import torch
    import torch.nn.functional as F

    channels = img1.shape[1]
    window_size = 11
    coords = torch.arange(window_size, device=img1.device, dtype=img1.dtype) - window_size // 2
    g = torch.exp(-(coords ** 2) / (2.0 * 1.5 ** 2))
    g = g / g.sum()
    window = (g[:, None] * g[None, :]).unsqueeze(0).unsqueeze(0).expand(channels, 1, window_size, window_size).contiguous()
    pad = window_size // 2

    mu1 = F.conv2d(img1, window, padding=pad, groups=channels)
    mu2 = F.conv2d(img2, window, padding=pad, groups=channels)
    mu1_sq, mu2_sq, mu1_mu2 = mu1 * mu1, mu2 * mu2, mu1 * mu2
    sigma1_sq = F.conv2d(img1 * img1, window, padding=pad, groups=channels) - mu1_sq
    sigma2_sq = F.conv2d(img2 * img2, window, padding=pad, groups=channels) - mu2_sq
    sigma12 = F.conv2d(img1 * img2, window, padding=pad, groups=channels) - mu1_mu2

    c1, c2 = 0.01 ** 2, 0.03 ** 2
    ssim_map = ((2.0 * mu1_mu2 + c1) * (2.0 * sigma12 + c2)) / (
        (mu1_sq + mu2_sq + c1) * (sigma1_sq + sigma2_sq + c2)
    )
    return ssim_map.mean()


def save_gaussian_ply(
    ply_path: Path,
    means: Any,
    scales: Any,
    quats: Any,
    opacities: Any,
    sh0: Any,
    shN: Any,
) -> None:
    """Export standard binary little-endian 3DGS .ply compatible with spz & Spark."""
    import numpy as np

    xyz = means.detach().cpu().numpy().astype(np.float32)
    normals = np.zeros_like(xyz, dtype=np.float32)
    f_dc = sh0.detach().cpu().numpy().reshape(len(xyz), 3).astype(np.float32)
    f_rest = shN.detach().cpu().numpy().transpose(0, 2, 1).reshape(len(xyz), -1).astype(np.float32)
    op = opacities.detach().cpu().numpy().reshape(len(xyz), 1).astype(np.float32)
    sc = scales.detach().cpu().numpy().astype(np.float32)
    q = quats.detach().cpu().numpy().astype(np.float32)
    norms = np.linalg.norm(q, axis=1, keepdims=True)
    q = q / np.maximum(norms, 1e-8)

    n_rest = f_rest.shape[1]
    props = [
        "x", "y", "z", "nx", "ny", "nz",
        "f_dc_0", "f_dc_1", "f_dc_2",
        *[f"f_rest_{i}" for i in range(n_rest)],
        "opacity",
        "scale_0", "scale_1", "scale_2",
        "rot_0", "rot_1", "rot_2", "rot_3",
    ]
    header = [
        "ply",
        "format binary_little_endian 1.0",
        f"element vertex {len(xyz)}",
        *[f"property float {p}" for p in props],
        "end_header",
    ]
    merged = np.concatenate([xyz, normals, f_dc, f_rest, op, sc, q], axis=1).astype("<f4")
    with open(ply_path, "wb") as f:
        f.write(("\n".join(header) + "\n").encode("ascii"))
        f.write(merged.tobytes())


def _compute_knn_log_scales(xyz_t: Any, k: int = 3) -> Any:
    import torch

    n = xyz_t.shape[0]
    dists_min = []
    chunk = 2048
    for start in range(0, n, chunk):
        end = min(n, start + chunk)
        d = torch.cdist(xyz_t[start:end], xyz_t)
        vals, _ = torch.topk(d, k=min(k + 1, n), largest=False, dim=1)
        avg_sq = (vals[:, 1:] ** 2).mean(dim=1).clamp_min(1e-7)
        dists_min.append(torch.sqrt(avg_sq))
    base = torch.cat(dists_min, dim=0)
    return torch.log(base)[:, None].repeat(1, 3)


def train_gaussian_splat(
    colmap_txt_dir: Path,
    masked_images_dir: Path,
    masks_dir: Path,
    out_dir: Path,
    steps: int = 7000,
    on_progress: Callable[[int, int, int], None] | None = None,
) -> Path:
    """Train 3D Gaussian Splat on CUDA using gsplat directly (no example scripts)."""
    import numpy as np
    import torch
    import torch.nn as nn
    import torch.nn.functional as F
    from gsplat import DefaultStrategy, rasterization

    out_dir.mkdir(parents=True, exist_ok=True)
    ply_path = out_dir / "avatar.ply"

    if not torch.cuda.is_available():
        raise RuntimeError("CUDA GPU is required for 3D Gaussian Splat training.")
    device = torch.device("cuda:0")

    views, xyz_np, rgb_np, scene_scale = load_colmap_txt(colmap_txt_dir, masked_images_dir, masks_dir)
    n_pts = len(xyz_np)
    print(f"Training CUDA 3DGS on {len(views)} views, {n_pts} initial points (scale={scene_scale:.2f})...", flush=True)

    xyz_t = torch.tensor(xyz_np, device=device, dtype=torch.float32)
    rgb_t = torch.tensor(rgb_np, device=device, dtype=torch.float32).clamp(0.0, 1.0)
    sh_c0 = 0.28209479177387814
    sh0_init = ((rgb_t - 0.5) / sh_c0).unsqueeze(1)  # (N, 1, 3)
    shN_init = torch.zeros((n_pts, 8, 3), device=device, dtype=torch.float32)  # SH degree 2
    scales_init = _compute_knn_log_scales(xyz_t)
    quats_init = torch.zeros((n_pts, 4), device=device, dtype=torch.float32)
    quats_init[:, 0] = 1.0
    opacities_init = torch.logit(torch.full((n_pts,), 0.1, device=device, dtype=torch.float32))

    params = nn.ParameterDict(
        {
            "means": nn.Parameter(xyz_t),
            "scales": nn.Parameter(scales_init),
            "quats": nn.Parameter(quats_init),
            "opacities": nn.Parameter(opacities_init),
            "sh0": nn.Parameter(sh0_init),
            "shN": nn.Parameter(shN_init),
        }
    )

    optimizers = {
        "means": torch.optim.Adam([params["means"]], lr=1.6e-4 * scene_scale, eps=1e-15),
        "scales": torch.optim.Adam([params["scales"]], lr=5e-3, eps=1e-15),
        "quats": torch.optim.Adam([params["quats"]], lr=1e-3, eps=1e-15),
        "opacities": torch.optim.Adam([params["opacities"]], lr=5e-2, eps=1e-15),
        "sh0": torch.optim.Adam([params["sh0"]], lr=2.5e-3, eps=1e-15),
        "shN": torch.optim.Adam([params["shN"]], lr=2.5e-3 / 20.0, eps=1e-15),
    }

    strategy = DefaultStrategy(
        verbose=False,
        refine_start_iter=500,
        refine_stop_iter=min(4500, int(steps * 0.7)),
        refine_every=100,
        reset_every=2000,
    )
    strategy.check_sanity(params, optimizers)
    strategy_state = strategy.initialize_state(scene_scale=scene_scale)

    pre_step = getattr(strategy, "step_pre_backward", None) or getattr(strategy, "step_pre_backprop")
    post_step = getattr(strategy, "step_post_backward", None) or getattr(strategy, "step_post_backprop")

    # Pre-stage views on GPU (84 x 480x864 float32 is ~400 MB, well inside T4 15 GB VRAM).
    gpu_views = [
        {
            "width": v["width"],
            "height": v["height"],
            "K": torch.tensor(v["K"], device=device, dtype=torch.float32).unsqueeze(0),
            "viewmat": torch.tensor(v["viewmat"], device=device, dtype=torch.float32).unsqueeze(0),
            "image": torch.tensor(v["image"], device=device, dtype=torch.float32),
        }
        for v in views
    ]
    bg_color = torch.tensor(BG_RGB_FLOAT, device=device, dtype=torch.float32).unsqueeze(0)

    rng = np.random.default_rng(42)
    order: list[int] = []

    for step in range(steps):
        if not order:
            order = rng.permutation(len(gpu_views)).tolist()
        view = gpu_views[order.pop()]

        for opt in optimizers.values():
            opt.zero_grad(set_to_none=True)

        sh_degree = min(2, step // 1000)
        colors = torch.cat([params["sh0"], params["shN"]], dim=1)

        renders, _, info = rasterization(
            means=params["means"],
            quats=params["quats"],
            scales=torch.exp(params["scales"]),
            opacities=torch.sigmoid(params["opacities"]),
            colors=colors,
            viewmats=view["viewmat"],
            Ks=view["K"],
            width=view["width"],
            height=view["height"],
            sh_degree=sh_degree,
            backgrounds=bg_color,
            packed=False,
        )

        pred = renders[0].clamp(0.0, 1.0)
        gt = view["image"]
        l1 = F.l1_loss(pred, gt)
        ssim_val = _ssim(pred.permute(2, 0, 1).unsqueeze(0), gt.permute(2, 0, 1).unsqueeze(0))
        loss = 0.8 * l1 + 0.2 * (1.0 - ssim_val)

        pre_step(params=params, optimizers=optimizers, state=strategy_state, step=step, info=info)
        loss.backward()

        for opt in optimizers.values():
            opt.step()

        post_step(params=params, optimizers=optimizers, state=strategy_state, step=step, info=info, packed=False)

        if (step + 1) % 500 == 0 or step == 0:
            n_cur = int(params["means"].shape[0])
            print(f"Step {step + 1}/{steps} | loss={loss.item():.4f} | splats={n_cur}", flush=True)
            if on_progress is not None:
                on_progress(step + 1, steps, n_cur)

    save_gaussian_ply(
        ply_path,
        params["means"],
        params["scales"],
        params["quats"],
        params["opacities"],
        params["sh0"],
        params["shN"],
    )
    return ply_path


def _read_gaussian_ply(ply_path: Path) -> tuple[Any, Any, Any, Any, Any, Any, int]:
    """Read a binary little-endian 3DGS .ply file into NumPy arrays."""
    import numpy as np

    props: list[str] = []
    n_verts = 0
    is_binary_le = False

    with open(ply_path, "rb") as f:
        while True:
            raw_line = f.readline()
            if not raw_line:
                raise RuntimeError("Unexpected EOF reading PLY header.")
            line = raw_line.decode("ascii", errors="strict").strip()
            if line == "end_header":
                break
            if line.startswith("format "):
                is_binary_le = line == "format binary_little_endian 1.0"
            elif line.startswith("element vertex "):
                n_verts = int(line.split()[-1])
            elif line.startswith("property "):
                parts = line.split()
                if len(parts) >= 3 and parts[1] in {"float", "float32"}:
                    props.append(parts[2])
                else:
                    raise RuntimeError(f"Unsupported PLY property: {line}")

        if not is_binary_le or n_verts <= 0 or not props:
            raise RuntimeError("Invalid or non-binary-little-endian Gaussian PLY file.")

        data = np.fromfile(f, dtype="<f4", count=n_verts * len(props))
        if data.size != n_verts * len(props):
            raise RuntimeError("Truncated PLY vertex data.")
        data = data.reshape(n_verts, len(props))

    idx = {name: i for i, name in enumerate(props)}
    xyz = np.stack([data[:, idx["x"]], data[:, idx["y"]], data[:, idx["z"]]], axis=1).astype(np.float32)
    f_dc = np.stack(
        [data[:, idx["f_dc_0"]], data[:, idx["f_dc_1"]], data[:, idx["f_dc_2"]]],
        axis=1,
    ).astype(np.float32)
    opacities = data[:, idx["opacity"]].astype(np.float32)
    scales = np.stack(
        [data[:, idx["scale_0"]], data[:, idx["scale_1"]], data[:, idx["scale_2"]]],
        axis=1,
    ).astype(np.float32)
    quats = np.stack(
        [data[:, idx["rot_0"]], data[:, idx["rot_1"]], data[:, idx["rot_2"]], data[:, idx["rot_3"]]],
        axis=1,
    ).astype(np.float32)

    rest_cols: list[int] = []
    i = 0
    while f"f_rest_{i}" in idx:
        rest_cols.append(idx[f"f_rest_{i}"])
        i += 1

    sh_dim_to_degree = {0: 0, 3: 1, 8: 2, 15: 3}
    if len(rest_cols) % 3 != 0 or (len(rest_cols) // 3) not in sh_dim_to_degree:
        raise RuntimeError(f"Unsupported f_rest coefficient count: {len(rest_cols)}")

    sh_dim = len(rest_cols) // 3
    sh_degree = sh_dim_to_degree[sh_dim]
    if sh_dim > 0:
        f_rest_raw = data[:, rest_cols].astype(np.float32)
        f_rest = f_rest_raw.reshape(n_verts, 3, sh_dim).transpose(0, 2, 1)
    else:
        f_rest = np.zeros((n_verts, 0, 3), dtype=np.float32)

    return xyz, opacities, f_dc, f_rest, scales, quats, sh_degree


def _encode_spz_v2(
    xyz: Any,
    opacities: Any,
    f_dc: Any,
    f_rest_interleaved: Any,
    scales: Any,
    quats: Any,
    sh_degree: int,
) -> bytes:
    """Encode Gaussian cloud into Niantic SPZ v2 format (gzip-compressed, ~10x smaller)."""
    import numpy as np

    n = int(len(xyz))
    fractional_bits = 12
    scale_factor = float(1 << fractional_bits)

    header = struct.pack("<IIIBBBB", 0x5053474E, 2, n, sh_degree, fractional_bits, 0, 0)

    fixed = np.clip(np.round(xyz * scale_factor), -(1 << 23), (1 << 23) - 1).astype(np.int32)
    u24 = fixed & 0xFFFFFF
    pos_bytes = np.stack(
        [u24 & 0xFF, (u24 >> 8) & 0xFF, (u24 >> 16) & 0xFF],
        axis=-1,
    ).astype(np.uint8)

    sig = 1.0 / (1.0 + np.exp(-np.clip(opacities, -30.0, 30.0)))
    alphas = np.clip(np.round(sig * 255.0), 0, 255).astype(np.uint8)

    colors = np.clip(np.round((f_dc * 0.15 + 0.5) * 255.0), 0, 255).astype(np.uint8)
    q_scales = np.clip(np.round((scales + 10.0) * 16.0), 0, 255).astype(np.uint8)

    norms = np.linalg.norm(quats, axis=1, keepdims=True)
    q_norm = quats / np.maximum(norms, 1e-8)
    flip_sign = np.where(q_norm[:, :1] < 0.0, -1.0, 1.0).astype(np.float32)
    q_norm = q_norm * flip_sign
    q_rots = np.clip(np.round(q_norm[:, 1:4] * 127.5 + 127.5), 0, 255).astype(np.uint8)

    chunks = [
        header,
        pos_bytes.tobytes(),
        alphas.tobytes(),
        colors.tobytes(),
        q_scales.tobytes(),
        q_rots.tobytes(),
    ]

    if sh_degree > 0 and f_rest_interleaved.shape[1] > 0:
        sh_flat = f_rest_interleaved.reshape(n, -1)
        q_sh = np.clip(np.round(sh_flat * 128.0 + 128.0), 0, 255).astype(np.int32)
        if q_sh.shape[1] >= 9:
            q_sh[:, :9] = np.clip(((q_sh[:, :9] + 4) // 8) * 8, 0, 255)
        if q_sh.shape[1] > 9:
            q_sh[:, 9:] = np.clip(((q_sh[:, 9:] + 8) // 16) * 16, 0, 255)
        chunks.append(q_sh.astype(np.uint8).tobytes())

    raw = b"".join(chunks)
    return gzip.compress(raw, compresslevel=6)


def compress_ply_to_spz(ply_path: Path) -> Path:
    """Compress raw .ply (~25-100 MB) into ~2-8 MB .spz using pure-Python SPZ v2 encoder."""
    spz_path = ply_path.with_suffix(".spz")
    ply_mb = ply_path.stat().st_size / (1024 * 1024)
    try:
        xyz, opacities, f_dc, f_rest, scales, quats, sh_degree = _read_gaussian_ply(ply_path)
        spz_bytes = _encode_spz_v2(xyz, opacities, f_dc, f_rest, scales, quats, sh_degree)
        spz_path.write_bytes(spz_bytes)
        if spz_path.exists() and spz_path.stat().st_size > 0:
            spz_mb = spz_path.stat().st_size / (1024 * 1024)
            print(
                f"Compressed {ply_path.name} ({ply_mb:.1f} MB) -> {spz_path.name} ({spz_mb:.1f} MB) [{len(xyz):,} splats]",
                flush=True,
            )
            return spz_path
    except Exception as exc:
        print(f"SPZ compression skipped ({exc}); uploading .ply ({ply_mb:.1f} MB) instead.", flush=True)
    return ply_path


def select_canonical_views(frames: list[Path], out_dir: Path) -> dict[str, Path]:
    """Pick 8 evenly spaced 360° viewpoints from the masked subject frames as canonical renders."""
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
        dest = out_dir / f"canonical_{label}.jpg"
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
        raw_dir = work / "raw_frames"
        masked_dir = work / "masked_frames"
        masks_dir = work / "masks"

        client.update_job(job_id, status="running", progress_pct=10, stage_label="Downloading 360° video")
        client.download_asset(raw_video_path, video_file)

        client.update_job(job_id, progress_pct=20, stage_label="Extracting sharpest 360° frames")
        raw_frames = extract_sharp_frames(video_file, raw_dir)

        client.update_job(job_id, progress_pct=30, stage_label="Estimating 360° camera poses (COLMAP)")
        colmap_txt_dir = run_colmap_sfm(raw_dir, work / "colmap")

        client.update_job(job_id, progress_pct=45, stage_label="Isolating body from background")

        def on_mask_progress(done: int, total: int) -> None:
            pct = 45 + round((done / max(1, total)) * 15)
            client.update_job(
                job_id,
                progress_pct=min(60, pct),
                stage_label=f"Isolating body ({done}/{total})",
            )

        masked_frames = isolate_subject_frames(raw_frames, masked_dir, masks_dir, on_progress=on_mask_progress)

        client.update_job(job_id, progress_pct=62, stage_label="Training 3D Gaussian Splat on CUDA")

        def on_train_progress(step: int, total_steps: int, splats: int) -> None:
            pct = 62 + round((step / max(1, total_steps)) * 27)
            client.update_job(
                job_id,
                progress_pct=min(89, pct),
                stage_label=f"Training 3D Twin ({step}/{total_steps} · {splats:,} splats)",
            )

        ply_path = train_gaussian_splat(
            colmap_txt_dir,
            masked_dir,
            masks_dir,
            work / "splat_out",
            steps=7000,
            on_progress=on_train_progress,
        )

        client.update_job(job_id, progress_pct=91, stage_label="Compressing .spz & preparing canonical views")
        final_splat = compress_ply_to_spz(ply_path)
        if Path("/content").is_dir():
            try:
                backup_path = Path("/content") / f"last_avatar{final_splat.suffix}"
                shutil.copy2(final_splat, backup_path)
                print(f"Saved Colab backup copy -> {backup_path}", flush=True)
            except Exception as backup_exc:
                print(f"Colab backup copy skipped ({backup_exc})", flush=True)
        canonical_files = select_canonical_views(masked_frames, work / "canonical")

        cameras_meta = work / "cameras.json"
        cameras_meta.write_text(
            json.dumps(
                {
                    "frame_count": len(masked_frames),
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
    parser.add_argument(
        "--convert-ply",
        default="",
        help="Compress a local Gaussian Splat .ply file into .spz and exit",
    )
    args = parser.parse_args()

    if args.convert_ply:
        src = Path(args.convert_ply)
        if not src.exists():
            print(f"File not found: {src}", file=sys.stderr)
            return 1
        out = compress_ply_to_spz(src)
        return 0 if out.suffix == ".spz" else 1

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
                with Heartbeat(client, job_id):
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

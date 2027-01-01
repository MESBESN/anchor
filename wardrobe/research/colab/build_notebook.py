"""Rebuild twin_and_jeans.ipynb from its cells below and twin_and_jeans.py.

    python3 wardrobe/research/colab/build_notebook.py

The Blender script lives in twin_and_jeans.py (so it can be tested with the PyPI
`bpy` module) and is embedded into the notebook with %%writefile, so the notebook
runs on Colab without cloning this repository.
"""

import json
from pathlib import Path

HERE = Path(__file__).parent
SCRIPT = (HERE / "twin_and_jeans.py").read_text()

cells = []


def md(text):
    cells.append({"cell_type": "markdown", "metadata": {}, "source": text.strip("\n")})


def code(text, form=False):
    meta = {"cellView": "form"} if form else {}
    cells.append({"cell_type": "code", "metadata": meta, "execution_count": None, "outputs": [], "source": text.strip("\n")})


md("""
# Anchor Wardrobe: twin + jeans proof of concept

This notebook proves the Wardrobe pipeline on **one body and one pair of jeans**, on a Google Colab GPU:

1. installs Blender 4.2 LTS (headless) and gltf-transform,
2. builds a body from **your tape measurements** and checks its girths against them,
3. builds a **parametric jeans template** for the fit you choose, drapes it with Blender's cloth solver,
4. rigs both, keys a **2-second try-on step**, renders a **turntable** and the animation,
5. exports a **GLB** and compresses it with **Draco** and **meshopt** (about 1.3 MB down to about 0.25 MB),
6. shows it in a 3D viewer right here, and lets you download everything,
7. *(optional)* checks your Anchor worker token against the existing worker API.

**Runtime:** `Runtime → Change runtime type → T4 GPU`. It runs on CPU too, but rendering is slower.
Expect about 3 min of installs, under 1 min to build and drape, and 2–5 min of rendering on a T4.

**Cells marked 🟡 need your input.** Everything else runs as-is: `Runtime → Run all` after filling them in.

Nothing leaves this Colab machine except the optional barcode lookup (only the barcode number) and the
optional Anchor check (your own server). Your measurements and photos are not stored anywhere else.
""")

code("""
# 1. Which GPU did Colab give us? (No GPU is fine; rendering is just slower.)
!nvidia-smi --query-gpu=name,memory.total --format=csv || echo "No NVIDIA GPU: Cycles will render on CPU."
""")

code("""
# 2. Install Blender 4.2 LTS (headless) + gltf-transform (Draco / meshopt compression). About 3 minutes.
import os, subprocess
BLENDER_VERSION = "4.2.3"
BLENDER_DIR = f"/content/blender-{BLENDER_VERSION}-linux-x64"
if not os.path.exists(f"{BLENDER_DIR}/blender"):
    url = f"https://download.blender.org/release/Blender4.2/blender-{BLENDER_VERSION}-linux-x64.tar.xz"
    !wget -q --show-progress {url} -O /content/blender.tar.xz
    !tar -xf /content/blender.tar.xz -C /content && rm /content/blender.tar.xz
# Libraries Blender's binary links against even when it runs without a screen.
!apt-get -qq update && apt-get -qq install -y libxi6 libxxf86vm1 libxfixes3 libxrender1 libgl1 libxkbcommon0 libsm6 ffmpeg > /dev/null
BLENDER = f"{BLENDER_DIR}/blender"
!{BLENDER} --version | head -1

# gltf-transform (MIT licence) needs Node 18+.
!node --version 2>/dev/null || (curl -fsSL https://deb.nodesource.com/setup_20.x | bash - > /dev/null && apt-get install -y -qq nodejs > /dev/null)
!npm install -g --silent @gltf-transform/cli@4 && gltf-transform --version
""")

md("""
## 🟡 Your measurements

Measure with a soft tape, over light clothing, standing relaxed:

- **Height** without shoes. **Chest** around the fullest part, under the arms. **Waist** at the narrowest
  point (usually just above the navel). **Hips** around the fullest part of the seat.
- **Shoulder** width across the back, from shoulder point to shoulder point. **Inseam** from crotch to floor.

The example values are a placeholder body, not anyone's real measurements.
""")

code("""
# 🟡 3. YOUR INPUT: body measurements (cm) and skin tone
height_cm   = 178   # @param {type:"number"}
chest_cm    = 98    # @param {type:"number"}
waist_cm    = 84    # @param {type:"number"}
hips_cm     = 98    # @param {type:"number"}
shoulder_cm = 46    # @param {type:"number"}
inseam_cm   = 81    # @param {type:"number"}
skin_hex    = "#cc9e80"  # @param {type:"string"}

def hex_to_srgb(h):
    h = h.strip().lstrip("#")
    return [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]

for name, v, lo, hi in [("height", height_cm, 100, 240), ("chest", chest_cm, 40, 200), ("waist", waist_cm, 35, 200),
                        ("hips", hips_cm, 40, 200), ("shoulder", shoulder_cm, 25, 90), ("inseam", inseam_cm, 40, 120)]:
    assert lo <= v <= hi, f"{name} {v} cm is outside {lo}-{hi} cm (same limits as Anchor's profile form)"
assert inseam_cm < 0.56 * height_cm, "inseam looks too long for this height: check the numbers"
print("Measurements OK")
""", form=True)

code("""
# 🟡 4. YOUR INPUT: the jeans
jeans_fit        = "regular"  # @param ["slim", "regular", "oversized"]
jeans_hex        = "#384f75"  # @param {type:"string"}
# From the size label, if you know it (e.g. W32 = 81 cm). 0 = work it out from your waist.
label_waist_cm   = 0          # @param {type:"number"}
# Hem width all the way round. 0 = default for the fit (slim 34, regular 40, oversized 48).
leg_opening_cm   = 0          # @param {type:"number"}
# Optional: the barcode (EAN/UPC) on the tag. Leave empty to skip the lookup.
barcode          = ""         # @param {type:"string"}
use_photo_colour = True       # @param {type:"boolean"}
""", form=True)

code("""
# 🟡 5. OPTIONAL: barcode lookup + 1-2 photos of the jeans (flat, in daylight, front first)
import json, urllib.request, urllib.error
product = {}
if barcode.strip():
    # UPCitemdb's free trial endpoint: no key, about 100 lookups a day, and clothing coverage is patchy.
    # Only the barcode number is sent. A miss is normal: the photo and the fields above are the fallback.
    try:
        req = urllib.request.Request(f"https://api.upcitemdb.com/prod/trial/lookup?upc={barcode.strip()}",
                                     headers={"User-Agent": "anchor-wardrobe-poc"})
        items = json.load(urllib.request.urlopen(req, timeout=15)).get("items", [])
        if items:
            it = items[0]
            product = {k: it.get(k) for k in ("title", "brand", "color", "size", "category")}
            print("Found:", product)
        else:
            print("No match for this barcode. That's common for clothes; carry on with the photo.")
    except urllib.error.HTTPError as e:
        print("Lookup failed:", e.code, "(rate limit or unknown code). Carrying on without it.")

photo_paths = []
try:
    from google.colab import files
    print("Choose 1-2 photos of the jeans, or press Cancel to skip.")
    uploaded = files.upload()
    for name, data in uploaded.items():
        path = f"/content/{name}"
        with open(path, "wb") as f:
            f.write(data)
        photo_paths.append(path)
except Exception as e:  # not on Colab, or cancelled
    print("No photos:", e)

jeans_srgb = hex_to_srgb(jeans_hex)
if photo_paths and use_photo_colour:
    # Dominant colour from the centre of the first photo: median of the middle 40% of the frame,
    # ignoring near-white and near-black pixels (background, shadows).
    import numpy as np
    from PIL import Image, ImageOps
    img = ImageOps.exif_transpose(Image.open(photo_paths[0])).convert("RGB")
    img.thumbnail((600, 600))
    a = np.asarray(img).astype(np.float32) / 255
    h, w, _ = a.shape
    centre = a[int(h * .3):int(h * .7), int(w * .3):int(w * .7)].reshape(-1, 3)
    lum = centre.mean(1)
    keep = centre[(lum > 0.06) & (lum < 0.92)]
    if len(keep):
        jeans_srgb = [float(x) for x in np.median(keep, 0)]
    print("Jeans colour from photo:", "#%02x%02x%02x" % tuple(int(c * 255) for c in jeans_srgb))
""")

md("**6. The Blender script.** The next cell writes it to disk. It was tested with Blender 4.2; read it to see exactly what runs.")
code("%%writefile /content/twin_and_jeans.py\n" + SCRIPT)

code("""
# 7. Build, drape, rig, animate, render, export. Prints progress; about 1 min + render time.
import json
OUT = "/content/out"
config = {
    "height_cm": height_cm, "chest_cm": chest_cm, "waist_cm": waist_cm, "hips_cm": hips_cm,
    "shoulder_cm": shoulder_cm, "inseam_cm": inseam_cm, "skin_srgb": hex_to_srgb(skin_hex),
    "jeans": {
        "fit": jeans_fit, "color_srgb": jeans_srgb,
        "waist_size_cm": label_waist_cm or None, "leg_opening_cm": leg_opening_cm or None,
    },
    "out_dir": OUT,
    # Lower samples or frames if you are short on GPU time.
    "render": {"enabled": True, "width": 540, "height": 720, "samples": 32,
               "turntable_frames": 36, "animation_frames": 48, "fps": 24},
}
with open("/content/config.json", "w") as f:
    json.dump(config, f, indent=2)
!{BLENDER} -b --factory-startup -P /content/twin_and_jeans.py -- /content/config.json 2>&1 | grep -E "^\\[|Error|Traceback|error"
""")

code("""
# 8. Compress the GLB for phones: Draco (smallest) and meshopt (fastest to decode), textures as WebP.
import os
os.chdir(OUT)
!gltf-transform optimize twin_jeans.glb twin_jeans.draco.glb --compress draco --texture-compress webp --texture-size 1024
!gltf-transform optimize twin_jeans.glb twin_jeans.meshopt.glb --compress meshopt --texture-compress webp --texture-size 1024
!gltf-transform optimize jeans_only.glb jeans_only.draco.glb --compress draco --texture-compress webp --texture-size 1024
for f in sorted(os.listdir(OUT)):
    if f.endswith(".glb"):
        print(f"{f:28s} {os.path.getsize(f) / 1024:8.0f} KB")
""")

code("""
# 9. Turntable + animation as MP4, and the measured result
import json
from base64 import b64encode
from IPython.display import HTML, display
!ffmpeg -y -loglevel error -framerate 12 -i turntable/%04d.png -pix_fmt yuv420p -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" turntable.mp4
!ffmpeg -y -loglevel error -framerate 24 -i animation/%04d.png -pix_fmt yuv420p -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" tryon.mp4

def video(path):
    data = b64encode(open(path, "rb").read()).decode()
    return f'<video width="270" autoplay loop muted playsinline src="data:video/mp4;base64,{data}"></video>'

display(HTML(video("turntable.mp4") + video("tryon.mp4")))
m = json.load(open("metrics.json"))
print("targets  (cm):", m["targets_cm"])
print("achieved (cm):", m["achieved_girths_cm"], "height", m["achieved_height_cm"])
""")

code("""
# 10. Look at it in 3D, the way the website will (<model-viewer>, built on three.js). Drag to orbit.
from base64 import b64encode
from IPython.display import HTML
glb = b64encode(open(f"{OUT}/twin_jeans.draco.glb", "rb").read()).decode()
HTML(f'''
<script type="module" src="https://ajax.googleapis.com/ajax/libs/model-viewer/4.0.0/model-viewer.min.js"></script>
<model-viewer src="data:model/gltf-binary;base64,{glb}" camera-controls autoplay animation-name="TryOn"
  shadow-intensity="1" exposure="1.1" style="width:360px;height:480px;background:#1d2026"></model-viewer>
''')
""")

code("""
# 11. Download everything as one zip (or copy it to Google Drive: uncomment the last lines)
!cd /content && zip -qr anchor_wardrobe_poc.zip out -x "out/turntable/*" "out/animation/*"
from google.colab import files
files.download("/content/anchor_wardrobe_poc.zip")
# from google.colab import drive
# drive.mount("/content/drive")
# !cp /content/anchor_wardrobe_poc.zip /content/drive/MyDrive/
""")

md("""
## 🟡 Optional: check the connection to Anchor

This only **checks your worker token** against the Wardrobe worker API that already exists in Anchor
(`/api/wardrobe/worker/*`). It does **not** claim or change any job: the queue has no job type for
twin meshes or garments yet (see `wardrobe/research/REPORT.md`, Phase 1), and claiming a `build_avatar`
job here would mark your 3D Twin as failed.

1. In Anchor, open **Wardrobe → Free Cloud GPU Worker → Generate Token** and copy the `aw_...` token.
2. In Colab, open the 🔑 **Secrets** panel (left sidebar), add `ANCHOR_WORKER_TOKEN` with the token,
   and turn on notebook access. (Or paste it when asked; it is not saved in the notebook.)
3. Set `ANCHOR_URL` below and run the cell.

`UPLOAD_TEST_FILES` also uploads `metrics.json` and the first turntable frame to your **private**
Wardrobe storage, attached to one of your existing job ids, to prove that the upload path works.
Those two small files are not linked to anything in the app, so leave it off unless you want that test.
""")

code("""
# 🟡 12. OPTIONAL YOUR INPUT: Anchor URL + worker token
ANCHOR_URL        = "https://your-anchor-site.example"  # @param {type:"string"}
UPLOAD_TEST_FILES = False  # @param {type:"boolean"}
TEST_JOB_ID       = 0      # @param {type:"integer"}

import requests
from getpass import getpass
try:
    from google.colab import userdata
    token = userdata.get("ANCHOR_WORKER_TOKEN")
except Exception:
    token = getpass("Paste your aw_... worker token: ").strip()

s = requests.Session()
s.headers["Authorization"] = f"Bearer {token}"
base = ANCHOR_URL.rstrip("/")

# A valid token asking for a path it does not own gets 403; a bad token gets 401.
r = s.head(f"{base}/api/wardrobe/worker/download", params={"path": "wardrobe/0/probe.json"}, timeout=30)
print({401: "Token rejected (expired or revoked?)", 403: "Token accepted by Anchor",
       503: "Token accepted, but Wardrobe storage is not configured on the server"}.get(r.status_code, f"Unexpected {r.status_code}"))

if UPLOAD_TEST_FILES and TEST_JOB_ID > 0 and r.status_code == 403:
    for path, name in [(f"{OUT}/metrics.json", "poc-metrics.json"), (f"{OUT}/turntable/0000.png", "poc-front.png"),
                       (f"{OUT}/twin_jeans.draco.glb", "poc-twin.glb")]:
        with open(path, "rb") as f:
            res = s.post(f"{base}/api/wardrobe/worker/upload", data={"jobId": str(TEST_JOB_ID), "name": name},
                         files={"file": (name, f)}, timeout=120)
        print(name, "->", res.status_code, res.text[:160])
    # Expected today: the .json and .png upload; the .glb is refused ("Unsupported worker artifact extension")
    # until the server adds "glb" to ALLOWED_WORKER_EXTS (REPORT.md, Phase 1).
""", form=True)

md("""
## What this proves, and what it does not

- ✅ A body with **your girths** (checked by slicing the mesh: chest, waist and hips land within a few mm),
  a jeans template that fits it, a cloth drape, skinning, a short animation, renders, and a **compressed
  GLB (~0.25 MB)** that three.js / model-viewer / Filament can play, all on a Colab GPU.
- ❌ It does **not** look like you yet: the body is a smooth mannequin with average proportions between the
  measured rings, no face and no texture. Likeness comes from fitting a body model to photos/video
  (REPORT.md, Phase 2).
- ❌ The jeans are a template scaled to your measurements and tinted from your photo, not a scan of
  your jeans. No pockets, seams or stitching yet.
- ❌ Cloth is simulated once (the drape); the animation then moves the draped jeans with the skeleton,
  so there is no cloth motion during the step.

Send the downloaded zip (or just `metrics.json` and `turntable.mp4`) back to the Anchor session, and it
will be used to decide on Phase 1.
""")

nb = {
    "cells": cells,
    "metadata": {
        "accelerator": "GPU",
        "colab": {"gpuType": "T4", "provenance": [], "toc_visible": True},
        "kernelspec": {"display_name": "Python 3", "name": "python3"},
        "language_info": {"name": "python"},
    },
    "nbformat": 4,
    "nbformat_minor": 0,
}

# Jupyter stores sources as lists of lines.
for c in nb["cells"]:
    lines = c["source"].split("\n")
    c["source"] = [line + "\n" for line in lines[:-1]] + [lines[-1]]

(HERE / "twin_and_jeans.ipynb").write_text(json.dumps(nb, indent=1, ensure_ascii=False) + "\n")
print("wrote", HERE / "twin_and_jeans.ipynb")

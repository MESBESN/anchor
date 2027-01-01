"""Anchor Wardrobe proof of concept: a measured body + parametric jeans in Blender.

Run headless:
    blender -b --factory-startup -P twin_and_jeans.py -- config.json
or, with the PyPI `bpy` module (Python 3.11):
    python twin_and_jeans.py -- config.json

What it does, in order:
  1. Builds a body from tape measurements (lofted elliptical cross-sections,
     fused with a voxel remesh), then corrects it once so the measured
     circumferences match the targets.
  2. Builds a jeans template from the same landmarks plus ease for the fit.
  3. Drapes the jeans on the still body with Blender's cloth solver
     (waistband pinned), then freezes the draped shape.
  4. Adds a skeleton, skins body and jeans to it, keys a 2-second idle step.
  5. Renders a turntable and the animation (Cycles, GPU when available).
  6. Exports plain GLB files plus metrics.json (the notebook compresses them after).

Everything here is original code built on Blender (GPL) and numpy. No
SMPL-X or other licensed body model is used, so the output is free to keep.
The notebook `twin_and_jeans.ipynb` writes this file and runs it.
"""

import json
import math
import os
import sys
import time

import bpy  # noqa: I001  (bpy first: the PyPI module registers bmesh/mathutils)
import bmesh
import numpy as np
from mathutils import Matrix, Vector, kdtree

# ---------------------------------------------------------------- config ----

DEFAULTS = {
    # Tape measurements in cm. The notebook fills these from your inputs.
    "height_cm": 178.0,
    "chest_cm": 98.0,
    "waist_cm": 84.0,
    "hips_cm": 98.0,
    "shoulder_cm": 46.0,  # shoulder point to shoulder point, across the back
    "inseam_cm": 81.0,  # crotch to floor
    "skin_srgb": [0.80, 0.62, 0.50],
    "jeans": {
        "fit": "regular",  # slim | regular | oversized
        "color_srgb": [0.22, 0.31, 0.46],
        "leg_opening_cm": None,  # None = chosen from the fit
        "waist_size_cm": None,  # label waist from the barcode/size tag, if known
    },
    "out_dir": "out",
    "render": {
        "enabled": True,
        "width": 540,
        "height": 720,
        "samples": 32,
        "turntable_frames": 36,
        "animation_frames": 48,
        "fps": 24,
    },
    "cloth_frames": 40,
}


def load_config():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    cfg = json.loads(json.dumps(DEFAULTS))
    if argv:
        with open(argv[0]) as f:
            user = json.load(f)
        for k, v in user.items():
            if isinstance(v, dict) and isinstance(cfg.get(k), dict):
                cfg[k].update({kk: vv for kk, vv in v.items() if vv is not None})
            elif v is not None:
                cfg[k] = v
    return cfg


CFG = load_config()
OUT = os.path.abspath(CFG["out_dir"])
os.makedirs(OUT, exist_ok=True)
T0 = time.time()


def log(msg):
    print(f"[{time.time() - T0:6.1f}s] {msg}", flush=True)


# --------------------------------------------------------------- helpers ----


def srgb_to_linear(c):
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]


def ellipse_axes(circumference, ratio):
    """Semi-axes (a, b) of an ellipse with this perimeter and b/a = ratio (Ramanujan)."""
    unit = math.pi * (3 * (1 + ratio) - math.sqrt((3 + ratio) * (1 + 3 * ratio)))
    a = circumference / unit
    return a, a * ratio


def apply_modifiers(obj):
    """Bake the evaluated mesh (all modifiers) into the object, without bpy.ops."""
    dg = bpy.context.evaluated_depsgraph_get()
    new_mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(dg))
    old = obj.data
    obj.modifiers.clear()
    obj.data = new_mesh
    bpy.data.meshes.remove(old)


def new_object(name, mesh):
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def add_ring_loft(bm, rings, cap=True):
    """rings: list of lists of Vectors (same count). Adds a closed tube to bm."""
    vrings = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = len(rings[0])
    for r0, r1 in zip(vrings, vrings[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
    if cap:
        bm.faces.new(list(reversed(vrings[0])))
        bm.faces.new(vrings[-1])


def ellipse_ring(center, a, b, u, v, n=32):
    c = Vector(center)
    return [c + u * (a * math.cos(2 * math.pi * i / n)) + v * (b * math.sin(2 * math.pi * i / n)) for i in range(n)]


def add_ellipsoid(bm, center, radii, segments=24, rings=12):
    res = bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=1.0)
    m = Matrix.Translation(Vector(center)) @ Matrix.Diagonal((*radii, 1.0))
    bmesh.ops.transform(bm, matrix=m, verts=res["verts"])


def hull_perimeter(points):
    """Perimeter of the 2D convex hull: what a tape measure reads around a body."""
    pts = sorted(set(points))
    if len(pts) < 3:
        return 0.0

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

    lower, upper = [], []
    for p in pts:
        while len(lower) >= 2 and cross(lower[-2], lower[-1], p) <= 0:
            lower.pop()
        lower.append(p)
    for p in reversed(pts):
        while len(upper) >= 2 and cross(upper[-2], upper[-1], p) <= 0:
            upper.pop()
        upper.append(p)
    hull = lower[:-1] + upper[:-1]
    return sum(math.dist(hull[i], hull[(i + 1) % len(hull)]) for i in range(len(hull)))


def slice_circumference(mesh, z, max_abs_x):
    """Convex-hull girth of the mesh cut at height z, ignoring anything beyond |x|."""
    pts = []
    co = [v.co for v in mesh.vertices]
    for e in mesh.edges:
        a, b = co[e.vertices[0]], co[e.vertices[1]]
        if (a.z - z) * (b.z - z) < 0:
            t = (z - a.z) / (b.z - a.z)
            p = a.lerp(b, t)
            if abs(p.x) <= max_abs_x:
                pts.append((round(p.x, 5), round(p.y, 5)))
    return hull_perimeter(pts)


# ------------------------------------------------------------- landmarks ----


def landmarks(cfg):
    """Heights and widths in metres, from the measurements plus average human proportions."""
    H = cfg["height_cm"] / 100
    crotch = cfg["inseam_cm"] / 100
    L = {
        "H": H,
        "ankle": 0.045 * H,
        "knee": 0.285 * H,
        "crotch": crotch,
        "hip": crotch + 0.05 * H,
        "waist": 0.61 * H,
        "chest": 0.72 * H,
        "shoulder": 0.818 * H,
        "neck": 0.838 * H,
        "chin": 0.870 * H,
        "shoulder_w": cfg["shoulder_cm"] / 100,
    }
    L["waist"] = max(L["waist"], L["hip"] + 0.06)
    return L


# ------------------------------------------------------------------ body ----


def build_body(cfg, corr, with_arms=True):
    """corr: per-measurement multipliers from the calibration pass. Girths are
    calibrated on an armless copy, the way a tape goes under the arms."""
    L = landmarks(cfg)
    H = L["H"]
    chest = cfg["chest_cm"] / 100 * corr["chest"]
    waist = cfg["waist_cm"] / 100 * corr["waist"]
    hips = cfg["hips_cm"] / 100 * corr["hips"]
    sw = L["shoulder_w"]
    X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
    bm = bmesh.new()

    # Torso: (height, girth, depth/width ratio). Shoulder rings use a width instead.
    def torso_ring(z, girth, ratio):
        a, b = ellipse_axes(girth, ratio)
        return ellipse_ring((0, 0, z), a, b, X, Y)

    chest_a, chest_b = ellipse_axes(chest, 0.70)
    neck_girth = 0.38 * chest
    na, nb = ellipse_axes(neck_girth, 0.9)
    rings = [
        torso_ring(L["crotch"] - 0.01, hips * 0.88, 0.78),
        torso_ring(L["hip"], hips, 0.72),
        torso_ring((L["hip"] + L["waist"]) / 2, (hips + waist) / 2, 0.74),
        torso_ring(L["waist"], waist, 0.78),
        torso_ring((L["waist"] + L["chest"]) / 2, (waist + chest) / 2, 0.74),
        torso_ring(L["chest"], chest, 0.70),
        ellipse_ring((0, 0, L["shoulder"] - 0.035), sw / 2 * 0.9, chest_b * 0.9, X, Y),
        ellipse_ring((0, 0, L["shoulder"] + 0.005), sw / 2 * 0.76, chest_b * 0.78, X, Y),
        ellipse_ring((0, 0, L["neck"]), na, nb, X, Y),
        ellipse_ring((0, 0.01, L["chin"] + 0.02), na * 0.95, nb * 0.95, X, Y),
    ]
    add_ring_loft(bm, rings)

    # Head: an ellipsoid sitting on the neck.
    head_h = H - L["chin"]
    add_ellipsoid(bm, (0, 0.005, L["chin"] + head_h * 0.5), (0.078 * H / 1.75, 0.100 * H / 1.75, head_h * 0.5))

    # Legs.
    hip_a, _ = ellipse_axes(hips, 0.72)
    thigh_r = ellipse_axes(hips * 0.60, 0.95)[0]
    leg_x = max(0.5 * hip_a, thigh_r + 0.008)
    for side in (1, -1):
        def leg_ring(z, girth, ratio, x):
            a, b = ellipse_axes(girth, ratio)
            return ellipse_ring((side * x, 0, z), a, b, X, Y)

        calf_z = L["knee"] - 0.10 * H
        add_ring_loft(bm, [
            leg_ring(L["ankle"], hips * 0.23, 0.9, leg_x * 0.80),
            leg_ring((L["ankle"] + calf_z) / 2, hips * 0.30, 0.95, leg_x * 0.80),
            leg_ring(calf_z, hips * 0.385, 0.95, leg_x * 0.82),
            leg_ring(L["knee"], hips * 0.385, 0.95, leg_x * 0.85),
            leg_ring((L["knee"] + L["crotch"]) / 2, hips * 0.52, 0.95, leg_x * 0.93),
            leg_ring(L["crotch"] - 0.03, hips * 0.58, 0.95, leg_x),
            leg_ring(L["crotch"] + 0.07, hips * 0.60, 0.95, leg_x * 0.95),
        ])
        # Foot (front of the body faces -Y).
        add_ellipsoid(bm, (side * leg_x * 0.80, -0.045 * H / 1.75, 0.035), (0.048, 0.13 * H / 1.75, 0.040))

    # Arms, relaxed A-pose at 45 degrees.
    ang = math.radians(45)
    arm_len = {"upper": 0.186 * H, "fore": 0.146 * H, "hand": 0.108 * H}
    for side in (1, -1) if with_arms else ():
        d = Vector((side * math.sin(ang), 0, -math.cos(ang)))
        u = Y.cross(d).normalized()
        start = Vector((side * (sw / 2 - 0.035), 0, L["shoulder"] - 0.045))
        stations = [
            (-0.03, 0.34 * chest, 0.9),
            (0.0, 0.33 * chest, 0.9),
            (arm_len["upper"] * 0.5, 0.31 * chest, 0.9),
            (arm_len["upper"], 0.25 * chest, 0.85),
            (arm_len["upper"] + arm_len["fore"] * 0.35, 0.27 * chest, 0.8),
            (arm_len["upper"] + arm_len["fore"], 0.17 * chest, 0.7),
        ]
        rings = []
        for t, girth, ratio in stations:
            a, b = ellipse_axes(girth, ratio)
            rings.append(ellipse_ring(start + d * t, a, b, u, Y))
        w = arm_len["upper"] + arm_len["fore"]
        rings.append(ellipse_ring(start + d * (w + arm_len["hand"] * 0.45), 0.016, 0.047, u, Y))
        rings.append(ellipse_ring(start + d * (w + arm_len["hand"]), 0.008, 0.025, u, Y))
        add_ring_loft(bm, rings)

    mesh = bpy.data.meshes.new("BodyParts")
    bm.to_mesh(mesh)
    bm.free()
    obj = new_object("Body", mesh)

    # Fuse the parts into one watertight skin, smooth it, and thin it out.
    rem = obj.modifiers.new("Remesh", "REMESH")
    rem.mode = "VOXEL"
    rem.voxel_size = 0.008
    sm = obj.modifiers.new("Smooth", "SMOOTH")
    sm.factor = 0.6
    sm.iterations = 6
    dec = obj.modifiers.new("Decimate", "DECIMATE")
    dec.ratio = 0.35
    apply_modifiers(obj)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj, L, leg_x


def measure_body(obj, L):
    """Tape-measure girths of an armless body at the landmark heights."""
    m = obj.data
    return {k: slice_circumference(m, L[z], 1.0) for k, z in (("chest", "chest"), ("waist", "waist"), ("hips", "hip"))}


def remove_object(obj):
    mesh = obj.data
    bpy.data.objects.remove(obj)
    bpy.data.meshes.remove(mesh)


def build_calibrated_body(cfg):
    """Build, measure, scale each girth by target/measured, measure again, then add arms."""
    corr = {"chest": 1.0, "waist": 1.0, "hips": 1.0}
    for attempt in (1, 2):
        probe, L, _ = build_body(cfg, corr, with_arms=False)
        got = measure_body(probe, L)
        remove_object(probe)
        log(f"body pass {attempt} girths (cm): " + ", ".join(f"{k} {v * 100:.1f}" for k, v in got.items()))
        if attempt == 1:
            for k in corr:
                if got[k] > 0:
                    corr[k] *= (cfg[f"{k}_cm"] / 100) / got[k]
    obj, L, leg_x = build_body(cfg, corr, with_arms=True)
    return obj, L, leg_x, got


# ----------------------------------------------------------------- jeans ----

FIT_EASE = {"slim": 1.02, "regular": 1.06, "oversized": 1.14}
FIT_OPENING_CM = {"slim": 34.0, "regular": 40.0, "oversized": 48.0}


def build_jeans(cfg, L, leg_x):
    j = cfg["jeans"]
    fit = j.get("fit", "regular")
    ease = FIT_EASE.get(fit, 1.06)
    gap = 0.012  # metres of air between skin and denim before draping
    hips = cfg["hips_cm"] / 100
    waist_label = (j.get("waist_size_cm") or 0) / 100
    H = L["H"]
    X, Y = Vector((1, 0, 0)), Vector((0, 1, 0))

    band_z = L["hip"] + 0.55 * (L["waist"] - L["hip"])  # mid rise
    hem_z = L["ankle"] + 0.02
    # Waistband girth: the body at that height plus a little ease, or the size label.
    body_band = cfg["hips_cm"] / 100 + (cfg["waist_cm"] - cfg["hips_cm"]) / 100 * 0.55
    band_girth = max(body_band * 1.01 + 0.02, waist_label)

    def grown(girth):
        return girth * ease + 2 * math.pi * gap

    bm = bmesh.new()

    def ring(z, girth, ratio, x=0.0):
        a, b = ellipse_axes(girth, ratio)
        return ellipse_ring((x, 0, z), a, b, X, Y, n=40)

    add_ring_loft(bm, [
        ring(L["crotch"] - 0.03, grown(hips * 0.88), 0.78),
        ring(L["hip"], grown(hips), 0.72),
        ring(band_z, band_girth, 0.76),
        ring(band_z + 0.03, band_girth, 0.76),
    ])
    opening = (j.get("leg_opening_cm") or FIT_OPENING_CM.get(fit, 40.0)) / 100
    calf_z = L["knee"] - 0.10 * H
    for side in (1, -1):
        add_ring_loft(bm, [
            ring(hem_z - 0.03, opening, 0.92, side * leg_x * 0.82),
            ring(hem_z, opening, 0.92, side * leg_x * 0.82),
            ring(calf_z, max(grown(hips * 0.385), opening), 0.95, side * leg_x * 0.84),
            ring(L["knee"], max(grown(hips * 0.385), opening * 1.02), 0.95, side * leg_x * 0.86),
            ring((L["knee"] + L["crotch"]) / 2, grown(hips * 0.52), 0.95, side * leg_x * 0.93),
            ring(L["crotch"] - 0.03, grown(hips * 0.58), 0.95, side * leg_x),
            ring(L["crotch"] + 0.08, grown(hips * 0.60), 0.95, side * leg_x * 0.95),
        ])
    mesh = bpy.data.meshes.new("JeansParts")
    bm.to_mesh(mesh)
    bm.free()
    obj = new_object("Jeans", mesh)
    rem = obj.modifiers.new("Remesh", "REMESH")
    rem.mode = "VOXEL"
    rem.voxel_size = 0.010
    sm = obj.modifiers.new("Smooth", "SMOOTH")
    sm.factor = 0.5
    sm.iterations = 4
    apply_modifiers(obj)

    # Open the waist and both hems with clean planar cuts.
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, band_z), plane_no=(0, 0, 1), clear_outer=True)
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, hem_z), plane_no=(0, 0, -1), clear_outer=True)
    bm.to_mesh(obj.data)
    bm.free()
    for p in obj.data.polygons:
        p.use_smooth = True

    # Pin the top 3.5 cm (the waistband) so gravity does not pull the jeans off.
    pin = obj.vertex_groups.new(name="pin")
    top = [v.index for v in obj.data.vertices if v.co.z > band_z - 0.035]
    pin.add(top, 1.0, "REPLACE")
    return obj, {"band_z": band_z, "hem_z": hem_z, "fit": fit, "ease": ease, "band_girth": band_girth}


def drape(body, jeans, frames):
    """Let the jeans settle on the still body, then freeze the result."""
    col = body.modifiers.new("Collision", "COLLISION")
    col.settings.thickness_outer = 0.004
    cloth = jeans.modifiers.new("Cloth", "CLOTH")
    s = cloth.settings
    s.quality = 8
    s.mass = 0.45  # kg per m^2-ish: denim is heavy
    s.tension_stiffness = 60
    s.compression_stiffness = 60
    s.shear_stiffness = 30
    s.bending_stiffness = 8
    s.air_damping = 2.0
    s.vertex_group_mass = "pin"
    s.shrink_min = 0.015
    c = cloth.collision_settings
    c.distance_min = 0.004
    c.use_self_collision = False
    cloth.point_cache.frame_start = 1
    cloth.point_cache.frame_end = frames
    scene = bpy.context.scene
    for f in range(1, frames + 1):
        scene.frame_set(f)
    apply_modifiers(jeans)  # removes the cloth modifier and keeps the draped shape
    body.modifiers.remove(body.modifiers["Collision"])
    scene.frame_set(1)


def uv_cylindrical(obj, leg_x):
    """Simple UVs: angle around the nearest leg axis by height. Fine for denim twill."""
    me = obj.data
    uv = me.uv_layers.new(name="UVMap")
    for loop in me.loops:
        co = me.vertices[loop.vertex_index].co
        cx = leg_x if co.x > 0 else -leg_x
        ang = math.atan2(co.y, co.x - cx)
        uv.data[loop.index].uv = (ang / (2 * math.pi) * 3.0, co.z * 3.0)


# ------------------------------------------------------------- materials ----


def denim_image(color_srgb, size=512):
    rng = np.random.default_rng(7)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    twill = 0.5 + 0.5 * np.sin(2 * np.pi * (xx + yy) / 6.0)  # diagonal 2/1 twill
    weft = rng.normal(0, 1, (size, 1)).repeat(size, 1) * 0.5 + rng.normal(0, 1, (size, size)) * 0.5
    shade = 0.82 + 0.10 * twill + 0.05 * weft
    c = np.array(color_srgb, dtype=np.float32)
    rgb = np.clip(c[None, None, :] * shade[..., None] + 0.04 * (twill[..., None] - 0.5), 0, 1)
    rgba = np.concatenate([rgb, np.ones((size, size, 1), np.float32)], axis=2)
    img = bpy.data.images.new("DenimTex", size, size, alpha=False)
    img.pixels.foreach_set(rgba.astype(np.float32).ravel())
    img.pack()
    return img


def make_material(name, color_srgb, roughness, image=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*srgb_to_linear(color_srgb), 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    if image is not None:
        tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = image
        mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


# ------------------------------------------------------------------- rig ----


def build_rig(L, leg_x):
    H = L["H"]
    sw = L["shoulder_w"]
    ang = math.radians(45)
    arm = bpy.data.armatures.new("TwinRig")
    rig = new_object("TwinRig", arm)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.edit_bones

    def bone(name, head, tail, parent=None):
        b = eb.new(name)
        b.head, b.tail = Vector(head), Vector(tail)
        if parent:
            b.parent = eb[parent]
        return b

    bone("root", (0, 0, 0), (0, 0.25, 0))
    bone("hips", (0, 0, L["crotch"] + 0.03), (0, 0, L["waist"]), "root")
    bone("spine", (0, 0, L["waist"]), (0, 0, L["chest"]), "hips")
    bone("chest", (0, 0, L["chest"]), (0, 0, L["neck"]), "spine")
    bone("neck", (0, 0, L["neck"]), (0, 0, L["chin"] + 0.02), "chest")
    bone("head", (0, 0, L["chin"] + 0.02), (0, 0, H), "neck")
    upper, fore, hand = 0.186 * H, 0.146 * H, 0.108 * H
    for side, tag in ((1, "L"), (-1, "R")):
        d = Vector((side * math.sin(ang), 0, -math.cos(ang)))
        sh = Vector((side * (sw / 2 - 0.035), 0, L["shoulder"] - 0.045))
        bone(f"clavicle.{tag}", (side * 0.03, 0, L["shoulder"] - 0.02), sh, "chest")
        bone(f"upper_arm.{tag}", sh, sh + d * upper, f"clavicle.{tag}")
        bone(f"forearm.{tag}", sh + d * upper, sh + d * (upper + fore), f"upper_arm.{tag}")
        bone(f"hand.{tag}", sh + d * (upper + fore), sh + d * (upper + fore + hand), f"forearm.{tag}")
        hip_j = (side * leg_x * 0.95, 0, L["crotch"] + 0.05)
        knee = (side * leg_x * 0.85, 0, L["knee"])
        ankle = (side * leg_x * 0.80, 0, L["ankle"] + 0.02)
        bone(f"thigh.{tag}", hip_j, knee, "hips")
        bone(f"shin.{tag}", knee, ankle, f"thigh.{tag}")
        bone(f"foot.{tag}", ankle, (side * leg_x * 0.80, -0.14 * H / 1.75, 0.02), f"shin.{tag}")
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def segment_distances(pts, heads, tails):
    """Distance from every point to every bone segment. pts (N,3) -> (N,B)."""
    ab = tails - heads
    denom = np.maximum((ab * ab).sum(1), 1e-9)
    ap = pts[:, None, :] - heads[None, :, :]
    t = np.clip((ap * ab[None]).sum(2) / denom[None], 0, 1)
    closest = heads[None] + t[..., None] * ab[None]
    return np.linalg.norm(pts[:, None, :] - closest, axis=2)


def skin_by_distance(obj, rig, power=8, keep=3):
    """Skin weights from distance to bone segments: simple, deterministic, no bpy.ops."""
    bones = [b for b in rig.data.bones if b.name != "root"]
    heads = np.array([b.head_local for b in bones])
    tails = np.array([b.tail_local for b in bones])
    pts = np.array([v.co for v in obj.data.vertices])
    d = segment_distances(pts, heads, tails)
    w = 1.0 / np.maximum(d, 0.005) ** power
    idx = np.argsort(-w, axis=1)[:, :keep]
    top = np.take_along_axis(w, idx, 1)
    top /= top.sum(1, keepdims=True)
    groups = [obj.vertex_groups.new(name=b.name) for b in bones]
    for vi in range(len(pts)):
        for k in range(keep):
            if top[vi, k] > 0.01:
                groups[idx[vi, k]].add([vi], float(top[vi, k]), "ADD")
    attach(obj, rig)
    return idx, top, bones


def skin_from_nearest(garment, body, rig):
    """Copy each garment vertex's weights from the nearest body vertex."""
    tree = kdtree.KDTree(len(body.data.vertices))
    for v in body.data.vertices:
        tree.insert(v.co, v.index)
    tree.balance()
    names = {g.index: g.name for g in body.vertex_groups}
    groups = {}
    for v in garment.data.vertices:
        _, bi, _ = tree.find(v.co)
        for g in body.data.vertices[bi].groups:
            name = names[g.group]
            if name not in groups:
                groups[name] = garment.vertex_groups.get(name) or garment.vertex_groups.new(name=name)
            groups[name].add([v.index], g.weight, "REPLACE")
    attach(garment, rig)


def attach(obj, rig):
    obj.parent = rig
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = rig


def key_idle_step(rig, frames, fps):
    """A 2-second loop: weight shift, small step, arm swing, slight turn."""
    scene = bpy.context.scene
    scene.render.fps = fps
    scene.frame_start, scene.frame_end = 1, frames
    rig.animation_data_create()
    rig.animation_data.action = bpy.data.actions.new("TryOn")
    pb = rig.pose.bones
    for p in pb:
        p.rotation_mode = "QUATERNION"

    def rot(bone_name, axis, deg):
        """Rotation about a world axis, expressed in the bone's rest frame."""
        b = rig.data.bones[bone_name]
        r = b.matrix_local.to_3x3()
        world = Matrix.Rotation(math.radians(deg), 3, axis)
        return (r.inverted() @ world @ r).to_quaternion()

    X, Z = Vector((1, 0, 0)), Vector((0, 0, 1))
    for f in range(1, frames + 2, 4):
        s = math.sin(2 * math.pi * (f - 1) / frames)
        poses = {
            "thigh.L": rot("thigh.L", X, 16 * s),
            "thigh.R": rot("thigh.R", X, -16 * s),
            "shin.L": rot("shin.L", X, -18 * max(0.0, -s)),
            "shin.R": rot("shin.R", X, -18 * max(0.0, s)),
            "upper_arm.L": rot("upper_arm.L", X, -14 * s),
            "upper_arm.R": rot("upper_arm.R", X, 14 * s),
            "forearm.L": rot("forearm.L", X, -10),
            "forearm.R": rot("forearm.R", X, -10),
            "hips": rot("hips", Z, 7 * s),
            "chest": rot("chest", Z, -5 * s),
        }
        for name, q in poses.items():
            pb[name].rotation_quaternion = q
            pb[name].keyframe_insert("rotation_quaternion", frame=f)
        pb["root"].location = (0, 0, 0)
        pb["root"].keyframe_insert("location", frame=f)


# ---------------------------------------------------------------- render ----


def setup_render(cfg):
    r = cfg["render"]
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = r["samples"]
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = r["width"], r["height"]
    scene.render.image_settings.file_format = "PNG"
    # "Standard" keeps garment colours close to the photo; Blender's default AgX washes them out.
    scene.view_settings.view_transform = "Standard"
    device = "CPU"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for backend in ("OPTIX", "CUDA"):
            try:
                prefs.compute_device_type = backend
                prefs.get_devices()
                gpus = [d for d in prefs.devices if d.type == backend]
                if gpus:
                    for d in prefs.devices:
                        d.use = d.type == backend
                    device = backend
                    break
            except TypeError:
                continue
    except Exception as exc:  # no Cycles GPU support in this build
        log(f"GPU setup skipped: {exc}")
    scene.cycles.device = "GPU" if device != "CPU" else "CPU"
    log(f"render device: {device}")

    world = bpy.data.worlds.new("World")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.045, 0.05, 0.06, 1)
    scene.world = world

    bpy.ops.mesh.primitive_circle_add(vertices=64, radius=2.5, fill_type="NGON", location=(0, 0, 0))
    floor = bpy.context.active_object
    floor.name = "Floor"
    floor.data.materials.append(make_material("FloorMat", [0.55, 0.57, 0.6], 0.8))

    for name, loc, energy, size in (("Key", (1.8, -2.6, 3.0), 450, 2.0), ("Fill", (-2.5, -1.5, 1.8), 150, 2.5), ("Rim", (0.5, 2.8, 2.6), 300, 1.5)):
        ld = bpy.data.lights.new(name, "AREA")
        ld.energy, ld.size = energy, size
        lo = new_object(name, ld)
        lo.location = loc
        lo.rotation_euler = (Vector((0, 0, 1.0)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

    target = bpy.data.objects.new("CamTarget", None)
    scene.collection.objects.link(target)
    target.location = (0, 0, 0.92)
    pivot = bpy.data.objects.new("CamPivot", None)
    scene.collection.objects.link(pivot)
    cam = new_object("Camera", bpy.data.cameras.new("Camera"))
    cam.data.lens = 50
    cam.parent = pivot
    cam.location = (0, -3.4, 1.0)
    tr = cam.constraints.new("TRACK_TO")
    tr.target = target
    tr.track_axis, tr.up_axis = "TRACK_NEGATIVE_Z", "UP_Y"
    scene.camera = cam
    return pivot, floor


def render_sequences(cfg, pivot, rig):
    r = cfg["render"]
    scene = bpy.context.scene
    tdir, adir = os.path.join(OUT, "turntable"), os.path.join(OUT, "animation")
    os.makedirs(tdir, exist_ok=True)
    os.makedirs(adir, exist_ok=True)
    rig.data.pose_position = "REST"
    scene.frame_set(1)
    n = r["turntable_frames"]
    for i in range(n):
        pivot.rotation_euler.z = 2 * math.pi * i / n
        scene.render.filepath = os.path.join(tdir, f"{i:04d}.png")
        bpy.ops.render.render(write_still=True)
        log(f"turntable {i + 1}/{n}")
    rig.data.pose_position = "POSE"
    pivot.rotation_euler.z = math.radians(-28)
    for f in range(1, r["animation_frames"] + 1):
        scene.frame_set(f)
        scene.render.filepath = os.path.join(adir, f"{f:04d}.png")
        bpy.ops.render.render(write_still=True)
        log(f"animation {f}/{r['animation_frames']}")


# ---------------------------------------------------------------- export ----


def export_glb(path, objects):
    """Plain GLB. Compression (Draco or meshopt) happens afterwards with gltf-transform,
    because not every Blender build ships the Draco library."""
    for o in bpy.context.scene.objects:
        o.select_set(o in objects)
    bpy.context.view_layer.objects.active = objects[0]
    kwargs = dict(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_skins=True,
        export_animations=True,
        export_image_format="JPEG",
        export_jpeg_quality=85,
        export_yup=True,
    )
    bpy.ops.export_scene.gltf(**kwargs)
    return os.path.getsize(path)


# ------------------------------------------------------------------ main ----


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    log(f"config: height {CFG['height_cm']} cm, jeans fit {CFG['jeans']['fit']}")

    body, L, leg_x, girths = build_calibrated_body(CFG)
    body.data.materials.append(make_material("Skin", CFG["skin_srgb"], 0.55))
    log(f"body: {len(body.data.polygons)} faces")

    jeans, jinfo = build_jeans(CFG, L, leg_x)
    log(f"jeans template: {len(jeans.data.polygons)} faces, draping {CFG['cloth_frames']} frames...")
    drape(body, jeans, CFG["cloth_frames"])
    dec = jeans.modifiers.new("Decimate", "DECIMATE")
    dec.ratio = 0.5
    apply_modifiers(jeans)
    uv_cylindrical(jeans, leg_x)
    denim = make_material("Denim", CFG["jeans"]["color_srgb"], 0.85, denim_image(CFG["jeans"]["color_srgb"]))
    denim.use_backface_culling = False  # one layer of cloth, seen from both sides (glTF doubleSided)
    jeans.data.materials.append(denim)
    log(f"jeans draped: {len(jeans.data.polygons)} faces")

    rig = build_rig(L, leg_x)
    skin_by_distance(body, rig)
    skin_from_nearest(jeans, body, rig)
    key_idle_step(rig, CFG["render"]["animation_frames"], CFG["render"]["fps"])
    log("rigged and animated")

    sizes = {}
    # One combined file for the proof of concept, plus the garment on its own: in the app
    # each garment is its own small GLB that shares the twin's skeleton.
    sizes["twin_jeans.glb"] = export_glb(os.path.join(OUT, "twin_jeans.glb"), [rig, body, jeans])
    sizes["jeans_only.glb"] = export_glb(os.path.join(OUT, "jeans_only.glb"), [rig, jeans])
    log("exported: " + ", ".join(f"{k} {v / 1e6:.2f} MB" for k, v in sizes.items()))

    if CFG["render"].get("enabled", True):
        pivot, _ = setup_render(CFG)
        render_sequences(CFG, pivot, rig)

    metrics = {
        "targets_cm": {k: CFG[f"{k}_cm"] for k in ("height", "chest", "waist", "hips", "shoulder", "inseam")},
        "achieved_girths_cm": {k: round(v * 100, 1) for k, v in girths.items()},
        "achieved_height_cm": round(max(v.co.z for v in body.data.vertices) * 100, 1),
        "jeans": {k: (round(v, 3) if isinstance(v, float) else v) for k, v in jinfo.items()},
        "faces": {"body": len(body.data.polygons), "jeans": len(jeans.data.polygons)},
        "files_bytes": sizes,
        "seconds": round(time.time() - T0, 1),
    }
    with open(os.path.join(OUT, "metrics.json"), "w") as f:
        json.dump(metrics, f, indent=2)
    log("metrics: " + json.dumps(metrics))


main()

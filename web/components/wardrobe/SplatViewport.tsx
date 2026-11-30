"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { SparkRenderer, SplatFileType, SplatMesh } from "@sparkjsdev/spark";

type CameraPreset = "full" | "upper" | "face" | "back" | "left" | "right";

const PRESETS: { id: CameraPreset; label: string }[] = [
  { id: "full", label: "Full" },
  { id: "upper", label: "Upper" },
  { id: "face", label: "Face" },
  { id: "back", label: "Back" },
  { id: "left", label: "Left" },
  { id: "right", label: "Right" },
];

function inferSplatFileType(hint?: string | null): SplatFileType {
  const clean = (hint || "").split("?")[0].toLowerCase();
  if (clean.endsWith(".ply")) return SplatFileType.PLY;
  if (clean.endsWith(".splat")) return SplatFileType.SPLAT;
  if (clean.endsWith(".ksplat")) return SplatFileType.KSPLAT;
  return SplatFileType.SPZ;
}

function readCssColor(varName: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const val = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  return val || fallback;
}

export type SplatViewportProps = {
  assetUrl?: string | null;
  assetHint?: string | null;
  localFile?: File | null;
  heightCm?: number | null;
  onOpenLocalFile?: () => void;
};

export default function SplatViewport({
  assetUrl,
  assetHint,
  localFile,
  heightCm,
  onOpenLocalFile,
}: SplatViewportProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const boundsRef = useRef<{ height: number; centerY: number; radius: number }>({
    height: 1.75,
    centerY: 0.88,
    radius: 1.0,
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activePreset, setActivePreset] = useState<CameraPreset>("full");
  const [turntable, setTurntable] = useState(false);
  const turntableRef = useRef(false);
  const [showFloor, setShowFloor] = useState(true);
  const floorRef = useRef<THREE.Group | null>(null);

  useEffect(() => {
    turntableRef.current = turntable;
    if (controlsRef.current) {
      controlsRef.current.autoRotate = turntable;
    }
  }, [turntable]);

  useEffect(() => {
    if (floorRef.current) {
      floorRef.current.visible = showFloor;
    }
  }, [showFloor]);

  function applyCameraPreset(preset: CameraPreset) {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;

    const { height, centerY, radius } = boundsRef.current;
    const dist = Math.max(1.8, radius * 2.35);

    let targetY = centerY;
    let pos = new THREE.Vector3(0, centerY + height * 0.05, dist);

    if (preset === "upper") {
      targetY = centerY + height * 0.22;
      pos = new THREE.Vector3(0, targetY + 0.05, dist * 0.65);
    } else if (preset === "face") {
      targetY = centerY + height * 0.37;
      pos = new THREE.Vector3(0, targetY, dist * 0.36);
    } else if (preset === "back") {
      pos = new THREE.Vector3(0, centerY + height * 0.05, -dist);
    } else if (preset === "left") {
      pos = new THREE.Vector3(-dist, centerY + height * 0.05, 0);
    } else if (preset === "right") {
      pos = new THREE.Vector3(dist, centerY + height * 0.05, 0);
    }

    ctrl.target.set(0, targetY, 0);
    cam.position.copy(pos);
    ctrl.update();
    setActivePreset(preset);
  }

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const hasSource = Boolean(localFile || assetUrl);
    if (!hasSource) {
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    const scene = new THREE.Scene();
    const bgHex = readCssColor("--color-surface", "#fefaea");
    const ringHex = readCssColor("--color-border-strong", "#d3bfa2");

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.05, 100);
    camera.position.set(0, 1.0, 2.5);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(new THREE.Color(bgHex), 1);

    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const spark = new SparkRenderer({ renderer });
    scene.add(spark);

    const floorGroup = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(0.46, 0.48, 64);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(ringHex),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.7,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.002;
    floorGroup.add(ring);
    floorGroup.visible = showFloor;
    floorRef.current = floorGroup;
    scene.add(floorGroup);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.minDistance = 0.45;
    controls.maxDistance = 8.0;
    controls.autoRotate = turntableRef.current;
    controls.autoRotateSpeed = 1.4;
    controls.target.set(0, 0.9, 0);
    controlsRef.current = controls;

    // Sync canvas background with Anchor's light/dark theme switches.
    const themeObserver = new MutationObserver(() => {
      const nextBg = readCssColor("--color-surface", "#fefaea");
      const nextRing = readCssColor("--color-border-strong", "#d3bfa2");
      renderer.setClearColor(new THREE.Color(nextBg), 1);
      ringMat.color.set(nextRing);
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    let activeSplat: SplatMesh | null = null;
    const abortController = new AbortController();

    async function loadSplat() {
      try {
        let bytes: ArrayBuffer;
        let fileType: SplatFileType;
        let fileName: string;

        if (localFile) {
          bytes = await localFile.arrayBuffer();
          fileType = inferSplatFileType(localFile.name);
          fileName = localFile.name;
        } else if (assetUrl) {
          const res = await fetch(assetUrl, {
            credentials: "include",
            signal: abortController.signal,
          });
          if (!res.ok) {
            throw new Error(`Could not load 3D model (${res.status}).`);
          }
          bytes = await res.arrayBuffer();
          fileType = inferSplatFileType(assetHint || assetUrl);
          fileName = assetHint || "avatar.spz";
        } else {
          return;
        }

        if (cancelled) return;

        const splat = new SplatMesh({
          fileBytes: bytes,
          fileType,
          fileName,
        });
        await splat.initialized;
        if (cancelled) {
          splat.dispose();
          return;
        }

        const box = splat.getBoundingBox(true);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const rawHeight = Math.max(0.001, size.y);
        const targetHeight = heightCm ? heightCm / 100 : 1.75;
        const scale = targetHeight / rawHeight;
        splat.scale.setScalar(scale);

        // Place feet on y = 0 and center horizontally on x = 0, z = 0.
        splat.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
        scene.add(splat);
        activeSplat = splat;

        const scaledBox = new THREE.Box3(
          new THREE.Vector3(box.min.x * scale + splat.position.x, 0, box.min.z * scale + splat.position.z),
          new THREE.Vector3(
            box.max.x * scale + splat.position.x,
            targetHeight,
            box.max.z * scale + splat.position.z,
          ),
        );
        const sphere = new THREE.Sphere();
        scaledBox.getBoundingSphere(sphere);

        boundsRef.current = {
          height: targetHeight,
          centerY: targetHeight * 0.5,
          radius: Math.max(0.6, sphere.radius),
        };
        applyCameraPreset("full");
        setLoading(false);
      } catch (err) {
        if (cancelled || abortController.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Failed to render 3D splat.");
        setLoading(false);
      }
    }

    loadSplat();

    renderer.setAnimationLoop(() => {
      controls.update();
      renderer.render(scene, camera);
    });

    return () => {
      cancelled = true;
      abortController.abort();
      renderer.setAnimationLoop(null);
      themeObserver.disconnect();
      resizeObserver.disconnect();
      controls.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      if (activeSplat) activeSplat.dispose();
      renderer.dispose();
      container.innerHTML = "";
    };
  }, [assetUrl, assetHint, localFile, heightCm]);

  const empty = !localFile && !assetUrl;

  return (
    <div className="wardrobe-viewport-card">
      <div className="wardrobe-canvas-wrap">
        <div ref={mountRef} className="wardrobe-canvas-mount" />

        {empty && (
          <div className="wardrobe-canvas-overlay">
            <p className="text-section-heading">3D Digital Twin Viewport</p>
            <p className="text-body">
              No 3D Twin built yet. Film a 30–45 second 360° walk-around video on the right and run
              the free Colab/Kaggle GPU worker to see yourself here in full 3D.
            </p>
            {onOpenLocalFile && (
              <button type="button" className="btn btn-secondary" onClick={onOpenLocalFile}>
                Preview a local .spz / .ply file
              </button>
            )}
          </div>
        )}

        {loading && (
          <div className="wardrobe-canvas-overlay">
            <p className="text-body">Loading 3D Gaussian Splat…</p>
          </div>
        )}

        {error && (
          <div className="wardrobe-canvas-overlay">
            <p className="text-body">{error}</p>
          </div>
        )}

        {!empty && !loading && !error && (
          <div className="wardrobe-scale-badge">
            {heightCm ? `True scale · ${heightCm} cm` : "360° Interactive Splat"}
          </div>
        )}
      </div>

      <div className="wardrobe-controls-row">
        <div className="wardrobe-preset-group" role="group" aria-label="Camera angles">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className="wardrobe-preset-btn"
              aria-pressed={activePreset === p.id}
              onClick={() => applyCameraPreset(p.id)}
              disabled={empty}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="wardrobe-inline-actions">
          <button
            type="button"
            className="wardrobe-preset-btn"
            aria-pressed={showFloor}
            onClick={() => setShowFloor((v) => !v)}
            disabled={empty}
          >
            Floor ring
          </button>
          <button
            type="button"
            className="wardrobe-preset-btn"
            aria-pressed={turntable}
            onClick={() => setTurntable((v) => !v)}
            disabled={empty}
          >
            {turntable ? "Pause spin" : "Spin"}
          </button>
        </div>
      </div>
    </div>
  );
}

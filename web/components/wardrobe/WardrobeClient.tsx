"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { upload as blobClientUpload } from "@vercel/blob/client";
import { Button } from "@/components/Button";
import { PageHeader } from "@/components/PageHeader";
import { SegmentedControl } from "@/components/SegmentedControl";
import { useBanner } from "@/components/Banner";
import {
  assetUrlForPath,
  FIT_TYPES,
  GARMENT_CATEGORIES,
  type FitType,
  type GarmentCategory,
  type WardrobeAvatar,
  type WardrobeGarment,
  type WardrobeJob,
  type WardrobeProfile,
  type WardrobeStorageMode,
  type WardrobeWorkerTokenSummary,
} from "@/lib/wardrobeCore";
import type { ImportableJarGoal } from "@/lib/wardrobeDb";

const SplatViewport = dynamic(() => import("./SplatViewport"), {
  ssr: false,
  loading: () => (
    <div className="wardrobe-viewport-card">
      <div className="wardrobe-canvas-wrap">
        <div className="wardrobe-canvas-overlay">
          <p className="text-body">Preparing 3D viewport…</p>
        </div>
      </div>
    </div>
  ),
});

type TabId = "twin" | "closet" | "fitting";

const CATEGORY_LABELS: Record<GarmentCategory, string> = {
  top: "Top",
  bottom: "Bottom",
  outerwear: "Outerwear",
  one_piece: "One-Piece",
  shoes: "Shoes",
};

const FIT_LABELS: Record<FitType, string> = {
  slim: "Slim",
  regular: "Regular",
  oversized: "Oversized",
};

async function uploadWardrobeFile(params: {
  file: File;
  kind: "garment" | "video" | "splat";
  userId: number;
  storageMode: WardrobeStorageMode;
  onProgress?: (pct: number) => void;
}): Promise<string> {
  const { file, kind, userId, storageMode, onProgress } = params;

  if (storageMode === "vercel-private" && (kind === "video" || kind === "splat")) {
    const extIdx = file.name.lastIndexOf(".");
    const ext = extIdx >= 0 ? file.name.slice(extIdx + 1).toLowerCase() : kind === "video" ? "mp4" : "spz";
    const folder = kind === "video" ? "captures" : "avatars";
    const pathname = `wardrobe/${userId}/${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const blob = await blobClientUpload(pathname, file, {
      access: "private",
      handleUploadUrl: "/api/wardrobe/upload",
      multipart: file.size > 12 * 1024 * 1024,
      onUploadProgress: (e) => onProgress?.(Math.round(e.percentage)),
    });
    return blob.pathname;
  }

  const form = new FormData();
  form.append("file", file);
  form.append("kind", kind);
  const res = await fetch("/api/wardrobe/upload", { method: "POST", body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || "Upload failed.");
  }
  onProgress?.(100);
  return data.path as string;
}

export function WardrobeClient({
  userId,
  schemaReady,
  storageMode,
  initialProfile,
  initialAvatars,
  initialGarments,
  initialJarGoals,
  initialJobs,
  initialTokens,
}: {
  userId: number;
  schemaReady: boolean;
  storageMode: WardrobeStorageMode;
  initialProfile: WardrobeProfile | null;
  initialAvatars: WardrobeAvatar[];
  initialGarments: WardrobeGarment[];
  initialJarGoals: ImportableJarGoal[];
  initialJobs: WardrobeJob[];
  initialTokens: WardrobeWorkerTokenSummary[];
}) {
  const say = useBanner();
  const [tab, setTab] = useState<TabId>("twin");

  const [profile, setProfile] = useState<WardrobeProfile | null>(initialProfile);
  const [avatars, setAvatars] = useState<WardrobeAvatar[]>(initialAvatars);
  const [garments, setGarments] = useState<WardrobeGarment[]>(initialGarments);
  const [jarGoals, setJarGoals] = useState<ImportableJarGoal[]>(initialJarGoals);
  const [jobs, setJobs] = useState<WardrobeJob[]>(initialJobs);
  const [tokens, setTokens] = useState<WardrobeWorkerTokenSummary[]>(initialTokens);

  // Local .spz/.ply preview override without uploading
  const localPreviewInputRef = useRef<HTMLInputElement>(null);
  const [localPreviewFile, setLocalPreviewFile] = useState<File | null>(null);

  // Measurements form state
  const [heightCm, setHeightCm] = useState(initialProfile?.height_cm ? String(initialProfile.height_cm) : "");
  const [chestCm, setChestCm] = useState(initialProfile?.chest_cm ? String(initialProfile.chest_cm) : "");
  const [waistCm, setWaistCm] = useState(initialProfile?.waist_cm ? String(initialProfile.waist_cm) : "");
  const [hipsCm, setHipsCm] = useState(initialProfile?.hips_cm ? String(initialProfile.hips_cm) : "");
  const [shoulderCm, setShoulderCm] = useState(initialProfile?.shoulder_cm ? String(initialProfile.shoulder_cm) : "");
  const [inseamCm, setInseamCm] = useState(initialProfile?.inseam_cm ? String(initialProfile.inseam_cm) : "");
  const [preferredFit, setPreferredFit] = useState<FitType>(initialProfile?.preferred_fit ?? "regular");
  const [savingProfile, setSavingProfile] = useState(false);

  // Capture / build state
  const [avatarLabel, setAvatarLabel] = useState("My 3D Twin");
  const [captureFile, setCaptureFile] = useState<File | null>(null);
  const [captureKind, setCaptureKind] = useState<"video" | "splat">("video");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [retryingAvatarId, setRetryingAvatarId] = useState<number | null>(null);

  // Worker tokens
  const [tokenLabel, setTokenLabel] = useState("Colab T4 Worker");
  const [newPlainToken, setNewPlainToken] = useState<string | null>(null);
  const [creatingToken, setCreatingToken] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);

  // Closet filter & add form
  const [categoryFilter, setCategoryFilter] = useState<"all" | GarmentCategory>("all");
  const [garmentName, setGarmentName] = useState("");
  const [garmentCat, setGarmentCat] = useState<GarmentCategory>("top");
  const [garmentFit, setGarmentFit] = useState<FitType>("regular");
  const [garmentSize, setGarmentSize] = useState("");
  const [garmentColor, setGarmentColor] = useState("");
  const [garmentFabric, setGarmentFabric] = useState("");
  const [garmentUrl, setGarmentUrl] = useState("");
  const [frontFile, setFrontFile] = useState<File | null>(null);
  const [backFile, setBackFile] = useState<File | null>(null);
  const [savingGarment, setSavingGarment] = useState(false);
  const [garmentError, setGarmentError] = useState<string | null>(null);
  const [importingJarId, setImportingJarId] = useState<string | null>(null);

  const activeAvatar = useMemo(() => {
    const chosen = avatars.find((a) => a.id === profile?.active_avatar_id && a.status === "ready");
    if (chosen) return chosen;
    return avatars.find((a) => a.status === "ready") ?? null;
  }, [avatars, profile?.active_avatar_id]);

  const activeJobs = useMemo(
    () => jobs.filter((j) => j.status === "queued" || j.status === "claimed" || j.status === "running"),
    [jobs],
  );

  // Poll jobs & avatars every 5s while any job is active.
  useEffect(() => {
    if (activeJobs.length === 0) return;
    const timer = setInterval(async () => {
      const res = await fetch("/api/wardrobe/avatars", { cache: "no-store" }).catch(() => null);
      if (!res || !res.ok) return;
      const data = await res.json().catch(() => null);
      if (!data) return;
      if (Array.isArray(data.avatars)) setAvatars(data.avatars);
      if (Array.isArray(data.jobs)) setJobs(data.jobs);
      if (data.activeAvatarId !== undefined) {
        setProfile((prev) =>
          prev
            ? { ...prev, active_avatar_id: data.activeAvatarId }
            : {
                user_id: userId,
                height_cm: null,
                chest_cm: null,
                waist_cm: null,
                hips_cm: null,
                shoulder_cm: null,
                inseam_cm: null,
                preferred_fit: "regular",
                active_avatar_id: data.activeAvatarId,
                updated_at: new Date().toISOString(),
              },
        );
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [activeJobs.length, userId]);

  async function saveMeasurements(e: FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch("/api/wardrobe/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          heightCm,
          chestCm,
          waistCm,
          hipsCm,
          shoulderCm,
          inseamCm,
          preferredFit,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save measurements.");
      setProfile(data.profile);
      say("Body measurements saved.");
    } catch (err) {
      say(err instanceof Error ? err.message : "Could not save measurements.");
    } finally {
      setSavingProfile(false);
    }
  }

  function onCaptureFilePicked(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setCaptureFile(file);
    setAvatarError(null);
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (lower.endsWith(".spz") || lower.endsWith(".splat") || lower.endsWith(".ply")) {
      setCaptureKind("splat");
    } else {
      setCaptureKind("video");
    }
  }

  async function submitAvatarCapture(e: FormEvent) {
    e.preventDefault();
    if (!captureFile) {
      setAvatarError("Choose a 360° video (.mp4/.mov) or a ready .spz/.ply file.");
      return;
    }
    setUploadingAvatar(true);
    setUploadPct(0);
    setAvatarError(null);

    try {
      const path = await uploadWardrobeFile({
        file: captureFile,
        kind: captureKind,
        userId,
        storageMode,
        onProgress: setUploadPct,
      });

      const payload =
        captureKind === "splat"
          ? { label: avatarLabel, splatPath: path }
          : { label: avatarLabel, rawVideoPath: path };

      const res = await fetch("/api/wardrobe/avatars", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not register 3D Twin.");

      setAvatars((prev) => [data.avatar, ...prev]);
      if (data.job) {
        setJobs((prev) => [data.job, ...prev]);
        say("360° capture queued for Colab/Kaggle GPU worker.");
      } else {
        setLocalPreviewFile(null);
        setProfile((prev) =>
          prev ? { ...prev, active_avatar_id: prev.active_avatar_id ?? data.avatar.id } : prev,
        );
        say("3D Twin model uploaded and ready.");
      }
      setCaptureFile(null);
      setUploadPct(0);
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function selectActiveAvatar(id: number) {
    const res = await fetch(`/api/wardrobe/avatars/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ setActive: true }),
    });
    if (res.ok) {
      setLocalPreviewFile(null);
      setProfile((prev) =>
        prev
          ? { ...prev, active_avatar_id: id }
          : {
              user_id: userId,
              height_cm: null,
              chest_cm: null,
              waist_cm: null,
              hips_cm: null,
              shoulder_cm: null,
              inseam_cm: null,
              preferred_fit: "regular",
              active_avatar_id: id,
              updated_at: new Date().toISOString(),
            },
      );
      say("Active 3D Twin updated.");
    }
  }

  async function removeAvatar(id: number) {
    const res = await fetch(`/api/wardrobe/avatars/${id}`, { method: "DELETE" });
    if (res.ok) {
      setAvatars((prev) => prev.filter((a) => a.id !== id));
      if (profile?.active_avatar_id === id) {
        setProfile((prev) => (prev ? { ...prev, active_avatar_id: null } : prev));
      }
      say("3D Twin and its private files deleted.");
    }
  }

  async function retryAvatarBuild(id: number) {
    setRetryingAvatarId(id);
    try {
      const res = await fetch(`/api/wardrobe/avatars/${id}/retry`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not retry build.");
      if (data.avatar) {
        setAvatars((prev) => prev.map((a) => (a.id === id ? data.avatar : a)));
      }
      if (Array.isArray(data.jobs)) {
        setJobs(data.jobs);
      } else if (data.job) {
        setJobs((prev) => [data.job, ...prev]);
      }
      say("3D Twin build re-queued for Colab/Kaggle GPU worker.");
    } catch (err) {
      say(err instanceof Error ? err.message : "Could not retry build.");
    } finally {
      setRetryingAvatarId(null);
    }
  }

  async function copyPlainToken() {
    if (!newPlainToken) return;
    try {
      await navigator.clipboard.writeText(newPlainToken);
      setCopiedToken(true);
      say("Token copied!");
      setTimeout(() => setCopiedToken(false), 2000);
    } catch {
      say("Copy failed — select and copy the token manually.");
    }
  }

  async function cancelJob(jobId: number) {
    const res = await fetch(`/api/wardrobe/jobs/${jobId}/cancel`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.job) {
      setJobs((prev) => prev.map((j) => (j.id === jobId ? data.job : j)));
      say("Job cancelled.");
    }
  }

  async function createToken() {
    setCreatingToken(true);
    try {
      const res = await fetch("/api/wardrobe/worker/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: tokenLabel }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to generate token.");
      setTokens((prev) => [data.token, ...prev]);
      setNewPlainToken(data.plainToken);
      say("Worker token generated. Copy it now — it is shown once.");
    } catch (err) {
      say(err instanceof Error ? err.message : "Failed to generate token.");
    } finally {
      setCreatingToken(false);
    }
  }

  async function revokeToken(id: number) {
    const res = await fetch(`/api/wardrobe/worker/tokens/${id}`, { method: "DELETE" });
    if (res.ok) {
      setTokens((prev) => prev.filter((t) => t.id !== id));
      say("Worker token revoked.");
    }
  }

  async function addGarment(e: FormEvent) {
    e.preventDefault();
    if (!frontFile) {
      setGarmentError("Upload a front photo of the garment first.");
      return;
    }
    if (!garmentName.trim()) {
      setGarmentError("Give this garment a name.");
      return;
    }

    setSavingGarment(true);
    setGarmentError(null);
    try {
      const frontPath = await uploadWardrobeFile({
        file: frontFile,
        kind: "garment",
        userId,
        storageMode,
      });
      let backPath: string | null = null;
      if (backFile) {
        backPath = await uploadWardrobeFile({
          file: backFile,
          kind: "garment",
          userId,
          storageMode,
        });
      }

      const res = await fetch("/api/wardrobe/garments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: garmentName,
          category: garmentCat,
          frontPath,
          backPath,
          sizeLabel: garmentSize || null,
          fitType: garmentFit,
          colorNote: garmentColor || null,
          fabricNote: garmentFabric || null,
          sourceUrl: garmentUrl || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save garment.");

      setGarments((prev) => [data.garment, ...prev]);
      setGarmentName("");
      setGarmentSize("");
      setGarmentColor("");
      setGarmentFabric("");
      setGarmentUrl("");
      setFrontFile(null);
      setBackFile(null);
      say("Added to your closet.");
    } catch (err) {
      setGarmentError(err instanceof Error ? err.message : "Could not save garment.");
    } finally {
      setSavingGarment(false);
    }
  }

  async function removeGarment(id: number) {
    const res = await fetch(`/api/wardrobe/garments/${id}`, { method: "DELETE" });
    if (res.ok) {
      setGarments((prev) => prev.filter((g) => g.id !== id));
      say("Garment removed.");
    }
  }

  async function importFromJar(goal: ImportableJarGoal) {
    setImportingJarId(goal.client_id);
    try {
      const res = await fetch("/api/wardrobe/garments/import-jar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jarGoalClientId: goal.client_id,
          category: "top",
          fitType: "regular",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not import Jar item.");
      setGarments((prev) => [data.garment, ...prev]);
      setJarGoals((prev) => prev.filter((g) => g.client_id !== goal.client_id));
      say(`Imported "${goal.name}" into your closet.`);
    } catch (err) {
      say(err instanceof Error ? err.message : "Could not import Jar item.");
    } finally {
      setImportingJarId(null);
    }
  }

  const filteredGarments = useMemo(
    () => (categoryFilter === "all" ? garments : garments.filter((g) => g.category === categoryFilter)),
    [garments, categoryFilter],
  );

  const importedJarIds = useMemo(
    () => new Set(garments.map((g) => g.jar_goal_client_id).filter(Boolean)),
    [garments],
  );

  const unimportedJarGoals = useMemo(
    () => jarGoals.filter((g) => !importedJarIds.has(g.client_id)),
    [jarGoals, importedJarIds],
  );

  return (
    <div className="wardrobe-page">
      <div className="wardrobe-topbar">
        <PageHeader
          title="Wardrobe"
          description="Your private 3D Twin and real closet — built on free cloud CUDA GPUs with zero load on your laptop."
        />
        <SegmentedControl<TabId>
          label="Wardrobe sections"
          value={tab}
          onChange={setTab}
          options={[
            { value: "twin", label: "3D Twin" },
            { value: "closet", label: "Closet", count: garments.length },
            { value: "fitting", label: "Fitting Room" },
          ]}
        />
      </div>

      {!schemaReady && (
        <div className="wardrobe-error">
          Wardrobe database tables are not created yet. Run <code>npm run init-db</code> inside{" "}
          <code>web/</code> to apply the new <code>wardrobe_*</code> schema.
        </div>
      )}

      {storageMode === "unconfigured" && (
        <div className="wardrobe-error">
          Private storage is not configured in production. Create a private Vercel Blob store and set{" "}
          <code>WARDROBE_BLOB_READ_WRITE_TOKEN</code> so body captures and 3D models never touch public
          storage.
        </div>
      )}

      {storageMode === "local-dev" && (
        <div className="wardrobe-notice">
          Running in <strong>local dev storage</strong> (<code>web/.wardrobe-local/</code>). In production,
          attach a private Vercel Blob store via <code>WARDROBE_BLOB_READ_WRITE_TOKEN</code>.
        </div>
      )}

      {tab === "twin" && (
        <div className="wardrobe-studio-grid">
          <div className="wardrobe-stack">
            <SplatViewport
              assetUrl={
                !localPreviewFile && activeAvatar?.splat_path
                  ? assetUrlForPath(activeAvatar.splat_path)
                  : null
              }
              assetHint={activeAvatar?.splat_path ?? null}
              localFile={localPreviewFile}
              heightCm={profile?.height_cm ?? null}
              onOpenLocalFile={() => localPreviewInputRef.current?.click()}
            />

            <input
              ref={localPreviewInputRef}
              type="file"
              accept=".spz,.splat,.ply"
              style={{ display: "none" }}
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                if (f) {
                  setLocalPreviewFile(f);
                  say(`Previewing local file: ${f.name}`);
                }
              }}
            />

            {(activeAvatar || localPreviewFile) && (
              <div className="wardrobe-row-between">
                <div className="wardrobe-inline-actions">
                  <Button variant="secondary" onClick={() => localPreviewInputRef.current?.click()}>
                    Preview local .spz / .ply
                  </Button>
                  {localPreviewFile && (
                    <Button variant="ghost" onClick={() => setLocalPreviewFile(null)}>
                      Clear local preview
                    </Button>
                  )}
                </div>
                {activeAvatar && (
                  <span className="text-meta">
                    Active: <strong>{activeAvatar.label}</strong>
                  </span>
                )}
              </div>
            )}

            {avatars.length > 0 && (
              <section className="wardrobe-card">
                <h2 className="text-section-heading">Saved 3D Twins</h2>
                {avatars.map((av) => {
                  const isActive = activeAvatar?.id === av.id;
                  return (
                    <div
                      key={av.id}
                      className={`wardrobe-avatar-item${isActive ? " is-active" : ""}`}
                    >
                      <div>
                        <div className="wardrobe-inline-actions">
                          <strong>{av.label}</strong>
                          <span
                            className={`wardrobe-status-pill${
                              av.status === "ready"
                                ? " is-ready"
                                : av.status === "failed"
                                  ? " is-failed"
                                  : ""
                            }`}
                          >
                            {av.status}
                          </span>
                        </div>
                        {av.error_message && <p className="field-error">{av.error_message}</p>}
                        <p className="text-meta">
                          {av.raw_video_path
                            ? "Raw 360° video queued — auto-deleted once 3D Twin finishes"
                            : av.splat_path
                              ? "Private .spz 3D Gaussian Splat ready"
                              : "Preparing"}
                        </p>
                      </div>
                      <div className="wardrobe-inline-actions">
                        {av.status === "ready" && !isActive && (
                          <Button variant="secondary" onClick={() => selectActiveAvatar(av.id)}>
                            View
                          </Button>
                        )}
                        {av.status !== "ready" && av.raw_video_path && (
                          <Button
                            variant="secondary"
                            onClick={() => retryAvatarBuild(av.id)}
                            disabled={retryingAvatarId === av.id}
                          >
                            {retryingAvatarId === av.id ? "Re-queuing…" : "Retry Build"}
                          </Button>
                        )}
                        <Button variant="danger-ghost" onClick={() => removeAvatar(av.id)}>
                          Delete
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </section>
            )}
          </div>

          <div className="wardrobe-stack">
            <section className="wardrobe-card">
              <h2 className="text-section-heading">1. Capture & Build 3D Twin</h2>
              <ol className="wardrobe-checklist">
                <li>Wear fitted clothes (t-shirt + fitted pants/shorts) in even, shadow-free light.</li>
                <li>Stand in a relaxed A-pose (arms slightly away from torso, feet shoulder-width).</li>
                <li>Have someone walk slowly 360° around you for 30–45s (mid-body pass + head/upper pass).</li>
                <li>Raw video is automatically purged once your private 3D Twin is built.</li>
              </ol>

              <form onSubmit={submitAvatarCapture} className="wardrobe-stack">
                <div>
                  <label htmlFor="avatar-label">Twin name</label>
                  <input
                    id="avatar-label"
                    value={avatarLabel}
                    onChange={(e) => setAvatarLabel(e.target.value)}
                    placeholder="My 3D Twin"
                    maxLength={80}
                  />
                </div>

                <div>
                  <label htmlFor="avatar-file">360° video (.mp4/.mov/.webm) or ready .spz/.ply</label>
                  <input
                    id="avatar-file"
                    type="file"
                    accept="video/mp4,video/quicktime,video/webm,.spz,.splat,.ply"
                    onChange={onCaptureFilePicked}
                  />
                </div>

                {uploadingAvatar && (
                  <div>
                    <div className="wardrobe-progress-track">
                      <div className="wardrobe-progress-fill" style={{ width: `${uploadPct}%` }} />
                    </div>
                    <p className="field-hint">Uploading privately… {uploadPct}%</p>
                  </div>
                )}

                {avatarError && <p className="field-error">{avatarError}</p>}

                <Button type="submit" variant="primary" disabled={uploadingAvatar || !schemaReady}>
                  {uploadingAvatar
                    ? "Uploading…"
                    : captureKind === "splat"
                      ? "Save Ready 3D Twin"
                      : "Upload 360° Video & Queue Build"}
                </Button>
              </form>

              {activeJobs.length > 0 && (
                <div className="wardrobe-stack">
                  <p className="text-label">Active GPU Jobs</p>
                  {activeJobs.map((job) => (
                    <div key={job.id} className="wardrobe-notice">
                      <div className="wardrobe-row-between">
                        <strong>
                          Job #{job.id} · {job.stage_label}
                        </strong>
                        <span>{job.progress_pct}%</span>
                      </div>
                      <div className="wardrobe-progress-track" style={{ marginTop: 8 }}>
                        <div
                          className="wardrobe-progress-fill"
                          style={{ width: `${job.progress_pct}%` }}
                        />
                      </div>
                      <div className="wardrobe-row-between" style={{ marginTop: 8 }}>
                        <span className="text-meta">Status: {job.status}</span>
                        <Button variant="ghost" onClick={() => cancelJob(job.id)}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="wardrobe-card">
              <h2 className="text-section-heading">2. Free Cloud GPU Worker (Colab / Kaggle)</h2>
              <p className="text-description">
                Your Mac stays idle. Open <code>scripts/wardrobe-worker/anchor_gpu_worker.ipynb</code>{" "}
                on free Google Colab (T4) or Kaggle (2×T4), paste a worker token below, and run it to
                process queued builds.
              </p>

              <div className="wardrobe-form-grid">
                <div>
                  <label htmlFor="worker-label">Worker label</label>
                  <input
                    id="worker-label"
                    value={tokenLabel}
                    onChange={(e) => setTokenLabel(e.target.value)}
                    placeholder="Colab T4 Worker"
                  />
                </div>
                <div style={{ display: "flex", alignItems: "flex-end" }}>
                  <Button
                    type="button"
                    variant="secondary"
                    block
                    onClick={createToken}
                    disabled={creatingToken || !schemaReady}
                  >
                    {creatingToken ? "Generating…" : "Generate Token"}
                  </Button>
                </div>
              </div>

              {newPlainToken && (
                <div className="wardrobe-token-box">
                  <div className="wardrobe-row-between">
                    <span>Copy now (shown once):</span>
                    <Button type="button" variant="secondary" onClick={copyPlainToken}>
                      {copiedToken ? "Copied!" : "Copy"}
                    </Button>
                  </div>
                  <strong>{newPlainToken}</strong>
                </div>
              )}

              {tokens.length > 0 && (
                <div className="wardrobe-stack">
                  {tokens.map((t) => (
                    <div key={t.id} className="wardrobe-row-between">
                      <span className="text-meta">
                        <strong>{t.label}</strong> · <code>{t.token_prefix}…</code>
                      </span>
                      <Button variant="danger-ghost" onClick={() => revokeToken(t.id)}>
                        Revoke
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="wardrobe-card">
              <h2 className="text-section-heading">3. Real Body Measurements</h2>
              <p className="text-description">
                Scales your 3D Twin to your real height and guides clothing fit proportions.
              </p>
              <form onSubmit={saveMeasurements} className="wardrobe-stack">
                <div className="wardrobe-form-grid">
                  <div>
                    <label htmlFor="m-height">Height (cm)</label>
                    <input
                      id="m-height"
                      type="number"
                      step="0.1"
                      value={heightCm}
                      onChange={(e) => setHeightCm(e.target.value)}
                      placeholder="178"
                    />
                  </div>
                  <div>
                    <label htmlFor="m-chest">Chest (cm)</label>
                    <input
                      id="m-chest"
                      type="number"
                      step="0.1"
                      value={chestCm}
                      onChange={(e) => setChestCm(e.target.value)}
                      placeholder="98"
                    />
                  </div>
                  <div>
                    <label htmlFor="m-waist">Waist (cm)</label>
                    <input
                      id="m-waist"
                      type="number"
                      step="0.1"
                      value={waistCm}
                      onChange={(e) => setWaistCm(e.target.value)}
                      placeholder="80"
                    />
                  </div>
                  <div>
                    <label htmlFor="m-hips">Hips (cm)</label>
                    <input
                      id="m-hips"
                      type="number"
                      step="0.1"
                      value={hipsCm}
                      onChange={(e) => setHipsCm(e.target.value)}
                      placeholder="96"
                    />
                  </div>
                  <div>
                    <label htmlFor="m-shoulder">Shoulders (cm)</label>
                    <input
                      id="m-shoulder"
                      type="number"
                      step="0.1"
                      value={shoulderCm}
                      onChange={(e) => setShoulderCm(e.target.value)}
                      placeholder="46"
                    />
                  </div>
                  <div>
                    <label htmlFor="m-inseam">Inseam (cm)</label>
                    <input
                      id="m-inseam"
                      type="number"
                      step="0.1"
                      value={inseamCm}
                      onChange={(e) => setInseamCm(e.target.value)}
                      placeholder="81"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="m-fit">Preferred Fit</label>
                  <select
                    id="m-fit"
                    className="wardrobe-select"
                    value={preferredFit}
                    onChange={(e) => setPreferredFit(e.target.value as FitType)}
                  >
                    {FIT_TYPES.map((f) => (
                      <option key={f} value={f}>
                        {FIT_LABELS[f]}
                      </option>
                    ))}
                  </select>
                </div>

                <Button type="submit" variant="secondary" disabled={savingProfile || !schemaReady}>
                  {savingProfile ? "Saving…" : "Save Measurements"}
                </Button>
              </form>
            </section>
          </div>
        </div>
      )}

      {tab === "closet" && (
        <div className="wardrobe-studio-grid">
          <div className="wardrobe-stack">
            <div className="wardrobe-row-between">
              <div className="wardrobe-pill-row" role="group" aria-label="Filter closet">
                <button
                  type="button"
                  className="wardrobe-preset-btn"
                  aria-pressed={categoryFilter === "all"}
                  onClick={() => setCategoryFilter("all")}
                >
                  All ({garments.length})
                </button>
                {GARMENT_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className="wardrobe-preset-btn"
                    aria-pressed={categoryFilter === cat}
                    onClick={() => setCategoryFilter(cat)}
                  >
                    {CATEGORY_LABELS[cat]}
                  </button>
                ))}
              </div>
            </div>

            {filteredGarments.length === 0 ? (
              <div className="wardrobe-card">
                <p className="text-body">
                  No garments in this view yet. Add photos of your clothes on the right or import items
                  from the Jar.
                </p>
              </div>
            ) : (
              <div className="wardrobe-closet-grid">
                {filteredGarments.map((g) => (
                  <article key={g.id} className="wardrobe-garment-card">
                    <div className="wardrobe-garment-thumb">
                      <img src={assetUrlForPath(g.front_path)} alt={g.name} loading="lazy" />
                      {g.back_path && <span className="wardrobe-back-badge">Front + Back</span>}
                    </div>
                    <div className="wardrobe-garment-body">
                      <div className="wardrobe-row-between">
                        <strong>{g.name}</strong>
                        <span className="wardrobe-status-pill">{CATEGORY_LABELS[g.category]}</span>
                      </div>
                      <p className="text-meta">
                        {FIT_LABELS[g.fit_type]} fit
                        {g.size_label ? ` · Size ${g.size_label}` : ""}
                        {g.color_note ? ` · ${g.color_note}` : ""}
                      </p>
                      {g.fabric_note && <p className="text-meta">{g.fabric_note}</p>}
                      <div className="wardrobe-row-between" style={{ marginTop: "auto" }}>
                        {g.source_url ? (
                          <a
                            href={g.source_url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-meta"
                          >
                            Shop link ↗
                          </a>
                        ) : (
                          <span />
                        )}
                        <Button variant="danger-ghost" onClick={() => removeGarment(g.id)}>
                          Remove
                        </Button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>

          <div className="wardrobe-stack">
            <section className="wardrobe-card">
              <h2 className="text-section-heading">Add Garment</h2>
              <form onSubmit={addGarment} className="wardrobe-stack">
                <div>
                  <label htmlFor="g-name">Garment name</label>
                  <input
                    id="g-name"
                    value={garmentName}
                    onChange={(e) => setGarmentName(e.target.value)}
                    placeholder="Navy Wool Overshirt"
                    required
                  />
                </div>

                <div className="wardrobe-form-grid">
                  <div>
                    <label htmlFor="g-cat">Category</label>
                    <select
                      id="g-cat"
                      className="wardrobe-select"
                      value={garmentCat}
                      onChange={(e) => setGarmentCat(e.target.value as GarmentCategory)}
                    >
                      {GARMENT_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {CATEGORY_LABELS[c]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="g-fit">Cut / Fit</label>
                    <select
                      id="g-fit"
                      className="wardrobe-select"
                      value={garmentFit}
                      onChange={(e) => setGarmentFit(e.target.value as FitType)}
                    >
                      {FIT_TYPES.map((f) => (
                        <option key={f} value={f}>
                          {FIT_LABELS[f]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="wardrobe-form-grid">
                  <div>
                    <label htmlFor="g-size">Size</label>
                    <input
                      id="g-size"
                      value={garmentSize}
                      onChange={(e) => setGarmentSize(e.target.value)}
                      placeholder="M / 32"
                    />
                  </div>
                  <div>
                    <label htmlFor="g-color">Color</label>
                    <input
                      id="g-color"
                      value={garmentColor}
                      onChange={(e) => setGarmentColor(e.target.value)}
                      placeholder="Charcoal"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="g-fabric">Fabric / drape note</label>
                  <input
                    id="g-fabric"
                    value={garmentFabric}
                    onChange={(e) => setGarmentFabric(e.target.value)}
                    placeholder="Heavyweight 400gsm cotton"
                  />
                </div>

                <div>
                  <label htmlFor="g-url">Shop link (optional)</label>
                  <input
                    id="g-url"
                    type="url"
                    value={garmentUrl}
                    onChange={(e) => setGarmentUrl(e.target.value)}
                    placeholder="https://..."
                  />
                </div>

                <div>
                  <label htmlFor="g-front">Front photo (required)</label>
                  <input
                    id="g-front"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => setFrontFile(e.target.files?.[0] ?? null)}
                  />
                </div>

                <div>
                  <label htmlFor="g-back">Back photo (optional — sharpens 360° back view)</label>
                  <input
                    id="g-back"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => setBackFile(e.target.files?.[0] ?? null)}
                  />
                </div>

                {garmentError && <p className="field-error">{garmentError}</p>}

                <Button type="submit" variant="primary" disabled={savingGarment || !schemaReady}>
                  {savingGarment ? "Uploading…" : "Save to Closet"}
                </Button>
              </form>
            </section>

            {unimportedJarGoals.length > 0 && (
              <section className="wardrobe-card">
                <h2 className="text-section-heading">Import from the Jar</h2>
                <p className="text-description">
                  Pull saved items from Money → the Jar straight into your Closet so you can try them
                  on before claiming.
                </p>
                <div className="wardrobe-jar-list">
                  {unimportedJarGoals.map((goal) => (
                    <div key={goal.client_id} className="wardrobe-jar-row">
                      <img src={goal.photo_url} alt={goal.name} className="wardrobe-jar-thumb" />
                      <div style={{ flex: 1 }}>
                        <strong>{goal.name}</strong>
                        <p className="text-meta">Jar Slot {goal.slot}</p>
                      </div>
                      <Button
                        variant="secondary"
                        onClick={() => importFromJar(goal)}
                        disabled={importingJarId === goal.client_id}
                      >
                        {importingJarId === goal.client_id ? "Importing…" : "Import"}
                      </Button>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      )}

      {tab === "fitting" && (
        <div className="wardrobe-card">
          <h2 className="text-section-heading">Fitting Room Roadmap (Milestones 2 & 3)</h2>
          <p className="text-body">
            Milestone 1 establishes your private 3D Twin, body measurements, Closet, and free GPU
            worker pipeline. Once your Base Twin and clothes are ready below, Milestone 2 wires up
            multi-layer <strong>FASHN VTON v1.5</strong> quick previews and Milestone 3 bakes full
            360° spinnable dressed <code>.spz</code> outfits.
          </p>
          <ul className="wardrobe-checklist">
            <li>
              <strong>Base 3D Twin:</strong>{" "}
              {activeAvatar ? `Ready (${activeAvatar.label})` : "Pending — build or upload on the 3D Twin tab"}
            </li>
            <li>
              <strong>Body Measurements:</strong>{" "}
              {profile?.height_cm ? `Saved (${profile.height_cm} cm, ${profile.preferred_fit} fit)` : "Pending — fill out measurements on the 3D Twin tab"}
            </li>
            <li>
              <strong>Closet Garments:</strong> {garments.length} saved
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}

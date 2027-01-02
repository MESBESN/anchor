// Pure types and validation helpers for Anchor Wardrobe.
// Zero DB or filesystem imports so CLI checks (scripts/check-wardrobe.mjs)
// and client components can share the exact same domain rules.

export const GARMENT_CATEGORIES = ["top", "bottom", "outerwear", "one_piece", "shoes"] as const;
export type GarmentCategory = (typeof GARMENT_CATEGORIES)[number];

export const FIT_TYPES = ["slim", "regular", "oversized"] as const;
export type FitType = (typeof FIT_TYPES)[number];

export const AVATAR_STATUSES = ["uploading", "queued", "processing", "ready", "failed"] as const;
export type AvatarStatus = (typeof AVATAR_STATUSES)[number];

export const JOB_TYPES = ["build_avatar", "tryon_preview", "bake_outfit_3d"] as const;
export type JobType = (typeof JOB_TYPES)[number];

export const JOB_STATUSES = ["queued", "claimed", "running", "done", "failed", "cancelled"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export type WardrobeStorageMode = "vercel-private" | "local-dev" | "unconfigured";

export type WardrobeProfile = {
  user_id: number;
  height_cm: number | null;
  chest_cm: number | null;
  waist_cm: number | null;
  hips_cm: number | null;
  shoulder_cm: number | null;
  inseam_cm: number | null;
  preferred_fit: FitType;
  active_avatar_id: number | null;
  updated_at: string;
};

export type WardrobeAvatar = {
  id: number;
  user_id: number;
  label: string;
  status: AvatarStatus;
  raw_video_path: string | null;
  splat_path: string | null;
  cameras_path: string | null;
  thumbnail_path: string | null;
  canonical_renders_json: Record<string, string>;
  height_scale_factor: number | null;
  error_message: string | null;
  /** Rigged mesh twin (Wardrobe research Phase 1); null until built. */
  twin_glb_path?: string | null;
  created_at: string;
  updated_at: string;
};

export type WardrobeGarment = {
  id: number;
  user_id: number;
  name: string;
  category: GarmentCategory;
  front_path: string;
  back_path: string | null;
  cutout_front_path: string | null;
  size_label: string | null;
  fit_type: FitType;
  color_note: string | null;
  fabric_note: string | null;
  source_url: string | null;
  jar_goal_client_id: string | null;
  /** 3D garment skinned to the twin's skeleton, and its short try-on preview; null until built. */
  glb_path?: string | null;
  preview_path?: string | null;
  created_at: string;
  updated_at: string;
};

export type WardrobeOutfit = {
  id: number;
  user_id: number;
  name: string;
  avatar_id: number | null;
  garment_ids_json: number[];
  fit_overrides_json: Record<string, FitType>;
  preview_renders_json: Record<string, string>;
  baked_splat_path: string | null;
  status: string;
  created_at: string;
  updated_at: string;
};

export type WardrobeJob = {
  id: number;
  user_id: number;
  job_type: JobType;
  target_id: number;
  status: JobStatus;
  progress_pct: number;
  stage_label: string;
  payload_json: Record<string, unknown>;
  result_json: Record<string, unknown>;
  error_message: string | null;
  heartbeat_at: string | null;
  /** How many times a worker has claimed this job. */
  attempts?: number;
  created_at: string;
  updated_at: string;
};

export type WardrobeWorkerTokenSummary = {
  id: number;
  label: string;
  token_prefix: string;
  last_used_at: string | null;
  revoked_at: string | null;
  expires_at: string;
  created_at: string;
};

export type ProfileInput = {
  heightCm: number | null;
  chestCm: number | null;
  waistCm: number | null;
  hipsCm: number | null;
  shoulderCm: number | null;
  inseamCm: number | null;
  preferredFit: FitType;
};

export type GarmentInput = {
  name: string;
  category: GarmentCategory;
  frontPath: string;
  backPath: string | null;
  sizeLabel: string | null;
  fitType: FitType;
  colorNote: string | null;
  fabricNote: string | null;
  sourceUrl: string | null;
  jarGoalClientId: string | null;
};

export function isGarmentCategory(v: unknown): v is GarmentCategory {
  return typeof v === "string" && (GARMENT_CATEGORIES as readonly string[]).includes(v);
}

export function isFitType(v: unknown): v is FitType {
  return typeof v === "string" && (FIT_TYPES as readonly string[]).includes(v);
}

export function isJobStatus(v: unknown): v is JobStatus {
  return typeof v === "string" && (JOB_STATUSES as readonly string[]).includes(v);
}

function readMeasurement(v: unknown, min: number, max: number): number | null | undefined {
  if (v === undefined || v === null || v === "") return null;
  const num = typeof v === "number" ? v : typeof v === "string" ? Number(v.trim()) : NaN;
  if (!Number.isFinite(num) || num < min || num > max) return undefined;
  return Math.round(num * 10) / 10;
}

export function readProfileInput(raw: Record<string, unknown>): ProfileInput | null {
  const heightCm = readMeasurement(raw.heightCm ?? raw.height_cm, 100, 240);
  const chestCm = readMeasurement(raw.chestCm ?? raw.chest_cm, 40, 200);
  const waistCm = readMeasurement(raw.waistCm ?? raw.waist_cm, 35, 200);
  const hipsCm = readMeasurement(raw.hipsCm ?? raw.hips_cm, 40, 200);
  const shoulderCm = readMeasurement(raw.shoulderCm ?? raw.shoulder_cm, 25, 90);
  const inseamCm = readMeasurement(raw.inseamCm ?? raw.inseam_cm, 40, 120);
  const fitRaw = raw.preferredFit ?? raw.preferred_fit ?? "regular";
  if (
    heightCm === undefined ||
    chestCm === undefined ||
    waistCm === undefined ||
    hipsCm === undefined ||
    shoulderCm === undefined ||
    inseamCm === undefined ||
    !isFitType(fitRaw)
  ) {
    return null;
  }
  return {
    heightCm,
    chestCm,
    waistCm,
    hipsCm,
    shoulderCm,
    inseamCm,
    preferredFit: fitRaw,
  };
}

export function readSafeHttpUrl(v: unknown): string | null | undefined {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string" || v.length > 2000) return undefined;
  try {
    const parsed = new URL(v.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

function readShortText(v: unknown, maxLen: number): string | null | undefined {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string") return undefined;
  const trimmed = v.trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLen) return undefined;
  return trimmed;
}

/**
 * Strict ownership & traversal guard for private Wardrobe storage paths.
 * Every private asset lives under `wardrobe/<userId>/...`.
 */
export function isOwnedWardrobePath(userId: number, pathname: unknown): pathname is string {
  if (!Number.isInteger(userId) || userId <= 0) return false;
  if (typeof pathname !== "string" || pathname.length === 0 || pathname.length > 512) return false;
  if (pathname.includes("\0") || pathname.includes("\\") || pathname.includes("..")) return false;
  if (!/^[a-zA-Z0-9._/-]+$/.test(pathname)) return false;
  const prefix = `wardrobe/${userId}/`;
  if (!pathname.startsWith(prefix)) return false;
  const rest = pathname.slice(prefix.length);
  if (!rest || rest.startsWith("/") || rest.includes("//")) return false;
  return true;
}

export function readGarmentInput(raw: Record<string, unknown>, userId: number): GarmentInput | null {
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!name || name.length > 120) return null;

  const category = raw.category;
  if (!isGarmentCategory(category)) return null;

  const frontPath = raw.frontPath ?? raw.front_path;
  if (!isOwnedWardrobePath(userId, frontPath)) return null;

  const backRaw = raw.backPath ?? raw.back_path;
  let backPath: string | null = null;
  if (backRaw !== undefined && backRaw !== null && backRaw !== "") {
    if (!isOwnedWardrobePath(userId, backRaw)) return null;
    backPath = backRaw;
  }

  const fitRaw = raw.fitType ?? raw.fit_type ?? "regular";
  if (!isFitType(fitRaw)) return null;

  const sizeLabel = readShortText(raw.sizeLabel ?? raw.size_label, 32);
  const colorNote = readShortText(raw.colorNote ?? raw.color_note, 60);
  const fabricNote = readShortText(raw.fabricNote ?? raw.fabric_note, 120);
  const sourceUrl = readSafeHttpUrl(raw.sourceUrl ?? raw.source_url);
  const jarGoalClientId = readShortText(raw.jarGoalClientId ?? raw.jar_goal_client_id, 80);

  if (
    sizeLabel === undefined ||
    colorNote === undefined ||
    fabricNote === undefined ||
    sourceUrl === undefined ||
    jarGoalClientId === undefined
  ) {
    return null;
  }

  return {
    name,
    category,
    frontPath,
    backPath,
    sizeLabel,
    fitType: fitRaw,
    colorNote,
    fabricNote,
    sourceUrl,
    jarGoalClientId,
  };
}

const LAYER_ORDER: Record<GarmentCategory, number> = {
  bottom: 0,
  one_piece: 1,
  top: 2,
  outerwear: 3,
  shoes: 4,
};

/** Deterministic dressing order for Milestone 2/3 multi-item virtual try-on. */
export function sortGarmentsForLayering<T extends { category: GarmentCategory; id?: number }>(
  garments: readonly T[],
): T[] {
  return [...garments].sort((a, b) => {
    const diff = LAYER_ORDER[a.category] - LAYER_ORDER[b.category];
    if (diff !== 0) return diff;
    return (a.id ?? 0) - (b.id ?? 0);
  });
}

const MIME_BY_EXT: Record<string, string> = {
  spz: "application/octet-stream",
  splat: "application/octet-stream",
  ply: "application/octet-stream",
  json: "application/json; charset=utf-8",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  glb: "model/gltf-binary",
};

export function inferContentType(pathname: string): string {
  const clean = pathname.split("?")[0] ?? pathname;
  const idx = clean.lastIndexOf(".");
  if (idx < 0) return "application/octet-stream";
  const ext = clean.slice(idx + 1).toLowerCase();
  return MIME_BY_EXT[ext] ?? "application/octet-stream";
}

const ALLOWED_TRANSITIONS: Record<JobStatus, readonly JobStatus[]> = {
  queued: ["claimed", "running", "done", "failed", "cancelled"],
  claimed: ["claimed", "running", "done", "failed", "cancelled"],
  running: ["running", "done", "failed", "cancelled"],
  done: [],
  failed: [],
  cancelled: [],
};

export function isValidJobTransition(from: JobStatus, to: JobStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function assetUrlForPath(pathname: string): string {
  return `/api/wardrobe/asset?path=${encodeURIComponent(pathname)}`;
}

// ---- Worker artifacts ---------------------------------------------------------

const MB = 1024 * 1024;

/**
 * What a GPU worker may upload, and how big each kind may be. Splats and point
 * clouds are big; a compressed GLB twin or garment is well under 1 MB, so 40 MB
 * leaves room for an uncompressed debug export; preview clips are a few seconds.
 */
export const WORKER_UPLOAD_LIMITS: Readonly<Record<string, number>> = {
  spz: 80 * MB,
  splat: 80 * MB,
  ply: 80 * MB,
  glb: 40 * MB,
  mp4: 25 * MB,
  webm: 25 * MB,
  json: 5 * MB,
  png: 15 * MB,
  jpg: 15 * MB,
  jpeg: 15 * MB,
  webp: 15 * MB,
};

export const MAX_WORKER_UPLOAD_BYTES = Math.max(...Object.values(WORKER_UPLOAD_LIMITS));

export function fileExtension(name: string): string {
  const idx = name.lastIndexOf(".");
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : "";
}

/** Byte limit for a worker artifact with this file name, or null when the type is not allowed. */
export function workerUploadLimit(name: string): number | null {
  return WORKER_UPLOAD_LIMITS[fileExtension(name)] ?? null;
}

/** Storage folder for a job's outputs: wardrobe/<uid>/<folder>/job-<id>-... */
export function workerArtifactFolder(jobType: string): "avatars" | "garments" | "outfits" {
  if (jobType === "build_garment") return "garments";
  if (jobType === "bake_outfit_3d" || jobType === "tryon_preview") return "outfits";
  return "avatars";
}

// ---- Stale jobs -----------------------------------------------------------------

/** A claimed/running job with no heartbeat for this long is treated as abandoned (Colab disconnected). */
export const STALE_JOB_MINUTES = 10;
/** A job is handed to a worker at most this many times; after that an abandoned job fails. */
export const MAX_JOB_ATTEMPTS = 3;

export function staleJobAction(attempts: number): "requeue" | "fail" {
  return attempts >= MAX_JOB_ATTEMPTS ? "fail" : "requeue";
}

export function isJobStale(
  job: { status: JobStatus; heartbeat_at: string | null; updated_at: string },
  now: Date = new Date(),
): boolean {
  if (job.status !== "claimed" && job.status !== "running") return false;
  const last = Date.parse(job.heartbeat_at ?? job.updated_at);
  return Number.isFinite(last) && now.getTime() - last > STALE_JOB_MINUTES * 60 * 1000;
}

// ---- Account deletion -------------------------------------------------------------

/** Every string anywhere inside `value` (JSON from a column) that is one of this user's wardrobe paths. */
export function collectOwnedWardrobePaths(userId: number, value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") {
    if (isOwnedWardrobePath(userId, value)) out.push(value);
  } else if (Array.isArray(value)) {
    for (const v of value) collectOwnedWardrobePaths(userId, v, out);
  } else if (value && typeof value === "object") {
    for (const v of Object.values(value)) collectOwnedWardrobePaths(userId, v, out);
  }
  return out;
}


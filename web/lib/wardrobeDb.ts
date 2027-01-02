import { createHash, randomBytes } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import {
  collectOwnedWardrobePaths,
  MAX_JOB_ATTEMPTS,
  STALE_JOB_MINUTES,
} from "@/lib/wardrobeCore";
import type {
  AvatarStatus,
  FitType,
  GarmentInput,
  JobStatus,
  JobType,
  ProfileInput,
  WardrobeAvatar,
  WardrobeGarment,
  WardrobeJob,
  WardrobeProfile,
  WardrobeWorkerTokenSummary,
} from "@/lib/wardrobeCore";

const connectionString =
  process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? process.env.DATABASE_URL_UNPOOLED;

if (!connectionString) {
  throw new Error("DATABASE_URL (or POSTGRES_URL) is not set");
}

const sql = neon(connectionString, { fetchOptions: { cache: "no-store" } });

function toNum(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function toRecord<T = unknown>(v: unknown): Record<string, T> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  return v as Record<string, T>;
}

function mapProfile(row: Record<string, unknown>): WardrobeProfile {
  return {
    user_id: Number(row.user_id),
    height_cm: toNum(row.height_cm),
    chest_cm: toNum(row.chest_cm),
    waist_cm: toNum(row.waist_cm),
    hips_cm: toNum(row.hips_cm),
    shoulder_cm: toNum(row.shoulder_cm),
    inseam_cm: toNum(row.inseam_cm),
    preferred_fit: (row.preferred_fit as FitType) || "regular",
    active_avatar_id: toNum(row.active_avatar_id),
    updated_at: String(row.updated_at),
  };
}

function mapAvatar(row: Record<string, unknown>): WardrobeAvatar {
  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    label: String(row.label),
    status: row.status as AvatarStatus,
    raw_video_path: (row.raw_video_path as string | null) ?? null,
    splat_path: (row.splat_path as string | null) ?? null,
    cameras_path: (row.cameras_path as string | null) ?? null,
    thumbnail_path: (row.thumbnail_path as string | null) ?? null,
    canonical_renders_json: toRecord<string>(row.canonical_renders_json),
    height_scale_factor: toNum(row.height_scale_factor),
    error_message: (row.error_message as string | null) ?? null,
    twin_glb_path: (row.twin_glb_path as string | null) ?? null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapGarment(row: Record<string, unknown>): WardrobeGarment {
  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    name: String(row.name),
    category: row.category as WardrobeGarment["category"],
    front_path: String(row.front_path),
    back_path: (row.back_path as string | null) ?? null,
    cutout_front_path: (row.cutout_front_path as string | null) ?? null,
    size_label: (row.size_label as string | null) ?? null,
    fit_type: (row.fit_type as FitType) || "regular",
    color_note: (row.color_note as string | null) ?? null,
    fabric_note: (row.fabric_note as string | null) ?? null,
    source_url: (row.source_url as string | null) ?? null,
    jar_goal_client_id: (row.jar_goal_client_id as string | null) ?? null,
    glb_path: (row.glb_path as string | null) ?? null,
    preview_path: (row.preview_path as string | null) ?? null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapJob(row: Record<string, unknown>): WardrobeJob {
  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    job_type: row.job_type as JobType,
    target_id: Number(row.target_id),
    status: row.status as JobStatus,
    progress_pct: Number(row.progress_pct ?? 0),
    stage_label: String(row.stage_label ?? ""),
    payload_json: toRecord(row.payload_json),
    result_json: toRecord(row.result_json),
    error_message: (row.error_message as string | null) ?? null,
    heartbeat_at: row.heartbeat_at ? String(row.heartbeat_at) : null,
    attempts: Number(row.attempts ?? 0),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

// ---- Schema Readiness -------------------------------------------------------

export async function isWardrobeSchemaReady(): Promise<boolean> {
  const [{ ready }] = await sql`
    SELECT (
      to_regclass('wardrobe_profiles') IS NOT NULL
      AND to_regclass('wardrobe_avatars') IS NOT NULL
      AND to_regclass('wardrobe_garments') IS NOT NULL
      AND to_regclass('wardrobe_jobs') IS NOT NULL
      AND to_regclass('wardrobe_worker_tokens') IS NOT NULL
    ) AS ready
  `;
  return Boolean(ready);
}

/**
 * Columns added after the first wardrobe release (additive only), applied from
 * code so the live site never depends on init-db having been re-run. Same
 * statements as schema.sql. IF EXISTS: an instance that never set up the
 * wardrobe simply skips them.
 */
let wardrobeExtraColumns: Promise<void> | null = null;

export function ensureWardrobeColumns(): Promise<void> {
  wardrobeExtraColumns ??= (async () => {
    await sql`ALTER TABLE IF EXISTS wardrobe_jobs ADD COLUMN IF NOT EXISTS attempts SMALLINT NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE IF EXISTS wardrobe_jobs ADD COLUMN IF NOT EXISTS uploaded_paths_json JSONB NOT NULL DEFAULT '[]'`;
    await sql`ALTER TABLE IF EXISTS wardrobe_avatars ADD COLUMN IF NOT EXISTS twin_glb_path TEXT`;
    await sql`ALTER TABLE IF EXISTS wardrobe_garments ADD COLUMN IF NOT EXISTS glb_path TEXT`;
    await sql`ALTER TABLE IF EXISTS wardrobe_garments ADD COLUMN IF NOT EXISTS preview_path TEXT`;
    await sql`ALTER TABLE IF EXISTS wardrobe_outfits ADD COLUMN IF NOT EXISTS baked_glb_path TEXT`;
  })().catch((e) => {
    wardrobeExtraColumns = null;
    throw e;
  });
  return wardrobeExtraColumns;
}

// ---- Profiles ---------------------------------------------------------------

export async function getWardrobeProfile(userId: number): Promise<WardrobeProfile | null> {
  const rows = await sql`SELECT * FROM wardrobe_profiles WHERE user_id = ${userId}`;
  return rows[0] ? mapProfile(rows[0] as Record<string, unknown>) : null;
}

export async function upsertWardrobeProfile(userId: number, input: ProfileInput): Promise<WardrobeProfile> {
  const rows = await sql`
    INSERT INTO wardrobe_profiles (
      user_id, height_cm, chest_cm, waist_cm, hips_cm, shoulder_cm, inseam_cm, preferred_fit, updated_at
    )
    VALUES (
      ${userId}, ${input.heightCm}, ${input.chestCm}, ${input.waistCm}, ${input.hipsCm},
      ${input.shoulderCm}, ${input.inseamCm}, ${input.preferredFit}, now()
    )
    ON CONFLICT (user_id) DO UPDATE SET
      height_cm = EXCLUDED.height_cm,
      chest_cm = EXCLUDED.chest_cm,
      waist_cm = EXCLUDED.waist_cm,
      hips_cm = EXCLUDED.hips_cm,
      shoulder_cm = EXCLUDED.shoulder_cm,
      inseam_cm = EXCLUDED.inseam_cm,
      preferred_fit = EXCLUDED.preferred_fit,
      updated_at = now()
    RETURNING *
  `;
  return mapProfile(rows[0] as Record<string, unknown>);
}

export async function setActiveAvatar(userId: number, avatarId: number | null): Promise<void> {
  await sql`
    INSERT INTO wardrobe_profiles (user_id, active_avatar_id, updated_at)
    VALUES (${userId}, ${avatarId}, now())
    ON CONFLICT (user_id) DO UPDATE SET
      active_avatar_id = EXCLUDED.active_avatar_id,
      updated_at = now()
  `;
}

// ---- Avatars ----------------------------------------------------------------

export async function listWardrobeAvatars(userId: number): Promise<WardrobeAvatar[]> {
  const rows = await sql`
    SELECT * FROM wardrobe_avatars WHERE user_id = ${userId} ORDER BY created_at DESC, id DESC
  `;
  return rows.map((r) => mapAvatar(r as Record<string, unknown>));
}

export async function getWardrobeAvatar(userId: number, id: number): Promise<WardrobeAvatar | null> {
  const rows = await sql`SELECT * FROM wardrobe_avatars WHERE user_id = ${userId} AND id = ${id}`;
  return rows[0] ? mapAvatar(rows[0] as Record<string, unknown>) : null;
}

export async function createWardrobeAvatar(params: {
  userId: number;
  label: string;
  status: AvatarStatus;
  rawVideoPath?: string | null;
  splatPath?: string | null;
}): Promise<WardrobeAvatar> {
  const rows = await sql`
    INSERT INTO wardrobe_avatars (user_id, label, status, raw_video_path, splat_path)
    VALUES (${params.userId}, ${params.label}, ${params.status}, ${params.rawVideoPath ?? null}, ${params.splatPath ?? null})
    RETURNING *
  `;
  return mapAvatar(rows[0] as Record<string, unknown>);
}

export async function updateWardrobeAvatar(
  userId: number,
  id: number,
  patch: {
    label?: string;
    status?: AvatarStatus;
    rawVideoPath?: string | null;
    splatPath?: string | null;
    camerasPath?: string | null;
    thumbnailPath?: string | null;
    canonicalRenders?: Record<string, string>;
    heightScaleFactor?: number | null;
    errorMessage?: string | null;
  },
): Promise<WardrobeAvatar | null> {
  const existing = await getWardrobeAvatar(userId, id);
  if (!existing) return null;

  const rows = await sql`
    UPDATE wardrobe_avatars
    SET label = ${patch.label !== undefined ? patch.label : existing.label},
        status = ${patch.status !== undefined ? patch.status : existing.status},
        raw_video_path = ${patch.rawVideoPath !== undefined ? patch.rawVideoPath : existing.raw_video_path},
        splat_path = ${patch.splatPath !== undefined ? patch.splatPath : existing.splat_path},
        cameras_path = ${patch.camerasPath !== undefined ? patch.camerasPath : existing.cameras_path},
        thumbnail_path = ${patch.thumbnailPath !== undefined ? patch.thumbnailPath : existing.thumbnail_path},
        canonical_renders_json = ${JSON.stringify(
          patch.canonicalRenders !== undefined ? patch.canonicalRenders : existing.canonical_renders_json,
        )}::jsonb,
        height_scale_factor = ${
          patch.heightScaleFactor !== undefined ? patch.heightScaleFactor : existing.height_scale_factor
        },
        error_message = ${patch.errorMessage !== undefined ? patch.errorMessage : existing.error_message},
        updated_at = now()
    WHERE user_id = ${userId} AND id = ${id}
    RETURNING *
  `;
  return rows[0] ? mapAvatar(rows[0] as Record<string, unknown>) : null;
}

export function avatarBlobPaths(avatar: WardrobeAvatar): string[] {
  const renders = Object.values(avatar.canonical_renders_json || {});
  return [
    avatar.raw_video_path,
    avatar.splat_path,
    avatar.cameras_path,
    avatar.thumbnail_path,
    avatar.twin_glb_path ?? null,
    ...renders,
  ].filter((p): p is string => Boolean(p));
}

export async function deleteWardrobeAvatar(userId: number, id: number): Promise<string[]> {
  await ensureWardrobeColumns();
  const existing = await getWardrobeAvatar(userId, id);
  if (!existing) return [];
  const paths = avatarBlobPaths(existing);
  await sql`DELETE FROM wardrobe_avatars WHERE user_id = ${userId} AND id = ${id}`;
  await sql`
    UPDATE wardrobe_profiles
    SET active_avatar_id = NULL, updated_at = now()
    WHERE user_id = ${userId} AND active_avatar_id = ${id}
  `;
  return paths;
}

// ---- Garments ---------------------------------------------------------------

export async function listWardrobeGarments(userId: number): Promise<WardrobeGarment[]> {
  const rows = await sql`
    SELECT * FROM wardrobe_garments WHERE user_id = ${userId} ORDER BY created_at DESC, id DESC
  `;
  return rows.map((r) => mapGarment(r as Record<string, unknown>));
}

export async function getWardrobeGarment(userId: number, id: number): Promise<WardrobeGarment | null> {
  const rows = await sql`SELECT * FROM wardrobe_garments WHERE user_id = ${userId} AND id = ${id}`;
  return rows[0] ? mapGarment(rows[0] as Record<string, unknown>) : null;
}

export async function createWardrobeGarment(userId: number, input: GarmentInput): Promise<WardrobeGarment> {
  const rows = await sql`
    INSERT INTO wardrobe_garments (
      user_id, name, category, front_path, back_path, size_label, fit_type,
      color_note, fabric_note, source_url, jar_goal_client_id
    )
    VALUES (
      ${userId}, ${input.name}, ${input.category}, ${input.frontPath}, ${input.backPath},
      ${input.sizeLabel}, ${input.fitType}, ${input.colorNote}, ${input.fabricNote},
      ${input.sourceUrl}, ${input.jarGoalClientId}
    )
    RETURNING *
  `;
  return mapGarment(rows[0] as Record<string, unknown>);
}

export async function updateWardrobeGarment(
  userId: number,
  id: number,
  patch: Partial<GarmentInput>,
): Promise<WardrobeGarment | null> {
  const existing = await getWardrobeGarment(userId, id);
  if (!existing) return null;
  const rows = await sql`
    UPDATE wardrobe_garments
    SET name = ${patch.name ?? existing.name},
        category = ${patch.category ?? existing.category},
        front_path = ${patch.frontPath ?? existing.front_path},
        back_path = ${patch.backPath !== undefined ? patch.backPath : existing.back_path},
        size_label = ${patch.sizeLabel !== undefined ? patch.sizeLabel : existing.size_label},
        fit_type = ${patch.fitType ?? existing.fit_type},
        color_note = ${patch.colorNote !== undefined ? patch.colorNote : existing.color_note},
        fabric_note = ${patch.fabricNote !== undefined ? patch.fabricNote : existing.fabric_note},
        source_url = ${patch.sourceUrl !== undefined ? patch.sourceUrl : existing.source_url},
        updated_at = now()
    WHERE user_id = ${userId} AND id = ${id}
    RETURNING *
  `;
  return rows[0] ? mapGarment(rows[0] as Record<string, unknown>) : null;
}

export async function deleteWardrobeGarment(userId: number, id: number): Promise<string[]> {
  await ensureWardrobeColumns();
  const existing = await getWardrobeGarment(userId, id);
  if (!existing) return [];
  const paths = [
    existing.front_path,
    existing.back_path,
    existing.cutout_front_path,
    existing.glb_path ?? null,
    existing.preview_path ?? null,
  ].filter(
    (p): p is string => Boolean(p),
  );
  await sql`DELETE FROM wardrobe_garments WHERE user_id = ${userId} AND id = ${id}`;
  return paths;
}

export type ImportableJarGoal = {
  client_id: string;
  slot: number;
  name: string;
  link: string | null;
  photo_url: string;
};

export async function listImportableJarGoals(userId: number): Promise<ImportableJarGoal[]> {
  const [{ jar }] = await sql`SELECT to_regclass('jar_goals') IS NOT NULL AS jar`;
  if (!jar) return [];
  const rows = await sql`
    SELECT client_id, slot, name, link, photo_url
    FROM jar_goals
    WHERE user_id = ${userId}
      AND deleted_at IS NULL
      AND retired_at IS NULL
      AND photo_url IS NOT NULL
    ORDER BY slot ASC
  `;
  return rows as ImportableJarGoal[];
}

export async function getJarGoalForImport(userId: number, clientId: string): Promise<ImportableJarGoal | null> {
  const [{ jar }] = await sql`SELECT to_regclass('jar_goals') IS NOT NULL AS jar`;
  if (!jar) return null;
  const rows = await sql`
    SELECT client_id, slot, name, link, photo_url
    FROM jar_goals
    WHERE user_id = ${userId} AND client_id = ${clientId} AND deleted_at IS NULL
    LIMIT 1
  `;
  const row = rows[0] as ImportableJarGoal | undefined;
  return row && row.photo_url ? row : null;
}

// ---- Jobs -------------------------------------------------------------------

export async function createWardrobeJob(params: {
  userId: number;
  jobType: JobType;
  targetId: number;
  stageLabel?: string;
  payload?: Record<string, unknown>;
}): Promise<WardrobeJob> {
  const rows = await sql`
    INSERT INTO wardrobe_jobs (user_id, job_type, target_id, status, progress_pct, stage_label, payload_json)
    VALUES (
      ${params.userId}, ${params.jobType}, ${params.targetId}, 'queued', 0,
      ${params.stageLabel ?? "Waiting for GPU worker"}, ${JSON.stringify(params.payload ?? {})}::jsonb
    )
    RETURNING *
  `;
  return mapJob(rows[0] as Record<string, unknown>);
}

export async function listWardrobeJobs(userId: number, limit = 20): Promise<WardrobeJob[]> {
  await sweepStaleWardrobeJobs(userId);
  const rows = await sql`
    SELECT * FROM wardrobe_jobs WHERE user_id = ${userId}
    ORDER BY created_at DESC, id DESC
    LIMIT ${limit}
  `;
  return rows.map((r) => mapJob(r as Record<string, unknown>));
}

export async function getWardrobeJob(userId: number, id: number): Promise<WardrobeJob | null> {
  const rows = await sql`SELECT * FROM wardrobe_jobs WHERE user_id = ${userId} AND id = ${id}`;
  return rows[0] ? mapJob(rows[0] as Record<string, unknown>) : null;
}

export async function cancelWardrobeJob(userId: number, id: number): Promise<WardrobeJob | null> {
  const rows = await sql`
    UPDATE wardrobe_jobs
    SET status = 'cancelled', stage_label = 'Cancelled', updated_at = now()
    WHERE user_id = ${userId} AND id = ${id} AND status IN ('queued', 'claimed', 'running')
    RETURNING *
  `;
  return rows[0] ? mapJob(rows[0] as Record<string, unknown>) : null;
}

export async function cancelActiveJobsForTarget(
  userId: number,
  jobType: JobType,
  targetId: number,
): Promise<void> {
  await sql`
    UPDATE wardrobe_jobs
    SET status = 'cancelled', stage_label = 'Superseded by retry', updated_at = now()
    WHERE user_id = ${userId}
      AND job_type = ${jobType}
      AND target_id = ${targetId}
      AND status IN ('queued', 'claimed', 'running')
  `;
}

/**
 * A Colab session that disconnects leaves its job claimed/running with a heartbeat
 * that stops moving. Such a job goes back to the queue, or fails once it has been
 * handed out MAX_JOB_ATTEMPTS times (its avatar is marked failed too). Runs before
 * every claim and whenever the jobs list is read, so the page never shows a job
 * "running" on a worker that is long gone.
 */
export async function sweepStaleWardrobeJobs(userId: number): Promise<void> {
  await ensureWardrobeColumns();
  const failed = await sql`
    UPDATE wardrobe_jobs
    SET status = 'failed',
        stage_label = 'GPU worker stopped responding',
        error_message = ${`The GPU worker stopped responding ${MAX_JOB_ATTEMPTS} times. Retry when a worker is running.`},
        updated_at = now()
    WHERE user_id = ${userId}
      AND status IN ('claimed', 'running')
      AND COALESCE(heartbeat_at, updated_at) < now() - make_interval(mins => ${STALE_JOB_MINUTES})
      AND attempts >= ${MAX_JOB_ATTEMPTS}
    RETURNING job_type, target_id
  `;
  const avatarIds = failed
    .filter((r) => r.job_type === "build_avatar")
    .map((r) => Number(r.target_id));
  if (avatarIds.length > 0) {
    await sql`
      UPDATE wardrobe_avatars
      SET status = 'failed', error_message = 'The GPU worker stopped responding.', updated_at = now()
      WHERE user_id = ${userId} AND id = ANY(${avatarIds}) AND status IN ('queued', 'processing')
    `;
  }
  await sql`
    UPDATE wardrobe_jobs
    SET status = 'queued',
        progress_pct = 0,
        stage_label = 'Requeued: the GPU worker stopped responding',
        heartbeat_at = NULL,
        updated_at = now()
    WHERE user_id = ${userId}
      AND status IN ('claimed', 'running')
      AND COALESCE(heartbeat_at, updated_at) < now() - make_interval(mins => ${STALE_JOB_MINUTES})
      AND attempts < ${MAX_JOB_ATTEMPTS}
  `;
}

/** Remember every path a worker was allowed to write, so account deletion finds unlinked outputs too. */
export async function recordWorkerUpload(userId: number, jobId: number, pathname: string): Promise<void> {
  await ensureWardrobeColumns();
  await sql`
    UPDATE wardrobe_jobs
    SET uploaded_paths_json = uploaded_paths_json || jsonb_build_array(${pathname}::text)
    WHERE user_id = ${userId} AND id = ${jobId}
  `;
}

export async function claimNextWardrobeJob(userId: number): Promise<WardrobeJob | null> {
  await sweepStaleWardrobeJobs(userId);
  const rows = await sql`
    UPDATE wardrobe_jobs
    SET status = 'claimed',
        stage_label = 'Claimed by GPU worker',
        attempts = attempts + 1,
        heartbeat_at = now(),
        updated_at = now()
    WHERE id = (
      SELECT id FROM wardrobe_jobs
      WHERE user_id = ${userId} AND status = 'queued'
      ORDER BY created_at ASC, id ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    RETURNING *
  `;
  return rows[0] ? mapJob(rows[0] as Record<string, unknown>) : null;
}

export async function updateWardrobeJob(
  userId: number,
  id: number,
  patch: {
    status?: JobStatus;
    progressPct?: number;
    stageLabel?: string;
    errorMessage?: string | null;
    resultJson?: Record<string, unknown>;
  },
): Promise<WardrobeJob | null> {
  const existing = await getWardrobeJob(userId, id);
  if (!existing) return null;
  const rows = await sql`
    UPDATE wardrobe_jobs
    SET status = ${patch.status ?? existing.status},
        progress_pct = ${patch.progressPct !== undefined ? patch.progressPct : existing.progress_pct},
        stage_label = ${patch.stageLabel !== undefined ? patch.stageLabel : existing.stage_label},
        error_message = ${patch.errorMessage !== undefined ? patch.errorMessage : existing.error_message},
        result_json = ${JSON.stringify(
          patch.resultJson !== undefined ? patch.resultJson : existing.result_json,
        )}::jsonb,
        heartbeat_at = now(),
        updated_at = now()
    WHERE user_id = ${userId} AND id = ${id}
    RETURNING *
  `;
  return rows[0] ? mapJob(rows[0] as Record<string, unknown>) : null;
}

// ---- Worker Tokens ----------------------------------------------------------

function hashWorkerToken(plain: string): string {
  return createHash("sha256").update(plain).digest("hex");
}

export async function createWorkerToken(
  userId: number,
  label = "Colab GPU Worker",
  ttlDays = 30,
): Promise<{ token: WardrobeWorkerTokenSummary; plainToken: string }> {
  const plainToken = `aw_${randomBytes(24).toString("hex")}`;
  const tokenHash = hashWorkerToken(plainToken);
  const tokenPrefix = plainToken.slice(0, 10);
  const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000).toISOString();

  const rows = await sql`
    INSERT INTO wardrobe_worker_tokens (user_id, label, token_hash, token_prefix, expires_at)
    VALUES (${userId}, ${label.trim() || "Colab GPU Worker"}, ${tokenHash}, ${tokenPrefix}, ${expiresAt})
    RETURNING id, label, token_prefix, last_used_at, revoked_at, expires_at, created_at
  `;
  return { token: rows[0] as WardrobeWorkerTokenSummary, plainToken };
}

export async function listWorkerTokens(userId: number): Promise<WardrobeWorkerTokenSummary[]> {
  const rows = await sql`
    SELECT id, label, token_prefix, last_used_at, revoked_at, expires_at, created_at
    FROM wardrobe_worker_tokens
    WHERE user_id = ${userId} AND revoked_at IS NULL AND expires_at > now()
    ORDER BY created_at DESC
  `;
  return rows as WardrobeWorkerTokenSummary[];
}

export async function revokeWorkerToken(userId: number, id: number): Promise<boolean> {
  const rows = await sql`
    UPDATE wardrobe_worker_tokens
    SET revoked_at = now()
    WHERE user_id = ${userId} AND id = ${id} AND revoked_at IS NULL
    RETURNING id
  `;
  return rows.length > 0;
}

export async function resolveWorkerToken(bearer: string | null): Promise<{ userId: number; tokenId: number } | null> {
  if (!bearer || !bearer.startsWith("aw_")) return null;
  const tokenHash = hashWorkerToken(bearer);
  const rows = await sql`
    UPDATE wardrobe_worker_tokens
    SET last_used_at = now()
    WHERE token_hash = ${tokenHash} AND revoked_at IS NULL AND expires_at > now()
    RETURNING id, user_id
  `;
  if (!rows[0]) return null;
  return { userId: Number(rows[0].user_id), tokenId: Number(rows[0].id) };
}

// ---- Privacy & Account Deletion ---------------------------------------------

export async function listAllWardrobeBlobPaths(userId: number): Promise<string[]> {
  const paths: string[] = [];
  const [{ avatars, garments, outfits, jobs }] = await sql`
    SELECT
      to_regclass('wardrobe_avatars') IS NOT NULL AS avatars,
      to_regclass('wardrobe_garments') IS NOT NULL AS garments,
      to_regclass('wardrobe_outfits') IS NOT NULL AS outfits,
      to_regclass('wardrobe_jobs') IS NOT NULL AS jobs
  `;
  if (avatars || garments || outfits || jobs) await ensureWardrobeColumns();

  const pushAll = (row: Record<string, unknown>, keys: readonly string[]) => {
    for (const k of keys) {
      if (typeof row[k] === "string" && row[k]) paths.push(row[k] as string);
    }
  };

  if (avatars) {
    const rows = await sql`
      SELECT raw_video_path, splat_path, cameras_path, thumbnail_path, twin_glb_path, canonical_renders_json
      FROM wardrobe_avatars WHERE user_id = ${userId}
    `;
    for (const r of rows) {
      pushAll(r, ["raw_video_path", "splat_path", "cameras_path", "thumbnail_path", "twin_glb_path"]);
      collectOwnedWardrobePaths(userId, r.canonical_renders_json, paths);
    }
  }

  if (garments) {
    const rows = await sql`
      SELECT front_path, back_path, cutout_front_path, glb_path, preview_path
      FROM wardrobe_garments WHERE user_id = ${userId}
    `;
    for (const r of rows) {
      pushAll(r, ["front_path", "back_path", "cutout_front_path", "glb_path", "preview_path"]);
    }
  }

  if (outfits) {
    const rows = await sql`
      SELECT baked_splat_path, baked_glb_path, preview_renders_json
      FROM wardrobe_outfits WHERE user_id = ${userId}
    `;
    for (const r of rows) {
      pushAll(r, ["baked_splat_path", "baked_glb_path"]);
      collectOwnedWardrobePaths(userId, r.preview_renders_json, paths);
    }
  }

  if (jobs) {
    // Worker outputs that never got linked to a row (failed or cancelled jobs).
    const rows = await sql`
      SELECT result_json, uploaded_paths_json FROM wardrobe_jobs WHERE user_id = ${userId}
    `;
    for (const r of rows) {
      collectOwnedWardrobePaths(userId, r.result_json, paths);
      collectOwnedWardrobePaths(userId, r.uploaded_paths_json, paths);
    }
  }

  return Array.from(new Set(paths));
}

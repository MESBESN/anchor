import { NextRequest, NextResponse } from "next/server";
import { parsePositiveInt, resolveWardrobeWorker } from "@/lib/wardrobeAuth";
import { deleteWardrobeAssets } from "@/lib/wardrobeBlob";
import { isJobStatus, isOwnedWardrobePath, isValidJobTransition } from "@/lib/wardrobeCore";
import {
  getWardrobeAvatar,
  getWardrobeJob,
  getWardrobeProfile,
  setActiveAvatar,
  updateWardrobeAvatar,
  updateWardrobeJob,
} from "@/lib/wardrobeDb";

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  const auth = await resolveWardrobeWorker(request);
  if (!auth) return NextResponse.json({ error: "Unauthorized worker" }, { status: 401 });

  const id = parsePositiveInt(params.id);
  if (!id) return NextResponse.json({ error: "Invalid job id." }, { status: 400 });

  const existing = await getWardrobeJob(auth.userId, id);
  if (!existing) return NextResponse.json({ error: "Job not found." }, { status: 404 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const raw = body as Record<string, unknown>;

  let nextStatus = existing.status;
  if (raw.status !== undefined) {
    if (!isJobStatus(raw.status)) {
      return NextResponse.json({ error: "Invalid job status." }, { status: 400 });
    }
    if (!isValidJobTransition(existing.status, raw.status)) {
      return NextResponse.json(
        { error: `Cannot transition job from ${existing.status} to ${raw.status}.` },
        { status: 409 },
      );
    }
    nextStatus = raw.status;
  }

  const progressPct =
    typeof raw.progressPct === "number" && Number.isFinite(raw.progressPct)
      ? Math.max(0, Math.min(100, Math.round(raw.progressPct)))
      : existing.progress_pct;
  const stageLabel =
    typeof raw.stageLabel === "string" && raw.stageLabel.trim()
      ? raw.stageLabel.trim().slice(0, 120)
      : existing.stage_label;
  const errorMessage =
    typeof raw.errorMessage === "string" && raw.errorMessage.trim()
      ? raw.errorMessage.trim().slice(0, 500)
      : raw.errorMessage === null
        ? null
        : existing.error_message;
  const resultJson =
    raw.result && typeof raw.result === "object" && !Array.isArray(raw.result)
      ? (raw.result as Record<string, unknown>)
      : existing.result_json;

  const updatedJob = await updateWardrobeJob(auth.userId, id, {
    status: nextStatus,
    progressPct,
    stageLabel,
    errorMessage,
    resultJson,
  });

  if (existing.job_type === "build_avatar") {
    const avatar = await getWardrobeAvatar(auth.userId, existing.target_id);
    if (avatar) {
      if (nextStatus === "done") {
        const splatPath = isOwnedWardrobePath(auth.userId, resultJson.splatPath)
          ? resultJson.splatPath
          : null;
        const camerasPath = isOwnedWardrobePath(auth.userId, resultJson.camerasPath)
          ? resultJson.camerasPath
          : null;
        const thumbnailPath = isOwnedWardrobePath(auth.userId, resultJson.thumbnailPath)
          ? resultJson.thumbnailPath
          : null;
        const heightScaleFactor =
          typeof resultJson.heightScaleFactor === "number" && Number.isFinite(resultJson.heightScaleFactor)
            ? resultJson.heightScaleFactor
            : null;

        const canonicalRenders: Record<string, string> = {};
        if (
          resultJson.canonicalRenders &&
          typeof resultJson.canonicalRenders === "object" &&
          !Array.isArray(resultJson.canonicalRenders)
        ) {
          for (const [angle, p] of Object.entries(resultJson.canonicalRenders as Record<string, unknown>)) {
            if (isOwnedWardrobePath(auth.userId, p)) {
              canonicalRenders[angle.slice(0, 32)] = p;
            }
          }
        }

        if (!splatPath) {
          return NextResponse.json({ error: "Completion result requires splatPath." }, { status: 400 });
        }

        const oldRawVideo = avatar.raw_video_path;
        await updateWardrobeAvatar(auth.userId, avatar.id, {
          status: "ready",
          splatPath,
          camerasPath,
          thumbnailPath,
          canonicalRenders,
          heightScaleFactor,
          rawVideoPath: null,
          errorMessage: null,
        });

        const profile = await getWardrobeProfile(auth.userId);
        if (!profile?.active_avatar_id) {
          await setActiveAvatar(auth.userId, avatar.id);
        }

        // Auto-purge raw 360 body capture video as soon as the 3D Twin is built.
        if (oldRawVideo) {
          await deleteWardrobeAssets([oldRawVideo]).catch(() => undefined);
        }
      } else if (nextStatus === "failed") {
        await updateWardrobeAvatar(auth.userId, avatar.id, {
          status: "failed",
          errorMessage: errorMessage ?? "GPU build failed.",
        });
      }
    }
  }

  return NextResponse.json({ job: updatedJob });
}

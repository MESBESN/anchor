import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { isOwnedWardrobePath } from "@/lib/wardrobeCore";
import {
  createWardrobeAvatar,
  createWardrobeJob,
  getWardrobeProfile,
  listWardrobeAvatars,
  listWardrobeJobs,
  setActiveAvatar,
} from "@/lib/wardrobeDb";

export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [avatars, jobs, profile] = await Promise.all([
    listWardrobeAvatars(userId),
    listWardrobeJobs(userId, 20),
    getWardrobeProfile(userId),
  ]);
  return NextResponse.json({
    avatars,
    jobs,
    activeAvatarId: profile?.active_avatar_id ?? null,
  });
}

export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const raw = body as Record<string, unknown>;
  const label =
    typeof raw.label === "string" && raw.label.trim().length > 0
      ? raw.label.trim().slice(0, 80)
      : "My 3D Twin";

  const splatPath = raw.splatPath ?? raw.splat_path;
  const rawVideoPath = raw.rawVideoPath ?? raw.raw_video_path;

  if (splatPath) {
    if (!isOwnedWardrobePath(userId, splatPath)) {
      return NextResponse.json({ error: "Invalid splat path." }, { status: 400 });
    }
    const avatar = await createWardrobeAvatar({
      userId,
      label,
      status: "ready",
      splatPath,
    });
    const profile = await getWardrobeProfile(userId);
    if (!profile?.active_avatar_id) {
      await setActiveAvatar(userId, avatar.id);
    }
    return NextResponse.json({ avatar, job: null }, { status: 201 });
  }

  if (!isOwnedWardrobePath(userId, rawVideoPath)) {
    return NextResponse.json({ error: "Upload a 360° video or a .spz/.ply model first." }, { status: 400 });
  }

  const avatar = await createWardrobeAvatar({
    userId,
    label,
    status: "queued",
    rawVideoPath,
  });
  const profile = await getWardrobeProfile(userId);
  const job = await createWardrobeJob({
    userId,
    jobType: "build_avatar",
    targetId: avatar.id,
    stageLabel: "Queued for Colab/Kaggle GPU worker",
    payload: {
      rawVideoPath,
      heightCm: profile?.height_cm ?? null,
    },
  });

  return NextResponse.json({ avatar, job }, { status: 201 });
}

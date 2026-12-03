import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { parsePositiveInt } from "@/lib/wardrobeAuth";
import {
  cancelActiveJobsForTarget,
  createWardrobeJob,
  getWardrobeAvatar,
  getWardrobeProfile,
  listWardrobeJobs,
  updateWardrobeAvatar,
} from "@/lib/wardrobeDb";

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = parsePositiveInt(params.id);
  if (!id) return NextResponse.json({ error: "Invalid avatar id." }, { status: 400 });

  const existing = await getWardrobeAvatar(userId, id);
  if (!existing) return NextResponse.json({ error: "Not found." }, { status: 404 });

  if (!existing.raw_video_path) {
    return NextResponse.json(
      { error: "Raw 360° video is no longer available for this Twin; upload a new video." },
      { status: 400 },
    );
  }

  await cancelActiveJobsForTarget(userId, "build_avatar", id);

  const avatar = await updateWardrobeAvatar(userId, id, {
    status: "queued",
    errorMessage: null,
  });
  const profile = await getWardrobeProfile(userId);
  const job = await createWardrobeJob({
    userId,
    jobType: "build_avatar",
    targetId: id,
    stageLabel: "Queued for Colab/Kaggle GPU worker",
    payload: {
      rawVideoPath: existing.raw_video_path,
      heightCm: profile?.height_cm ?? null,
    },
  });
  const jobs = await listWardrobeJobs(userId, 20);

  return NextResponse.json({ avatar, job, jobs });
}

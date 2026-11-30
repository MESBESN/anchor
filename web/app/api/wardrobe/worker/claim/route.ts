import { NextRequest, NextResponse } from "next/server";
import { resolveWardrobeWorker } from "@/lib/wardrobeAuth";
import {
  claimNextWardrobeJob,
  getWardrobeAvatar,
  getWardrobeProfile,
  updateWardrobeAvatar,
} from "@/lib/wardrobeDb";

export async function POST(request: NextRequest) {
  const auth = await resolveWardrobeWorker(request);
  if (!auth) return NextResponse.json({ error: "Unauthorized worker" }, { status: 401 });

  const job = await claimNextWardrobeJob(auth.userId);
  if (!job) {
    return NextResponse.json({ job: null });
  }

  const profile = await getWardrobeProfile(auth.userId);
  let avatar = null;
  if (job.job_type === "build_avatar") {
    avatar = await updateWardrobeAvatar(auth.userId, job.target_id, {
      status: "processing",
      errorMessage: null,
    });
    if (!avatar) {
      avatar = await getWardrobeAvatar(auth.userId, job.target_id);
    }
  }

  return NextResponse.json({ job, avatar, profile });
}

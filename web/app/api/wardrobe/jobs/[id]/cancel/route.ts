import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { parsePositiveInt } from "@/lib/wardrobeAuth";
import { cancelWardrobeJob, updateWardrobeAvatar } from "@/lib/wardrobeDb";

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = parsePositiveInt(params.id);
  if (!id) return NextResponse.json({ error: "Invalid job id." }, { status: 400 });

  const job = await cancelWardrobeJob(userId, id);
  if (!job) {
    return NextResponse.json({ error: "Active job not found." }, { status: 404 });
  }
  if (job.job_type === "build_avatar") {
    await updateWardrobeAvatar(userId, job.target_id, {
      status: "failed",
      errorMessage: "Cancelled by user.",
    });
  }
  return NextResponse.json({ job });
}

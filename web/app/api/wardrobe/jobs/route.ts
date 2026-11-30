import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { listWardrobeJobs } from "@/lib/wardrobeDb";

export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const jobs = await listWardrobeJobs(userId, 20);
  return NextResponse.json({ jobs });
}

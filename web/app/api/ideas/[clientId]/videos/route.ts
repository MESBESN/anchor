import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { getIdea, setIdeaVideoWatched } from "@/lib/db";
import { listIdeaSummaries } from "@/lib/ideaState";

export const dynamic = "force-dynamic";

/**
 * Tick or untick one video of one idea.
 *
 * Keyed by (idea, video) rather than by video, and that is load-bearing here:
 * the Courage-to-be-Disliked summary sits in three playlists and idea 33 has
 * no video of its own, so a global tick would silently unlock ideas the
 * reader has not watched anything for.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: { clientId: string } },
) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const idea = await getIdea(userId, params.clientId);
  if (!idea) return NextResponse.json({ error: "No such idea" }, { status: 404 });

  const body = await request.json().catch(() => null);
  const videoId = typeof body?.videoId === "string" ? body.videoId : null;
  if (!videoId || typeof body?.watched !== "boolean") {
    return NextResponse.json({ error: "videoId and watched are required" }, { status: 400 });
  }

  await setIdeaVideoWatched(userId, params.clientId, videoId, body.watched);

  const now = Date.now();
  const summaries = await listIdeaSummaries(userId, now);
  return NextResponse.json({
    now,
    idea: summaries.find((i) => i.clientId === params.clientId) ?? null,
  });
}

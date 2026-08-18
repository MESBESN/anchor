import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { listIdeaSummaries } from "@/lib/ideaState";

export const dynamic = "force-dynamic";

/** Every idea and its state. One request: the list page shows all of it. */
export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const now = Date.now();
  return NextResponse.json({ now, ideas: await listIdeaSummaries(userId, now) });
}

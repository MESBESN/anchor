import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { applyNodeAction, NODE_ACTIONS, type NodeAction } from "@/lib/roadmapActions";

export const dynamic = "force-dynamic";

/**
 * Acting on one step: pick it up, set it aside, mark it done, or undo that.
 * Done is a click, never typed, and it writes its own line into the day's
 * work note; undo takes that line back out.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: { clientId: string } },
) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const action = body?.action as NodeAction;
  if (!NODE_ACTIONS.includes(action)) {
    return NextResponse.json({ error: `action must be one of ${NODE_ACTIONS.join(", ")}` }, { status: 400 });
  }

  const result = await applyNodeAction({
    userId,
    nodeClientId: params.clientId,
    action,
    localDate: body?.localDate,
    enforceLimit: true,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true, node: result.node });
}

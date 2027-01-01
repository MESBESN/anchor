import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { activateProblem } from "@/lib/themes";
import { loadThemeData, setThemeColor, setThemeStatus } from "@/lib/themesDb";

export const dynamic = "force-dynamic";

/**
 * Retire a theme, bring one back, or give it a colour. Bringing one back is
 * refused, with a word why, while three are active. Nothing is deleted: a
 * retired theme keeps every step, book, video and test it had.
 */
export async function POST(request: NextRequest, { params }: { params: { clientId: string } }) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null);
  const action = body?.action;
  const { rows } = await loadThemeData(userId);
  if (!rows.some((r) => r.client_id === params.clientId)) {
    return NextResponse.json({ error: "No such theme" }, { status: 404 });
  }
  if (action === "retire") {
    await setThemeStatus(userId, params.clientId, "retired");
  } else if (action === "activate") {
    const problem = activateProblem(rows, params.clientId);
    if (problem) return NextResponse.json({ error: problem }, { status: 409 });
    await setThemeStatus(userId, params.clientId, "active");
  } else if (action === "color") {
    if (typeof body?.color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(body.color)) {
      return NextResponse.json({ error: "color must look like #4f7cac" }, { status: 400 });
    }
    await setThemeColor(userId, params.clientId, body.color);
  } else {
    return NextResponse.json({ error: "action must be retire, activate or color" }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}

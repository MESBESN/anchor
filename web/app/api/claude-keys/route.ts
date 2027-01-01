import { NextRequest, NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/currentUser";
import { createMcpKey, listMcpKeys, revokeMcpKey } from "@/lib/mcpKeysDb";

export const dynamic = "force-dynamic";

// Settings → Claude access. Browser session only: a phone token or an MCP key
// cannot mint or revoke keys.

export async function GET() {
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ keys: await listMcpKeys(userId) });
}

/** Makes a key and returns it once. Only its hash is kept. */
export async function POST(request: NextRequest) {
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null);
  const label = typeof body?.label === "string" ? body.label : "Claude";
  const { key, summary } = await createMcpKey(userId, label);
  return NextResponse.json({ key, summary }, { status: 201, headers: { "cache-control": "no-store" } });
}

export async function DELETE(request: NextRequest) {
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null);
  const id = Number(body?.id);
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const revoked = await revokeMcpKey(userId, id);
  return NextResponse.json({ ok: revoked }, { status: revoked ? 200 : 404 });
}

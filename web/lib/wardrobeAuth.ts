import { NextRequest } from "next/server";
import { bearerToken } from "@/lib/auth";
import { resolveWorkerToken } from "@/lib/wardrobeDb";

export async function resolveWardrobeWorker(request: NextRequest): Promise<{ userId: number; tokenId: number } | null> {
  const token = bearerToken(request.headers.get("authorization"));
  return resolveWorkerToken(token);
}

export function parsePositiveInt(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

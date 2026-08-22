import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { listBookSummaries } from "@/lib/bookState";

export const dynamic = "force-dynamic";

/** The shelf. One request: the list page shows all twenty. */
export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  return NextResponse.json({ books: await listBookSummaries(userId) });
}

import { NextRequest, NextResponse } from "next/server";
import { checkBearerPasscode } from "@/lib/auth";
import { entriesSince, reviewsSince } from "@/lib/db";

// The phone calls this with the last timestamp it synced, and gets back
// anything newer — in practice, entries/reviews created on the website,
// since the phone already has everything it created itself.
export async function GET(request: NextRequest) {
  if (!checkBearerPasscode(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const since = request.nextUrl.searchParams.get("since") ?? "1970-01-01T00:00:00.000Z";
  const [entries, reviews] = await Promise.all([entriesSince(since), reviewsSince(since)]);

  return NextResponse.json({ entries, reviews, syncedAt: new Date().toISOString() });
}

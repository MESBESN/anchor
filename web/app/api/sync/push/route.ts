import { NextRequest, NextResponse } from "next/server";
import { checkBearerPasscode } from "@/lib/auth";
import { insertEntry, insertReview } from "@/lib/db";

// Called by the phone app with entries/reviews it created locally.
// Append-only + upsert-by-client_id, so pushing the same record twice is safe.
export async function POST(request: NextRequest) {
  if (!checkBearerPasscode(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const entries = Array.isArray(body?.entries) ? body.entries : [];
  const reviews = Array.isArray(body?.reviews) ? body.reviews : [];

  for (const e of entries) {
    if (!e.clientId || !e.lesson || !e.quote) continue;
    await insertEntry({
      clientId: e.clientId,
      lesson: e.lesson,
      quote: e.quote,
      author: e.author ?? null,
      happened: e.happened ?? null,
      felt: e.felt ?? null,
      origin: "phone",
      createdAt: e.createdAt,
    });
  }

  for (const r of reviews) {
    if (!r.clientId || !r.entryClientId) continue;
    await insertReview({
      clientId: r.clientId,
      entryClientId: r.entryClientId,
      appearanceIndex: r.appearanceIndex,
      rating: r.rating,
      createdAt: r.createdAt,
    });
  }

  return NextResponse.json({ ok: true, entries: entries.length, reviews: reviews.length });
}

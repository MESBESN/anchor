import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { getBookDetail } from "@/lib/bookState";

export const dynamic = "force-dynamic";

/** One book with its chapters, lessons, habits and exam: what the phone's Books page shows. */
export async function GET(request: NextRequest, { params }: { params: { slug: string } }) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const detail = await getBookDetail(userId, params.slug);
  if (!detail) return NextResponse.json({ error: "No such book" }, { status: 404 });
  return NextResponse.json({ detail });
}

import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { loadThemeViews } from "@/lib/themeState";
import { MAX_ACTIVE_THEMES } from "@/lib/themes";
import { isValidLocalDate } from "@/lib/work";

export const dynamic = "force-dynamic";

/** The Goals tab: every theme, active first, the retired shelf after. */
export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const today = request.nextUrl.searchParams.get("today");
  if (!isValidLocalDate(today)) {
    return NextResponse.json({ error: "today must be a YYYY-MM-DD date" }, { status: 400 });
  }
  return NextResponse.json({ themes: await loadThemeViews(userId, today), maxActive: MAX_ACTIVE_THEMES });
}

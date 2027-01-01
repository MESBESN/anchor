import { loadRoadmaps } from "@/lib/db";
import { buildRoadmapViews } from "@/lib/roadmap";
import { buildThemeViews, type ThemeView } from "@/lib/themes";
import { loadThemeData } from "@/lib/themesDb";

/** Every theme with its roadmap, books, videos and tests worked out, for one day. */
export async function loadThemeViews(userId: number, today: string, now = Date.now()): Promise<ThemeView[]> {
  const [roadmapData, data] = await Promise.all([loadRoadmaps(userId), loadThemeData(userId)]);
  return buildThemeViews({
    rows: data.rows,
    roadmaps: buildRoadmapViews(roadmapData, today, new Date(now)),
    items: data.items,
    questions: data.questions,
    tests: data.tests,
    today,
    now,
  });
}

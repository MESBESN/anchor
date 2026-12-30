// A roadmap file as the rows its seed would leave behind, so a check can feed
// the real buildRoadmapViews without a database. progress is
// { nodeId: { started?: iso, done?: iso } }.
export function rowsOf(docs, progress = {}) {
  const base = { id: 0, seq: 0, user_id: 1, deleted_at: null, created_at: "", updated_at: "" };
  return {
    roadmaps: docs.map((d) => ({
      ...base,
      client_id: d.id,
      title: d.title,
      note: d.note ?? null,
      start_date: d.startDate,
      weekly_hours: String(d.weeklyHours),
      speed_factor: String(d.speedFactor),
      layout: d.layout ?? "list",
      levels: d.levels ?? null,
    })),
    categories: docs.flatMap((d) =>
      d.categories.map((c) => ({
        ...base,
        client_id: c.id,
        roadmap_client_id: d.id,
        title: c.title,
        source_url: c.sourceUrl ?? null,
        position: c.position,
        deadline: c.deadline,
        original_deadline: c.deadline,
        level_id: c.level ?? null,
        extra_time: Boolean(c.extraTime),
      })),
    ),
    nodes: docs.flatMap((d) =>
      d.nodes.map((n) => ({
        ...base,
        client_id: n.id,
        roadmap_client_id: d.id,
        category_client_id: n.category,
        also_category_client_ids: n.alsoCategories ?? [],
        title: n.title,
        source_url: n.sourceUrl ?? null,
        video_count: n.videoCount ?? 0,
        base_hours: String(n.baseHours),
        hardship: String(n.hardship),
        estimated: Boolean(n.estimated),
        prereq_client_ids: n.prereqs ?? [],
        position: n.position,
        detail: n.detail ?? null,
        done_when: n.doneWhen ?? null,
        bonus: Boolean(n.bonus),
        links: n.links ?? null,
        due_date: n.due ?? null,
        original_due_date: n.due ?? null,
        started_at: progress[n.id]?.started ?? null,
        done_at: progress[n.id]?.done ?? null,
        done_on: progress[n.id]?.done?.slice(0, 10) ?? null,
        done_log_line: null,
        state_updated_at: null,
      })),
    ),
    sessions: [],
  };
}

import {
  loadRoadmaps,
  markRoadmapNodeDone,
  setRoadmapNodeStarted,
  undoRoadmapNodeDone,
  type RoadmapNodeRow,
} from "@/lib/db";
import { ACTIVE_LIMIT, buildRoadmapView, doneLogLine } from "@/lib/roadmap";
import { isValidLocalDate } from "@/lib/work";

export type NodeAction = "start" | "set-aside" | "done" | "undo";

export const NODE_ACTIONS: NodeAction[] = ["start", "set-aside", "done", "undo"];

export type NodeActionResult =
  | { ok: true; node: RoadmapNodeRow | null }
  | { ok: false; status: number; error: string };

/**
 * One act on one step, from either surface. The website and the phone both
 * come through here, so a done click writes the same line into the note
 * whichever device it was made on.
 *
 * The active limit is enforced for the website, where the click happens live.
 * A phone that picked something up offline is not refused later: the step was
 * already being worked on, and turning that away would lose real time. A closed
 * level is the same: the phone does not know of levels, a refusal would not
 * reach it, and the step would only be lost.
 */
export async function applyNodeAction(params: {
  userId: number;
  nodeClientId: string;
  action: NodeAction;
  localDate: string;
  actedAt?: string;
  enforceLimit: boolean;
}): Promise<NodeActionResult> {
  if (!isValidLocalDate(params.localDate)) {
    return { ok: false, status: 400, error: "A local date is required." };
  }
  const actedAt = params.actedAt ?? new Date().toISOString();
  const data = await loadRoadmaps(params.userId);
  const row = data.nodes.find((n) => n.client_id === params.nodeClientId);
  const roadmap = row && data.roadmaps.find((r) => r.client_id === row.roadmap_client_id);
  if (!row || !roadmap) return { ok: false, status: 404, error: "Unknown step." };

  const view = buildRoadmapView({
    roadmap,
    categories: data.categories,
    nodes: data.nodes,
    sessions: data.sessions,
    today: params.localDate,
  });
  const node = view.nodes.find((n) => n.clientId === params.nodeClientId)!;

  const refusal =
    node.waitingOn.length > 0
      ? `Waiting on ${node.waitingOn.join(", ")}.`
      : node.opensWith && params.enforceLimit
        ? `This opens with ${node.opensWith}.`
        : null;

  switch (params.action) {
    case "start": {
      if (node.state === "locked" && refusal) return { ok: false, status: 409, error: refusal };
      if (node.state === "active" || node.state === "done") return { ok: true, node: row };
      if (params.enforceLimit && view.activeCount >= ACTIVE_LIMIT) {
        return {
          ok: false,
          status: 409,
          error: `${ACTIVE_LIMIT} steps are already in progress. Finish or set one aside first.`,
        };
      }
      return {
        ok: true,
        node: await setRoadmapNodeStarted({ userId: params.userId, clientId: row.client_id, started: true, actedAt }),
      };
    }
    case "set-aside":
      return {
        ok: true,
        node: await setRoadmapNodeStarted({ userId: params.userId, clientId: row.client_id, started: false, actedAt }),
      };
    case "done": {
      if (node.state === "locked" && refusal) return { ok: false, status: 409, error: refusal };
      if (node.state === "done") return { ok: true, node: row };
      const category = view.categories.find((c) => c.clientId === node.categoryClientId);
      const logLine = doneLogLine({
        categoryTitle: category?.title ?? view.title,
        nodeTitle: node.title,
        realHours: node.realHours,
        youHours: node.youHours,
        normalHours: node.normalHours,
      });
      return {
        ok: true,
        node: await markRoadmapNodeDone({
          userId: params.userId,
          clientId: row.client_id,
          localDate: params.localDate,
          actedAt,
          logLine,
        }),
      };
    }
    case "undo":
      return {
        ok: true,
        node: await undoRoadmapNodeDone({ userId: params.userId, clientId: row.client_id, actedAt }),
      };
  }
}

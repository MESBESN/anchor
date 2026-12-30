import { Button } from "@/components/Button";
import { formatHours, type CategoryView, type NodeView } from "@/lib/roadmap";

// The pieces of a roadmap that read the same as a list and as a map.

export const formatDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export function Bar({ value, total }: { value: number; total: number }) {
  const pct = total > 0 ? Math.min(100, (value / total) * 100) : 0;
  return (
    <div className="roadmap-bar" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className="roadmap-bar-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Pace({ category }: { category: CategoryView }) {
  if (category.doneCount === category.nodeCount) return <span className="roadmap-pace roadmap-pace-ok">Finished</span>;
  if (category.upcoming) return <span className="roadmap-pace">Begins {formatDate(category.startDate)}</span>;
  if (category.passed) return <span className="roadmap-pace roadmap-pace-late">Deadline passed</span>;
  if (category.behindHours > 0.25) {
    return <span className="roadmap-pace roadmap-pace-late">Behind by {formatHours(category.behindHours)}</span>;
  }
  return <span className="roadmap-pace roadmap-pace-ok">On pace</span>;
}

export type Act = (node: NodeView, action: "start" | "set-aside" | "done" | "undo") => Promise<void>;

export function StepActions({
  node,
  busy,
  act,
  canStart,
}: {
  node: NodeView;
  busy: boolean;
  act: Act;
  canStart: boolean;
}) {
  return (
    <div className="roadmap-step-actions">
      {node.state === "active" && (
        <>
          <Button variant="primary" disabled={busy} onClick={() => act(node, "done")}>
            Done
          </Button>
          <Button variant="ghost" disabled={busy} onClick={() => act(node, "set-aside")}>
            Set aside
          </Button>
        </>
      )}
      {node.state === "available" && (
        <>
          <Button disabled={busy || !canStart} onClick={() => act(node, "start")}>
            Start
          </Button>
          <Button variant="ghost" disabled={busy} onClick={() => act(node, "done")}>
            Done
          </Button>
        </>
      )}
      {node.state === "done" && (
        <Button variant="ghost" disabled={busy} onClick={() => act(node, "undo")}>
          Undo
        </Button>
      )}
    </div>
  );
}

/** Why the step matters and what finishes it, for the plans that say so. */
export function StepNotes({ node }: { node: NodeView }) {
  if (!node.detail && !node.doneWhen) return null;
  return (
    <dl className="roadmap-notes">
      {node.detail && (
        <div>
          <dt className="text-label">Why</dt>
          <dd>{node.detail}</dd>
        </div>
      )}
      {node.doneWhen && (
        <div>
          <dt className="text-label">Done when</dt>
          <dd>{node.doneWhen}</dd>
        </div>
      )}
    </dl>
  );
}

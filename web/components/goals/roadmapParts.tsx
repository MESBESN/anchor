import { Button } from "@/components/Button";
import { dueNext, formatHours, type CategoryView, type NodeView } from "@/lib/roadmap";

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

/** A bar for a share between 0 and 1. */
export const Progress = ({ share }: { share: number }) => <Bar value={share} total={1} />;

export function Pace({ category }: { category: CategoryView }) {
  if (category.nodeCount === 0 && category.bonusCount > 0) return <span className="roadmap-pace">All optional</span>;
  if (category.doneCount === category.nodeCount) return <span className="roadmap-pace roadmap-pace-ok">Finished</span>;
  if (category.closed) return <span className="roadmap-pace">Not open yet</span>;
  if (category.upcoming) return <span className="roadmap-pace">Begins {formatDate(category.startDate)}</span>;
  // Steps left in a level can be done whenever, so there it is only a fact.
  if (category.passed && category.levelId) return <span className="roadmap-pace">Still open</span>;
  if (category.passed) return <span className="roadmap-pace roadmap-pace-late">Deadline passed</span>;
  if (category.behindHours > 0.25) {
    return <span className="roadmap-pace roadmap-pace-late">Behind by {formatHours(category.behindHours)}</span>;
  }
  return <span className="roadmap-pace roadmap-pace-ok">On pace</span>;
}

/** "2 of 3 done", with what is optional beside it rather than in it. */
export function countLine(steps: { nodeCount: number; doneCount: number; bonusCount: number; bonusDoneCount: number }): string {
  const bonus = steps.bonusCount > 0 ? `bonus ${steps.bonusDoneCount} of ${steps.bonusCount}` : "";
  if (steps.nodeCount === 0 && bonus) return bonus;
  return `${steps.doneCount} of ${steps.nodeCount} done${bonus ? ` · ${bonus}` : ""}`;
}

/** The day a step is meant for. One gone by is a fact, not a failure. */
export function dueText(node: NodeView, today: string): string | null {
  if (!node.due || node.state === "done") return null;
  const was = node.originalDue && node.originalDue !== node.due ? ` (was ${formatDate(node.originalDue)})` : "";
  if (node.due === today) return `due today${was}`;
  return `${node.due < today ? "planned for" : "due"} ${formatDate(node.due)}${was}`;
}

/** What comes up next, so the nearest day is never hidden in a closed branch. */
export function DueNext({ nodes, today }: { nodes: NodeView[]; today: string }) {
  const next = dueNext(nodes).slice(0, 3);
  if (next.length === 0) return null;
  return (
    <section className="roadmap-due" aria-label="Due next">
      <p className="text-label">Due next</p>
      <ul>
        {next.map((n) => (
          <li key={n.clientId}>
            <span className="roadmap-due-title">
              {n.title}
              {n.bonus && <Tag>Bonus</Tag>}
            </span>
            <span className="text-meta">{dueText(n, today)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Set after a space, so that one which wraps starts at the edge. */
export const Tag = ({ children }: { children: string }) => (
  <>
    {" "}
    <span className="roadmap-tag">{children}</span>
  </>
);

/** A step's further links, by their own names. */
export function StepLinks({ node }: { node: NodeView }) {
  if (node.links.length === 0) return null;
  return (
    <ul className="roadmap-links" aria-label="Links">
      {node.links.map((link, i) => (
        <li key={i}>
          <a href={link.url} target="_blank" rel="noreferrer">
            {link.label}
          </a>
        </li>
      ))}
    </ul>
  );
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

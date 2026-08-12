import type { GoalNode } from "@/lib/work";

/**
 * A project's whole tree, root at the left, children flowing right.
 *
 * It reads as a mindmap and stays a document: the text is selectable, the
 * order is the reading order, a screen reader walks it as nested lists, and it
 * prints. A real canvas — pan, zoom, drag — would be a second application
 * living inside this one, and unusable on the phone that has to show the same
 * thing.
 *
 * Cleared branches fade and their dot fills. A parent fills only when its last
 * leaf does, so what is left to do is what stays dark, and your eye lands on
 * it without being told to.
 */
export function ProjectTree({ nodes }: { nodes: GoalNode[] }) {
  if (nodes.length === 0) {
    return <p className="work-hint">No goals yet.</p>;
  }
  return <Branch nodes={nodes} />;
}

function Branch({ nodes }: { nodes: GoalNode[] }) {
  return (
    <ul className="tree-branch">
      {nodes.map((node) => (
        <li key={node.clientId} className={`tree-node${node.done ? " is-done" : ""}`}>
          <div className="tree-node-head">
            <span className="tree-dot" aria-hidden="true" />
            <span className="tree-title">{node.title}</span>
            {node.children.length > 0 && (
              <span className="tree-count">
                {node.doneLeafCount}/{node.leafCount}
              </span>
            )}
            {node.children.length === 0 && node.clearedOn && (
              <span className="tree-cleared">{node.clearedOn}</span>
            )}
          </div>
          {node.children.length > 0 && <Branch nodes={node.children} />}
        </li>
      ))}
    </ul>
  );
}

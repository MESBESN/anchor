"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flattenTree, formatWeekRange, type GoalNode } from "@/lib/work";

export type OutlineLine = {
  clientId: string;
  title: string;
  depth: number;
  /**
   * The week this goal was placed in. A goal that already has one keeps it,
   * which is the whole reason it travels through the editor: without it, a
   * save made while looking at one week re-stamped every line with that week
   * and the same outline turned up in all of them.
   *
   * Null means new, and the server places it in the week you are looking at.
   */
  weekStart: string | null;
};

/** A tree is easier to edit as a list with indents, and easier to read as a tree. */
export function linesFromTree(nodes: GoalNode[]): OutlineLine[] {
  return flattenTree(nodes).map((node) => ({
    clientId: node.clientId,
    title: node.title,
    depth: node.depth,
    weekStart: node.weekStart,
  }));
}

/** Nearest line above with one less indent. Root lines are the main goals. */
export function parentOf(lines: OutlineLine[], index: number): string | null {
  const depth = lines[index].depth;
  if (depth === 0) return null;
  for (let i = index - 1; i >= 0; i--) {
    if (lines[i].depth === depth - 1) return lines[i].clientId;
  }
  return null;
}

function newId(): string {
  return crypto.randomUUID();
}

/**
 * The weekly outline.
 *
 * One line per goal, Tab to make the line a child of the one above it and
 * Shift+Tab to promote it back. Any depth: a subgoal that needs subgoals of
 * its own gets them, and the indent is the only thing saying so.
 *
 * There are no checkboxes here, deliberately. A goal is cleared by being
 * called with a # from the day you actually did it — writing the work is what
 * marks it done, so the two can never disagree.
 *
 * Every line carries an id minted when it appears, so renaming one mid-save
 * updates a row instead of forking into two. Structure is worked out in the
 * browser and the whole outline is sent at once, which makes the save
 * idempotent and safe to fire on a debounce.
 *
 * A goal left open when its week ended is carried into this one and marked,
 * because a week that quietly absorbs old work stops meaning anything. The
 * mark says which week it came from, and the line keeps that week: it is read
 * here, it did not move here.
 */
export function GoalOutline({
  nodes,
  doneIds,
  monday,
  onChange,
  emptyLabel,
}: {
  nodes: GoalNode[];
  doneIds: Set<string>;
  /** The Monday of the week being looked at, to tell carried lines from placed ones. */
  monday: string;
  onChange: (lines: OutlineLine[], removed: string[]) => void;
  emptyLabel: string;
}) {
  const [lines, setLines] = useState<OutlineLine[]>(() => linesFromTree(nodes));
  const [focusId, setFocusId] = useState<string | null>(null);
  const removed = useRef<Set<string>>(new Set());
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const serverShape = useMemo(() => JSON.stringify(linesFromTree(nodes)), [nodes]);

  // The server is the source of truth for anything that arrives from outside
  // this component — a goal cleared from the daily tab, most of all. Local
  // edits are not clobbered because the outline only re-seeds when the shape
  // it last saved is not the shape that came back.
  useEffect(() => {
    setLines((current) => (JSON.stringify(current) === serverShape ? current : JSON.parse(serverShape)));
  }, [serverShape]);

  useEffect(() => {
    if (!focusId) return;
    inputs.current.get(focusId)?.focus();
    setFocusId(null);
  }, [focusId, lines]);

  // Handing the outline up as it stands, for the section to save when asked.
  // The whole list goes every time: structure is worked out here, so a save is
  // idempotent and a line renamed mid-edit updates a row instead of forking.
  const commit = useCallback(
    (next: OutlineLine[]) => {
      setLines(next);
      onChange(next, [...removed.current]);
    },
    [onChange],
  );

  const setTitle = (index: number, title: string) => {
    const next = lines.map((line, i) => (i === index ? { ...line, title } : line));
    commit(next);
  };

  const insertAfter = (index: number) => {
    const line: OutlineLine = {
      clientId: newId(),
      title: "",
      depth: lines[index]?.depth ?? 0,
      weekStart: null,
    };
    const next = [...lines.slice(0, index + 1), line, ...lines.slice(index + 1)];
    setLines(next);
    setFocusId(line.clientId);
  };

  const removeAt = (index: number) => {
    const line = lines[index];
    removed.current.add(line.clientId);
    inputs.current.delete(line.clientId);
    const next = lines.filter((_, i) => i !== index);
    commit(next);
    const previous = next[index - 1] ?? next[0];
    if (previous) setFocusId(previous.clientId);
  };

  /**
   * Indenting is only legal one step past the line above: a goal cannot be a
   * grandchild of something that is not its parent, and silently allowing the
   * gap would draw a tree that does not exist.
   */
  const indent = (index: number, direction: 1 | -1) => {
    const above = lines[index - 1];
    const ceiling = above ? above.depth + 1 : 0;
    const depth = Math.max(0, Math.min(ceiling, lines[index].depth + direction));
    if (depth === lines[index].depth) return;

    const next = lines.map((line, i) => (i === index ? { ...line, depth } : line));
    // Children follow their parent, or they would silently re-attach to
    // whatever line now sits above them at the right indent.
    const shift = depth - lines[index].depth;
    for (let i = index + 1; i < next.length && next[i].depth > lines[index].depth; i++) {
      next[i] = { ...next[i], depth: Math.max(0, next[i].depth + shift) };
    }
    commit(next);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (event.key === "Tab") {
      event.preventDefault();
      indent(index, event.shiftKey ? -1 : 1);
      setFocusId(lines[index].clientId);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      insertAfter(index);
      return;
    }
    if (event.key === "Backspace" && lines[index].title === "" && lines.length > 1) {
      event.preventDefault();
      removeAt(index);
      return;
    }
    if (event.key === "ArrowUp" && index > 0) {
      event.preventDefault();
      inputs.current.get(lines[index - 1].clientId)?.focus();
    }
    if (event.key === "ArrowDown" && index < lines.length - 1) {
      event.preventDefault();
      inputs.current.get(lines[index + 1].clientId)?.focus();
    }
  };

  if (lines.length === 0) {
    return (
      <button
        type="button"
        className="goal-empty"
        onClick={() => {
          const line: OutlineLine = { clientId: newId(), title: "", depth: 0, weekStart: null };
          setLines([line]);
          setFocusId(line.clientId);
        }}
      >
        {emptyLabel}
      </button>
    );
  }

  return (
    <ol className="goal-outline">
      {lines.map((line, index) => {
        const done = doneIds.has(line.clientId);
        const carried = !done && line.weekStart !== null && line.weekStart < monday;
        const from = carried ? `Carried over from ${formatWeekRange(line.weekStart!)}` : null;
        return (
          <li
            key={line.clientId}
            className={`goal-line${done ? " is-done" : ""}${carried ? " is-carried" : ""}`}
            style={{ "--depth": line.depth } as React.CSSProperties}
          >
            <span className="goal-rails" aria-hidden="true">
              {Array.from({ length: line.depth }, (_, i) => (
                <span key={i} className="goal-rail" />
              ))}
            </span>
            <span className="goal-dot" aria-hidden="true" />
            {from && (
              // A real title and a real label: the week it came from has to be
              // reachable by a reader who never hovers anything.
              <span className="goal-carried" title={from} aria-label={from} role="img">
                !
              </span>
            )}
            <input
              ref={(node) => {
                if (node) inputs.current.set(line.clientId, node);
                else inputs.current.delete(line.clientId);
              }}
              className="goal-input"
              value={line.title}
              placeholder={line.depth === 0 ? "A goal" : "What it takes"}
              aria-label={
                done ? `${line.title} — done` : from ? `${line.title} — ${from}` : line.title || "New goal"
              }
              onChange={(event) => setTitle(index, event.target.value)}
              onKeyDown={(event) => onKeyDown(event, index)}
            />
          </li>
        );
      })}
    </ol>
  );
}

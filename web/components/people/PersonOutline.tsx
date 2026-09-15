"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flattenNotes, parseNoteLine, noteLineText, type PersonNoteNode } from "@/lib/people";

export type MapLine = {
  clientId: string;
  /** The line exactly as typed, sigil and all. The server reads the sigil. */
  text: string;
  depth: number;
};

/** A tree is easier to edit as a list with indents, and easier to read as a tree. */
export function linesFromNotes(nodes: PersonNoteNode[]): MapLine[] {
  return flattenNotes(nodes).map((node) => ({
    clientId: node.clientId,
    text: noteLineText(node),
    depth: node.depth,
  }));
}

/** Nearest line above with one less indent. Root lines are the branches. */
export function parentOf(lines: MapLine[], index: number): string | null {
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
 * Someone's map.
 *
 * This is the Work outline with its two other axes taken out. There is no
 * week here, because a note about a person is not scheduled, and no done
 * state, because it is never finished — it is either still true or it has
 * been replaced. What is left is the part that carried the idea: one line per
 * thing, Tab to make a line a child of the one above it, Shift+Tab to promote
 * it back, any depth.
 *
 * Nothing fixes the branches. "Likes" and "Dislikes" are only what you might
 * type first; the things worth remembering about a person rarely divide that
 * neatly, and a form with two boxes would decide in advance what you are
 * allowed to notice.
 *
 * A line written with a leading `#` is one the daily reminder may choose. The
 * sigil colours as you type, the same feedback Work gives, and it is read on
 * the server so the stored sentence never carries the mark.
 */
export function PersonOutline({
  nodes,
  onChange,
  emptyLabel,
}: {
  nodes: PersonNoteNode[];
  onChange: (lines: MapLine[], removed: string[]) => void;
  emptyLabel: string;
}) {
  const [lines, setLines] = useState<MapLine[]>(() => linesFromNotes(nodes));
  const [focusId, setFocusId] = useState<string | null>(null);
  const removed = useRef<Set<string>>(new Set());
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const serverShape = useMemo(() => JSON.stringify(linesFromNotes(nodes)), [nodes]);

  // The server is the source of truth for anything arriving from outside this
  // component. Local edits are not clobbered, because the outline only
  // re-seeds when the shape it last saved is not the shape that came back.
  useEffect(() => {
    setLines((current) =>
      JSON.stringify(current) === serverShape ? current : JSON.parse(serverShape),
    );
  }, [serverShape]);

  useEffect(() => {
    if (!focusId) return;
    inputs.current.get(focusId)?.focus();
    setFocusId(null);
  }, [focusId, lines]);

  const commit = useCallback(
    (next: MapLine[]) => {
      setLines(next);
      onChange(next, [...removed.current]);
    },
    [onChange],
  );

  const setText = (index: number, text: string) => {
    commit(lines.map((line, i) => (i === index ? { ...line, text } : line)));
  };

  const insertAfter = (index: number) => {
    const line: MapLine = { clientId: newId(), text: "", depth: lines[index]?.depth ?? 0 };
    setLines([...lines.slice(0, index + 1), line, ...lines.slice(index + 1)]);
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
   * Indenting is only legal one step past the line above: a line cannot be a
   * grandchild of something that is not its parent, and allowing the gap would
   * draw a tree that does not exist.
   */
  const indent = (index: number, direction: 1 | -1) => {
    const above = lines[index - 1];
    const ceiling = above ? above.depth + 1 : 0;
    const depth = Math.max(0, Math.min(ceiling, lines[index].depth + direction));
    if (depth === lines[index].depth) return;

    const next = lines.map((line, i) => (i === index ? { ...line, depth } : line));
    // Children follow their parent, or they silently re-attach to whatever
    // line now sits above them at the right indent.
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
    if (event.key === "Backspace" && lines[index].text === "" && lines.length > 1) {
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
          const line: MapLine = { clientId: newId(), text: "", depth: 0 };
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
        const parsed = parseNoteLine(line.text);
        return (
          <li
            key={line.clientId}
            className={`goal-line${parsed.reminder ? " is-reminder" : ""}`}
            style={{ "--depth": line.depth } as React.CSSProperties}
          >
            <span className="goal-rails" aria-hidden="true">
              {Array.from({ length: line.depth }, (_, i) => (
                <span key={i} className="goal-rail" />
              ))}
            </span>
            <span className="goal-dot" aria-hidden="true" />
            <input
              ref={(node) => {
                if (node) inputs.current.set(line.clientId, node);
                else inputs.current.delete(line.clientId);
              }}
              className="goal-input"
              value={line.text}
              placeholder={line.depth === 0 ? "A branch" : "What you want to remember"}
              aria-label={
                parsed.reminder
                  ? `${parsed.title} — one of the sentences you may be reminded of`
                  : parsed.title || "New line"
              }
              onChange={(event) => setText(index, event.target.value)}
              onKeyDown={(event) => onKeyDown(event, index)}
            />
          </li>
        );
      })}
    </ol>
  );
}

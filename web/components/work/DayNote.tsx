"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { SigilText } from "./SigilText";
import { GOAL_SIGIL, parseLine, type GoalNode } from "@/lib/work";

/**
 * One project's note for one day.
 *
 * The editor is a plain textarea with its text made transparent, sitting
 * exactly on top of a painted copy of the same string. That keeps the caret,
 * undo, selection and IME native — everything a rich text editor has to
 * reimplement badly — and makes colouring a keystroke cost one string swap.
 * The price is that the two sigils may only change colour and weight, never
 * size or shape, or the two layers drift apart.
 *
 * Closed days render the painted layer on its own. Same type, same colour,
 * no caret: the page says a day is finished by being flat, not by a banner.
 */
function DayNoteBody({
  body,
  editable,
  placeholder,
  openGoals,
  onChange,
}: {
  body: string;
  editable: boolean;
  placeholder: string;
  openGoals: GoalNode[];
  onChange: (body: string) => void;
}) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  // The note holds its own text. [body] seeds it and re-seeds it when the
  // section reloads with something different, but a keystroke stops here —
  // sending each one up meant every letter re-rendered the whole page of
  // work, which is what a note being slow to type actually was.
  const [text, setText] = useState(body);
  const seeded = useRef(body);
  if (seeded.current !== body) {
    seeded.current = body;
    if (body !== text) setText(body);
  }

  const write = (next: string) => {
    setText(next);
    onChange(next);
  };
  const [caret, setCaret] = useState(0);
  const [picking, setPicking] = useState(false);
  const [highlighted, setHighlighted] = useState(0);

  // The fragment typed after a # on the caret's own line. That is what the
  // picker filters on, and its absence is what closes the picker — so moving
  // the caret away dismisses it without any extra bookkeeping.
  const fragment = useMemo(() => {
    if (!editable) return null;
    const upToCaret = text.slice(0, caret);
    const lineStart = upToCaret.lastIndexOf("\n") + 1;
    const line = upToCaret.slice(lineStart);
    const hash = line.lastIndexOf(GOAL_SIGIL);
    if (hash === -1) return null;
    return { start: lineStart + hash, query: line.slice(hash + 1) };
  }, [text, caret, editable]);

  const matches = useMemo(() => {
    if (!fragment) return [];
    const query = fragment.query.trim().toLowerCase();
    return openGoals
      .filter((goal) => !query || goal.title.toLowerCase().includes(query))
      .slice(0, 8);
  }, [fragment, openGoals]);

  useEffect(() => {
    setHighlighted(0);
  }, [fragment?.query]);

  const open = picking && fragment !== null && matches.length > 0;

  const accept = (goal: GoalNode) => {
    if (!fragment) return;
    const lineEnd = text.indexOf("\n", fragment.start);
    const end = lineEnd === -1 ? text.length : lineEnd;
    const next = `${text.slice(0, fragment.start)}${GOAL_SIGIL}${goal.title}${text.slice(end)}`;
    const caretAfter = fragment.start + 1 + goal.title.length;
    write(next);
    setPicking(false);
    requestAnimationFrame(() => {
      textarea.current?.focus();
      textarea.current?.setSelectionRange(caretAfter, caretAfter);
      setCaret(caretAfter);
    });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === GOAL_SIGIL) {
      setPicking(true);
      return;
    }
    if (!open) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlighted((current) => (current + 1) % matches.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlighted((current) => (current - 1 + matches.length) % matches.length);
    } else if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      accept(matches[highlighted]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setPicking(false);
    }
  };

  if (!editable) {
    return body.trim() ? (
      <div className="day-note day-note-closed">
        <SigilText body={body} />
      </div>
    ) : (
      <p className="day-note-blank">Nothing written.</p>
    );
  }

  return (
    <div className="day-note-editor">
      <div className="day-note day-note-paint" aria-hidden="true">
        <SigilText body={text} />
      </div>
      <textarea
        ref={textarea}
        className="day-note day-note-input"
        value={text}
        placeholder={placeholder}
        spellCheck
        rows={Math.max(3, text.split("\n").length + 1)}
        onChange={(event) => {
          write(event.target.value);
          setCaret(event.target.selectionStart);
        }}
        onKeyDown={onKeyDown}
        onKeyUp={(event) => setCaret(event.currentTarget.selectionStart)}
        onClick={(event) => setCaret(event.currentTarget.selectionStart)}
        onBlur={() => setPicking(false)}
      />

      {open && (
        <ul className="goal-picker" role="listbox" aria-label="Goals you can call">
          {matches.map((goal, index) => (
            <li key={goal.clientId}>
              <button
                type="button"
                role="option"
                aria-selected={index === highlighted}
                className={`goal-picker-option${index === highlighted ? " is-highlighted" : ""}`}
                // The blur that a click would cause fires before the click
                // does, which closes the picker out from under it.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => accept(goal)}
              >
                {goal.title}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Memoised: a page of daily work holds one of these per project, and the paint
 * layer re-parses the whole note on every render. Without this, a keystroke in
 * one project repainted all of them. It only holds if the props hold still —
 * see the stable handler and goal list the section passes down.
 */
export const DayNote = memo(DayNoteBody);

/** Whether a line calls a goal, for the hint under the editor. */
export function callsAGoal(body: string): boolean {
  return body.split("\n").some((line) => parseLine(line).kind === "goal");
}

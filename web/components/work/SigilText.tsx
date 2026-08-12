"use client";

import { Fragment } from "react";
import { parseNote } from "@/lib/work";

/**
 * The painted copy of a note.
 *
 * In the editor this sits exactly underneath a transparent textarea, so the
 * colour appears as you type without any of the costs of a rich text editor —
 * the caret, undo, selection and IME are all still the browser's own. That
 * only holds while the painted text has identical metrics to the textarea's,
 * which is why the two sigils change colour and weight and nothing else:
 * a pill or a chip would have its own width and the two layers would drift
 * apart by a pixel per line.
 *
 * It is also used on its own to render the closed days, so a note reads the
 * same whether it is being written or being looked back at.
 */
export function SigilText({ body }: { body: string }) {
  const lines = parseNote(body);

  return (
    <>
      {lines.map((line, index) => (
        <Fragment key={index}>
          {line.kind === "plain" && line.text}
          {line.kind === "goal" && (
            <>
              {line.text.slice(0, line.markStart)}
              <span className="sigil sigil-goal">{line.text.slice(line.markStart)}</span>
            </>
          )}
          {line.kind === "tomorrow" && (
            <>
              {line.text.slice(0, line.markStart)}
              <span className="sigil sigil-tomorrow">{line.text.slice(line.markStart)}</span>
            </>
          )}
          {"\n"}
        </Fragment>
      ))}
    </>
  );
}

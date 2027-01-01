"use client";

import { useEffect } from "react";

/**
 * Retiring a theme: a calm close rather than a delete. The theme's colour
 * breathes once, the title drifts down onto a shelf line as its colour fades
 * to stone, and a last line says that nothing is lost. About three seconds;
 * under reduced motion it is a still card that fades.
 */
export function RetireAnimation({ title, color, onDone }: { title: string; color: string; onDone: () => void }) {
  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(onDone, reduced ? 1600 : 3400);
    return () => window.clearTimeout(timer);
    // onDone changes identity on every render of the parent; run once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="retire" role="status" aria-live="polite" style={{ ["--theme" as string]: color }} onClick={onDone}>
      <div className="retire-stage">
        <span className="retire-glow" aria-hidden="true" />
        <p className="retire-title">{title}</p>
        <span className="retire-shelf" aria-hidden="true" />
        <p className="retire-caption">Retired. Everything you did here stays on the shelf.</p>
      </div>
    </div>
  );
}

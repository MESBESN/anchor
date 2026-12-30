"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Button } from "@/components/Button";
import { levelDates } from "@/components/goals/LevelPath";
import { readChoice, storeChoice } from "@/components/goals/remember";
import { formatHours } from "@/lib/roadmap";
import type { LevelView } from "@/lib/roadmapLevels";

const seenKey = (roadmapId: string, levelId: string) => `anchor-level-complete:${roadmapId}:${levelId}`;

/** One finish at a time; run changes on every showing, which restarts it. */
type Showing = { id: string; run: number };

/**
 * Shows each level's finish once in this browser, the first time the page is
 * open with the level complete, and again whenever it is asked for. Only a
 * level that is complete now is ever shown, so undoing a step takes its finish
 * off the page.
 */
export function useLevelFinish(roadmapId: string, levels: LevelView[]) {
  const [showing, setShowing] = useState<Showing | null>(null);
  // Also kept here, for a browser that refuses to remember.
  const seen = useRef(new Set<string>());

  const level = levels.find((l) => l.id === showing?.id && l.state === "complete") ?? null;

  useEffect(() => {
    if (level) return;
    const next = levels.find(
      (l) => l.state === "complete" && !seen.current.has(l.id) && readChoice(seenKey(roadmapId, l.id)) === null,
    );
    if (!next) return;
    seen.current.add(next.id);
    storeChoice(seenKey(roadmapId, next.id), "seen");
    setShowing({ id: next.id, run: 0 });
  }, [level, levels, roadmapId]);

  return {
    level,
    run: showing?.run ?? 0,
    replay: useCallback((id: string) => setShowing((prev) => ({ id, run: (prev?.run ?? 0) + 1 })), []),
    dismiss: useCallback(() => setShowing(null), []),
  };
}

// Thrown out in a ring, each a little differently, from the same numbers every
// time: nothing here needs to be random to look it.
const PIECES = Array.from({ length: 22 }, (_, i) => {
  const angle = (i / 22) * Math.PI * 2;
  const reach = 90 + ((i * 37) % 60);
  return {
    "--x": `${Math.round(Math.cos(angle) * reach * 1.6)}px`,
    "--y": `${Math.round(Math.sin(angle) * reach)}px`,
    "--turn": `${(i * 83) % 360}deg`,
    "--wait": `${420 + ((i * 29) % 120)}ms`,
  } as CSSProperties;
});

/**
 * The finish of a level: a ring closes, the tick lands in it, and it scatters.
 * All of it is CSS whose last frame is the still picture, so with reduced
 * motion the ring and the tick are simply there.
 */
export function LevelComplete({ level, onDismiss }: { level: LevelView; onDismiss: () => void }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
  }, []);

  return (
    <section ref={ref} className="level-finish" role="status">
      <div className="level-finish-badge" aria-hidden="true">
        {PIECES.map((style, i) => (
          <span key={i} className={`level-finish-piece level-finish-piece-${i % 3}`} style={style} />
        ))}
        <svg viewBox="0 0 96 96" width="96" height="96">
          <circle className="level-finish-disc" cx="48" cy="48" r="38" />
          <circle className="level-finish-ring" cx="48" cy="48" r="42" pathLength="1" />
          <path className="level-finish-tick" d="M31 49 L43 61 L66 36" pathLength="1" />
        </svg>
      </div>
      <div className="level-finish-text">
        <p className="text-label">Level complete</p>
        <p className="level-finish-title">{level.title}</p>
        {level.theme && <p>{level.theme}</p>}
        <p className="text-meta">
          {level.nodeCount} {level.nodeCount === 1 ? "step" : "steps"}
          {level.bonusDoneCount > 0 ? ` and ${level.bonusDoneCount} bonus` : ""}
          {level.youHours > 0 ? ` · ${formatHours(level.youHours)}` : ""} ·{" "}
          {levelDates(level)}
        </p>
      </div>
      <Button onClick={onDismiss}>Carry on</Button>
    </section>
  );
}

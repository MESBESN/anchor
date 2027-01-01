"use client";

import { useEffect, useRef, useState } from "react";
import { flameTier, isMilestone } from "@/lib/routines";

// The streak flame: Anchor's own, drawn in SVG rather than an emoji. A soft
// teardrop with a paler heart that sways while lit, stands taller as the
// streak grows (flameTier), flares when the streak goes up, and throws sparks
// at 7, 30 and 100 days. Blue, like the rest of the website. Every motion is
// CSS and switched off under prefers-reduced-motion (globals.css).

const OUTER =
  "M12 23.3C5.2 23.3 3.9 16.4 7.4 11.6 C8.1 12.7 8.9 12.9 9.3 12.1 C9.9 8.6 11.1 5.3 13 1.9 C14.7 5.6 21.9 10 21 16.6 C20.5 20.9 17 23.3 12 23.3Z";

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/** Remembers the last value and reports when it went up, for one animation cycle. */
function useRise(value: number): { up: boolean; key: number } {
  const last = useRef(value);
  const [state, setState] = useState({ up: false, key: 0 });
  useEffect(() => {
    if (value > last.current) setState((s) => ({ up: true, key: s.key + 1 }));
    last.current = value;
  }, [value]);
  return state;
}

export function StreakFlame({ streak, lit, size = 20 }: { streak: number; lit: boolean; size?: number }) {
  const tier = flameTier(streak);
  const rise = useRise(streak);
  const milestone = rise.up && isMilestone(streak);
  const scale = 0.62 + 0.1 * tier;
  const label = streak > 0 ? `${streak} day streak` : "No streak yet";
  const gradient = `flame-grad-${size}`;
  return (
    <span
      className={`flame${lit ? " flame-lit" : ""}${tier === 0 ? " flame-cold" : ""}`}
      style={{ width: size, height: size, ["--fs" as string]: `${size}px` }}
      role="img"
      aria-label={label}
    >
      {rise.up && <span key={`glow-${rise.key}`} className="flame-glow" aria-hidden="true" />}
      {milestone && (
        <span key={`sparks-${rise.key}`} className="flame-sparks" aria-hidden="true">
          {Array.from({ length: 12 }, (_, i) => (
            <i key={i} style={{ ["--a" as string]: `${i * 30 + (i % 2) * 15}deg`, ["--d" as string]: i % 2 ? "0.8" : "1" }} />
          ))}
        </span>
      )}
      <svg
        key={`flame-${rise.key}`}
        viewBox="0 0 24 24"
        width={size}
        height={size}
        aria-hidden="true"
        className={rise.up ? "flame-svg flame-flare" : "flame-svg"}
        style={{ ["--s" as string]: scale }}
      >
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--flame-top)" />
            <stop offset="55%" stopColor="var(--flame-body)" />
            <stop offset="100%" stopColor="var(--flame-base)" />
          </linearGradient>
        </defs>
        <g className="flame-body">
          <path d={OUTER} fill={tier === 0 ? "none" : `url(#${gradient})`} stroke={tier === 0 || !lit ? "var(--flame-base)" : "none"} strokeWidth={tier === 0 ? 1.6 : 0.8} />
          {lit && tier > 0 && (
            <g transform="translate(12 23.3) scale(0.5 0.55) translate(-12 -23.3)">
              <path className="flame-heart" d={OUTER} fill="var(--flame-heart)" />
            </g>
          )}
        </g>
      </svg>
    </span>
  );
}

/** A number that counts up to its new value (or simply changes, under reduced motion). */
export function useCountUp(value: number): number {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    from.current = value;
    if (start === value || reducedMotion()) {
      setShown(value);
      return;
    }
    const duration = value > start ? 520 : 200;
    const t0 = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(start + (value - start) * eased));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return shown;
}

/** Number and flame together, the way rows show a streak. */
export function StreakBadge({ streak, lit, size = 18 }: { streak: number; lit: boolean; size?: number }) {
  const shown = useCountUp(streak);
  return (
    <span className={`streak-badge${lit ? " streak-badge-lit" : ""}`} aria-label={`${streak} day streak`}>
      <span aria-hidden="true">{shown}</span>
      <StreakFlame streak={streak} lit={lit} size={size} />
    </span>
  );
}

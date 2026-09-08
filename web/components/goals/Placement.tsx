"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { GroupView } from "@/lib/goals";
import { Button } from "../Button";

/**
 * Walking the ladder once, to say where you already are.
 *
 * Every step is shown with its title and nothing else, and you tick what is
 * already true. The first one you leave is where you stand.
 *
 * Ticking is not cumulative on purpose — you can leave a gap. Somebody who
 * did complex analysis and never did topology should be able to say so, and
 * forcing a single frontier would make them lie in one direction or the other.
 *
 * The steps the ladder ships as already done are shown ticked and cannot be
 * unticked here. They are the ground the whole goal assumes.
 */
export function Placement({ slug, groups }: { slug: string; groups: GroupView[] }) {
  const [claimed, setClaimed] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  const toggle = (number: number) => {
    setClaimed((current) => {
      const next = new Set(current);
      if (next.has(number)) next.delete(number);
      else next.add(number);
      return next;
    });
  };

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch("/api/goals/placement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, steps: [...claimed] }),
      });
      if (response.ok) router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const given = groups.flatMap((g) => g.steps).filter((s) => s.done);
  const first = groups
    .flatMap((g) => g.steps)
    .find((step) => !step.done && !claimed.has(step.number));

  return (
    <>
      {groups.map((group) => (
        <section key={group.key} className="ladder-group">
          <h2 className="text-section-title">{group.title}</h2>
          <p className="text-description">{group.blurb}</p>
          <ul className="placement-list">
            {group.steps.map((step) => {
              const ticked = step.done || claimed.has(step.number);
              return (
                <li key={step.number}>
                  <label className={`placement-line${ticked ? " is-ticked" : ""}`}>
                    <input
                      type="checkbox"
                      checked={ticked}
                      disabled={step.done}
                      onChange={() => toggle(step.number)}
                    />
                    <span className="placement-number">{step.number}</span>
                    <span className="placement-title">{step.title}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <footer className="placement-footer">
        <p className="text-description">
          {first
            ? `You would start at step ${first.number} — ${first.title}.`
            : "Every step ticked. Nothing left to start."}
        </p>
        <p className="field-hint">
          {given.length} steps come already done, and this runs once. What you tick here is
          recorded as claimed rather than proved, because it was never proved to anybody.
        </p>
        <Button variant="primary" onClick={() => void submit()} disabled={busy}>
          This is where I am
        </Button>
      </footer>
    </>
  );
}

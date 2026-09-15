"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ACTIVE_LIMIT, activeSteps, blockedReason, type GroupView, type StepView } from "@/lib/goals";
import { Button } from "../Button";
import { StepCard } from "./StepCard";

export type StarredItem = {
  clientId: string;
  label: string;
  stepNumber: number;
  attempts: number;
  lastTriedOn: string | null;
};

/**
 * The ladder: seven groups, what is underway, and the problems that beat you.
 *
 * There is no total anywhere on this page and no percentage. What it says is
 * which group you are in, how far through that group you are, and what you are
 * working on — because "step 7 of The Build" is a thing you can act on and
 * "14% of the way to being a mathematician" is a thing that only makes the
 * next problem set feel pointless.
 *
 * A locked group is still shown, titled, with its steps listed. Hiding it
 * would make the road look shorter than it is, and the point of a map is not
 * to be encouraging.
 */
export function GoalLadder({
  slug,
  groups,
  starred,
}: {
  slug: string;
  groups: GroupView[];
  starred: StarredItem[];
}) {
  const [open, setOpen] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const active = activeSteps(groups);

  const act = async (step: number, action: "start" | "pass" | "abandon") => {
    setError(null);
    const response = await fetch("/api/goals/steps", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug, step, action }),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      setError(body?.error ?? "That did not work.");
      return;
    }
    router.refresh();
  };

  return (
    <>
      <section className="ladder-active">
        <h2 className="text-section-title">
          Underway · {active.length} of {ACTIVE_LIMIT}
        </h2>
        {active.length === 0 ? (
          <p className="text-description">
            Nothing started. Open a step below and begin it.
          </p>
        ) : (
          <ul className="ladder-active-list">
            {active.map((step) => (
              <li key={step.number}>
                <button
                  type="button"
                  className="ladder-active-line"
                  onClick={() => setOpen(step.number)}
                >
                  <span className="ladder-number">{step.number}</span>
                  <span className="ladder-title">{step.title}</span>
                  <span className="ladder-progress">
                    {step.met.size} of {step.proof?.length ?? 0} proved
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {error && <p className="field-error">{error}</p>}

      {groups.map((group) => (
        <section key={group.key} className={`ladder-group${group.open ? "" : " is-locked"}`}>
          <header className="ladder-group-head">
            <h2 className="text-section-title">{group.title}</h2>
            <span className="ladder-group-count">
              {group.open ? `${group.passed} of ${group.total}` : "Locked"}
            </span>
          </header>
          <p className="text-description">{group.blurb}</p>

          <ul className="ladder-list">
            {group.steps.map((step) => (
              <LadderLine
                key={step.number}
                step={step}
                blocked={blockedReason(groups, step)}
                onOpen={() => setOpen(step.number)}
                onStart={() => void act(step.number, "start")}
              />
            ))}
          </ul>
        </section>
      ))}

      {open !== null && (
        <StepCard
          slug={slug}
          step={groups.flatMap((g) => g.steps).find((s) => s.number === open)!}
          starred={starred.filter((s) => s.stepNumber === open)}
          onClose={() => setOpen(null)}
          onPass={() => void act(open, "pass")}
          onAbandon={() => void act(open, "abandon")}
        />
      )}

      <section className="ladder-starred">
        <h2 className="text-section-title">Starred</h2>
        <p className="text-description">
          The problems that beat you. They come back once a week, book closed, and a star clears
          only when you produce it cold.
        </p>
        {starred.length === 0 ? (
          <p className="field-hint">Nothing starred. Either the term has been kind, or you are not marking them.</p>
        ) : (
          <ul className="starred-list">
            {starred.map((item) => (
              <li key={item.clientId} className="starred-line">
                <span className="starred-step">{item.stepNumber}</span>
                <span className="starred-label">{item.label}</span>
                <span className="starred-meta">
                  {item.attempts === 0
                    ? "not tried again"
                    : `beat you ${item.attempts} ${item.attempts === 1 ? "time" : "times"}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function LadderLine({
  step,
  blocked,
  onOpen,
  onStart,
}: {
  step: StepView;
  blocked: string | null;
  onOpen: () => void;
  onStart: () => void;
}) {
  return (
    <li className={`ladder-line is-${step.state}`}>
      <span className="ladder-dot" aria-hidden="true" />
      <span className="ladder-number">{step.number}</span>
      <button type="button" className="ladder-title" onClick={onOpen} disabled={!step.authored}>
        {step.title}
      </button>
      {step.state === "open" && step.authored && (
        <Button variant="ghost" onClick={onStart} disabled={blocked !== null} title={blocked ?? undefined}>
          Begin
        </Button>
      )}
      {step.state === "open" && !step.authored && (
        // Titles only, this far out. Writing step 43 before step 20 has been
        // walked produces fiction, and a novice cannot tell fiction from a plan.
        <span className="ladder-unwritten">not written yet</span>
      )}
    </li>
  );
}

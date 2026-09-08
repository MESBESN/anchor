"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { proofComplete, type StepView } from "@/lib/goals";
import { localDateString } from "@/lib/work";
import { Button } from "../Button";
import type { StarredItem } from "./GoalLadder";

/**
 * One step, in full: what it trains, what to read, how to work it, the two
 * drills, and the proof.
 *
 * The proof is the only part that decides anything. A step passes when every
 * criterion is true and not before — there is no override, because the
 * criteria are the definition of the step and an escape hatch would turn them
 * into a suggestion.
 *
 * Each criterion is written to use material you have not worked and to want
 * several varied instances. That is not thoroughness for its own sake: a
 * single fixed criterion can be satisfied by overfitting to it, and twenty
 * hours spent on the one problem in the criterion buys you that problem rather
 * than the skill.
 */
export function StepCard({
  slug,
  step,
  starred,
  onClose,
  onPass,
  onAbandon,
}: {
  slug: string;
  step: StepView;
  starred: StarredItem[];
  onClose: () => void;
  onPass: () => void;
  onAbandon: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState("");
  const router = useRouter();

  const toggle = async (index: number, met: boolean) => {
    await fetch("/api/goals/criteria", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug, step: step.number, index, met }),
    });
    router.refresh();
  };

  const star = async () => {
    const trimmed = label.trim();
    if (!trimmed) return;
    await fetch("/api/goals/starred", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientId: crypto.randomUUID(),
        slug,
        step: step.number,
        label: trimmed,
      }),
    });
    setLabel("");
    setAdding(false);
    router.refresh();
  };

  const tried = async (clientId: string, cleared: boolean) => {
    await fetch("/api/goals/starred", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId, cleared, triedOn: localDateString() }),
    });
    router.refresh();
  };

  return (
    <article className="step-card">
      <header className="step-card-head">
        <div>
          <p className="step-card-number">Step {step.number}</p>
          <h2 className="text-section-title">{step.title}</h2>
          {step.course && <p className="field-hint">{step.course}</p>}
        </div>
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
      </header>

      {step.trains && (
        <section className="step-section">
          <h3 className="field-label">What this trains</h3>
          {step.trains.map((line, i) => (
            <p key={i} className="step-prose">
              {line}
            </p>
          ))}
        </section>
      )}

      {step.material && (
        <section className="step-section">
          <h3 className="field-label">Material</h3>
          <p className="step-prose">
            Course notes first. Those are what you get examined on. Then pick one — not both.
          </p>
          <ul className="step-list">
            {step.material.map((book, i) => (
              <li key={i}>
                <span className="step-book">{book.text}</span>
                <span className="step-book-note">{book.note}</span>
              </li>
            ))}
          </ul>
          {step.materialNote && <p className="field-hint">{step.materialNote}</p>}
        </section>
      )}

      {step.approach && (
        <section className="step-section">
          <h3 className="field-label">How to work this step</h3>
          <p className="field-hint">Read once. Nothing here is scheduled.</p>
          <ul className="step-list">
            {step.approach.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </section>
      )}

      {step.drills && (
        <section className="step-section">
          <h3 className="field-label">Drills</h3>
          <ol className="step-drills">
            {step.drills.map((drill, i) => (
              <li key={i}>
                <span className="step-drill-cadence">{drill.cadence}</span>
                <span>{drill.text}</span>
              </li>
            ))}
            <li>
              <span className="step-drill-cadence">yours</span>
              <span>One of your own, added when you start the step.</span>
            </li>
          </ol>
        </section>
      )}

      {step.proof && (
        <section className="step-section">
          <h3 className="field-label">Proof</h3>
          <p className="field-hint">
            Problems you have not seen before. Nothing from your course sheets.
          </p>
          <ul className="step-proof">
            {step.proof.map((criterion, index) => (
              <li key={index}>
                <label className={step.met.has(index) ? "is-met" : undefined}>
                  <input
                    type="checkbox"
                    checked={step.met.has(index)}
                    disabled={step.state !== "active"}
                    onChange={(event) => void toggle(index, event.target.checked)}
                  />
                  <span>{criterion}</span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="step-section">
        <h3 className="field-label">Starred here</h3>
        {starred.length === 0 && (
          <p className="field-hint">Nothing starred from this step yet.</p>
        )}
        <ul className="step-list">
          {starred.map((item) => (
            <li key={item.clientId} className="step-starred">
              <span>{item.label}</span>
              <span className="starred-meta">
                {item.attempts === 0 ? "not tried again" : `${item.attempts} attempts`}
              </span>
              {step.state === "active" && (
                <span className="step-starred-actions">
                  <Button variant="ghost" onClick={() => void tried(item.clientId, true)}>
                    Got it cold
                  </Button>
                  <Button variant="ghost" onClick={() => void tried(item.clientId, false)}>
                    Beat me again
                  </Button>
                </span>
              )}
            </li>
          ))}
        </ul>

        {step.state === "active" &&
          (adding ? (
            <div className="person-inline-form">
              <input
                autoFocus
                value={label}
                placeholder="The problem that beat you"
                onChange={(event) => setLabel(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void star();
                  if (event.key === "Escape") setAdding(false);
                }}
              />
              <Button variant="primary" onClick={() => void star()}>
                Star it
              </Button>
            </div>
          ) : (
            <Button variant="ghost" onClick={() => setAdding(true)}>
              Star a problem
            </Button>
          ))}
      </section>

      {step.state === "active" && (
        <footer className="step-card-foot">
          <Button
            variant="primary"
            onClick={onPass}
            disabled={!proofComplete(step)}
            title={proofComplete(step) ? undefined : "Every criterion has to be true first."}
          >
            This step is done
          </Button>
          <Button variant="ghost" onClick={onAbandon}>
            Put it back down
          </Button>
        </footer>
      )}
    </article>
  );
}

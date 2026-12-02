"use client";

import { useEffect, useState } from "react";
import type { HabitView } from "@/lib/habits";
import { dayLabel, nudge, progressLine, type GoalStatus, type HabitGoal } from "@/lib/habitGoal";
import { Button } from "./Button";

// The pieces a habit with a goal adds to the list and the detail page. The
// arithmetic is lib/habitGoal.ts, the phone's GoalMath.kt in TypeScript.

/**
 * The bar to the finish line, in the site's blues. It fills from empty when it
 * first appears and glides when a day is logged; a slow shine runs along it,
 * and at the finish line it glows. Reduced motion keeps only the fill.
 */
export function GoalBar({ progress, total, reached = false, dimmed = false }: { progress: number; total: number; reached?: boolean; dimmed?: boolean }) {
  const target = total > 0 ? Math.min(1, progress / total) : 0;
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(target));
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return (
    <span
      className={`goal-bar${reached ? " goal-bar-reached" : ""}${dimmed ? " goal-bar-dim" : ""}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={Math.min(progress, total)}
      aria-label={`${Math.min(progress, total)} of ${total}`}
    >
      <span className="goal-bar-fill" style={{ width: `${shown * 100}%` }} />
    </span>
  );
}

/** Where a goal stands: the line, a bar to the finish, and what today needs. */
export function GoalSummary({ goal, status, dimmed = false }: { goal: HabitGoal; status: GoalStatus; dimmed?: boolean }) {
  const line = dimmed ? null : nudge(goal, status);
  const urgent = status.catchUp !== null || status.offPlan;
  return (
    <span className="habit-goal">
      <span className={`habit-goal-line${status.reached ? " habit-goal-reached" : ""}`}>{progressLine(goal, status)}</span>
      {goal.total !== null && <GoalBar progress={status.progress} total={goal.total} reached={status.reached} dimmed={dimmed} />}
      {line && <span className={`habit-goal-nudge${urgent ? " habit-goal-urgent" : ""}`}>{line}</span>}
    </span>
  );
}

/** Today's figure, typed: the day's whole amount, and 0 takes the day back. */
export function AmountEditor({
  goal,
  logged,
  onSave,
  onCancel,
}: {
  goal: HabitGoal;
  logged: number;
  onSave: (amount: number) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(String(logged > 0 ? logged : goal.daily));
  const amount = Number(value);
  const ok = value !== "" && Number.isInteger(amount) && amount >= 0;
  return (
    <form
      className="habit-amount"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onSave(amount);
      }}
    >
      <label className="field-label" htmlFor="habit-amount-input">
        How many {goal.unit} today?
      </label>
      <div className="habit-amount-row">
        <input
          id="habit-amount-input"
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <Button variant="primary" type="submit" disabled={!ok}>
          Save
        </Button>
        <Button variant="ghost" type="button" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      <span className="field-hint">The daily goal is {goal.daily}. 0 takes today back.</span>
    </form>
  );
}

/** The finish line: put it on the shelf, or start the next one on the same habit. */
export function FinishPanel({
  habit,
  goal,
  onDone,
  onCancel,
}: {
  habit: HabitView;
  goal: HabitGoal;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [next, setNext] = useState(false);
  const [title, setTitle] = useState("");
  const [daily, setDaily] = useState(String(goal.daily));
  const [total, setTotal] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function finish(withNext: boolean) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/habits/${habit.clientId}/finish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          localDate: today(),
          ...(withNext ? { nextTitle: title, next: { daily, unit: goal.unit, total: total || null } } : {}),
        }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Couldn't save that.");
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save that.");
      setBusy(false);
    }
  }

  return (
    <div className="habit-finish">
      <div className="habit-finish-trophy" aria-hidden="true">
        🏆
      </div>
      {!next ? (
        <>
          <p className="habit-finish-title">You did it!</p>
          <p className="field-hint">
            {habit.title}: {goal.total} {goal.unit}, started {dayLabel(goal.startedOn)}.
          </p>
          <div className="habit-editor-actions">
            <Button variant="primary" disabled={busy} onClick={() => setNext(true)}>
              Next one
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => finish(false)}>
              Finish
            </Button>
            <Button variant="ghost" disabled={busy} onClick={onCancel}>
              Not yet
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="habit-finish-title">The next one</p>
          <label className="field">
            <span className="field-label">What you will do</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={habit.title} />
          </label>
          <div className="habit-goal-fields">
            <label className="field">
              <span className="field-label">Every day</span>
              <input type="number" inputMode="numeric" min={1} value={daily} onChange={(e) => setDaily(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">In all ({goal.unit})</span>
              <input type="number" inputMode="numeric" min={1} value={total} onChange={(e) => setTotal(e.target.value)} placeholder="Optional" />
            </label>
          </div>
          <div className="habit-editor-actions">
            <Button variant="primary" disabled={busy || !(Number(daily) > 0)} onClick={() => finish(true)}>
              Start it
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => setNext(false)}>
              Back
            </Button>
          </div>
        </>
      )}
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}

export type GoalDraft = { daily: string; unit: string; total: string; base: string };

export const EMPTY_GOAL: GoalDraft = { daily: "", unit: "", total: "", base: "" };

/** The goal a form describes, or null while the daily amount or unit is missing. */
export function goalFromDraft(d: GoalDraft): { daily: number; unit: string; total: number | null; base: number } | null {
  const daily = Number(d.daily);
  if (!Number.isInteger(daily) || daily <= 0 || !d.unit.trim()) return null;
  const total = Number(d.total);
  const hasTotal = Number.isInteger(total) && total > 0;
  const base = Number(d.base);
  return {
    daily,
    unit: d.unit.trim(),
    total: hasTotal ? total : null,
    base: hasTotal && Number.isInteger(base) && base > 0 ? Math.min(base, total) : 0,
  };
}

/** Daily amount, unit, finish line and what is already done: the goal half of a habit form. */
export function GoalFields({ draft, onChange, showBase = true }: { draft: GoalDraft; onChange: (d: GoalDraft) => void; showBase?: boolean }) {
  const set = (key: keyof GoalDraft) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...draft, [key]: e.target.value });
  const goal = goalFromDraft(draft);
  const days = goal?.total ? Math.ceil(Math.max(0, goal.total - goal.base) / goal.daily) : null;
  return (
    <>
      <div className="habit-goal-fields">
        <label className="field">
          <span className="field-label">Every day</span>
          <input type="number" inputMode="numeric" min={1} value={draft.daily} onChange={set("daily")} placeholder="10" />
        </label>
        <label className="field">
          <span className="field-label">Unit</span>
          <input value={draft.unit} maxLength={20} onChange={set("unit")} placeholder="pages" />
        </label>
      </div>
      <div className="habit-goal-fields">
        <label className="field">
          <span className="field-label">The finish line</span>
          <input type="number" inputMode="numeric" min={1} value={draft.total} onChange={set("total")} placeholder="Optional, like 320" />
        </label>
        {showBase && draft.total && (
          <label className="field">
            <span className="field-label">Already done</span>
            <input type="number" inputMode="numeric" min={0} value={draft.base} onChange={set("base")} placeholder="0" />
          </label>
        )}
      </div>
      {days !== null && goal && (
        <p className="field-hint habit-goal-plan">
          {days === 0 ? "Already there." : `At ${goal.daily} a day, that is ${days} day${days === 1 ? "" : "s"}.`}
        </p>
      )}
    </>
  );
}

/** Every goal carried to its finish line. */
export function FinishedShelf({ habits }: { habits: HabitView[] }) {
  const finished = habits.flatMap((h) => h.finishedGoals).sort((a, b) => b.doneOn.localeCompare(a.doneOn));
  if (finished.length === 0) return null;
  return (
    <>
      <div className="text-section-heading" style={{ marginTop: "var(--space-8)" }}>
        Finished
      </div>
      <div className="habit-list">
        {finished.map((f) => (
          <div key={f.clientId} className="habit-row habit-finished">
            <span className="habit-finished-trophy" aria-hidden="true">
              🏆
            </span>
            <span className="habit-body">
              <span className="habit-title">{f.title}</span>
              <span className="habit-meta">
                {f.total !== null && `${f.total} ${f.unit} · `}
                {dayLabel(f.startedOn)} → {dayLabel(f.doneOn)}
              </span>
            </span>
          </div>
        ))}
      </div>
    </>
  );
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { HabitView } from "@/lib/habits";
import { Button } from "./Button";
import { PageHeader } from "./PageHeader";
import { formatDate } from "./formatDate";
import { goalStatus, type GoalLogs } from "@/lib/habitGoal";
import { GoalFields, GoalSummary, goalFromDraft, type GoalDraft } from "./HabitGoal";

type Bump = "patch" | "minor" | "major";

const BUMPS: { value: Bump; label: string; hint: string }[] = [
  { value: "patch", label: "Wording", hint: "Same promise, said better" },
  { value: "minor", label: "Refinement", hint: "Sharper, or a bit more" },
  { value: "major", label: "Rethink", hint: "A different commitment" },
];

/**
 * Editing here appends a version; it never replaces one.
 *
 * The entries in this app cannot be changed at all, because the past cannot. A
 * habit points the other way, at what you intend to keep doing, so it is
 * allowed to improve — what is not allowed is for the older intention to
 * disappear as if you had always meant this.
 */
export function HabitDetail({
  habit,
  days,
  logs,
  linkedEntry,
}: {
  habit: HabitView;
  days: string[];
  logs: GoalLogs;
  linkedEntry: { quote: string; author: string | null; lesson: string } | null;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(habit.title);
  const [note, setNote] = useState(habit.note ?? "");
  const [atTime, setAtTime] = useState(habit.atTime ?? "");
  const [bump, setBump] = useState<Bump>("patch");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const initialDraft: GoalDraft = {
    daily: String(habit.goal?.daily ?? ""),
    unit: habit.goal?.unit ?? "",
    total: habit.goal?.total ? String(habit.goal.total) : "",
    base: String(habit.goal?.base ?? 0),
  };
  const [draft, setDraft] = useState<GoalDraft>(initialDraft);
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => {
    const d = new Date();
    setToday(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
  }, []);
  const status = habit.goal && today ? goalStatus(habit.goal, logs, today) : null;

  async function save() {
    if (!title.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/habits/${habit.clientId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          note,
          bump,
          atTime: atTime || null,
          ...(habit.goal ? { goal: goalFromDraft(draft), localDate: today ?? undefined } : {}),
        }),
      });
      if (!res.ok) throw new Error("Couldn't save that change.");
      setEditing(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save that change.");
    } finally {
      setBusy(false);
    }
  }

  async function setArchived(archived: boolean) {
    setBusy(true);
    try {
      await fetch(`/api/habits/${habit.clientId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archived }),
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  /**
   * Deleting for real, unlike stopping. Two clicks rather than a dialog: the
   * confirm is the button changing its own mind, so nothing is thrown over the
   * page and nothing is one stray Enter away from gone.
   */
  async function remove() {
    setBusy(true);
    try {
      const res = await fetch(`/api/habits/${habit.clientId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Couldn't delete that habit.");
      router.push("/habits");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't delete that habit.");
      setBusy(false);
    }
  }

  return (
    <>
      <Link href="/habits" className="page-back">
        Back to habits
      </Link>

      <PageHeader
        title={habit.title}
        description={`${habit.atTime ? `${habit.atTime} · ` : ""}v${habit.version} · ${days.length} day${
          days.length === 1 ? "" : "s"
        } recorded`}
      />

      {habit.goal && !editing && (
        <div className="habit-source">
          <div className="entry-card-disclosure-field-label">
            {habit.goal.daily} {habit.goal.unit} a day
          </div>
          {status && <GoalSummary goal={habit.goal} status={status} dimmed={habit.archived} />}
        </div>
      )}

      {habit.note && !editing && <p className="text-body">{habit.note}</p>}

      {linkedEntry && (
        <div className="habit-source">
          <div className="entry-card-disclosure-field-label">The lesson behind it</div>
          <p className="entry-card-quote">&ldquo;{linkedEntry.quote}&rdquo;</p>
          {linkedEntry.author && <p className="entry-card-author">— {linkedEntry.author}</p>}
          <p className="entry-card-disclosure-field-body">{linkedEntry.lesson}</p>
        </div>
      )}

      {editing ? (
        <div className="habit-editor">
          <label className="field">
            <span className="field-label">What you will do</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Why, if it needs saying</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Time of day</span>
            <input type="time" value={atTime} onChange={(e) => setAtTime(e.target.value)} />
            <span className="field-hint">
              The phone reminds you then if it is not done. Changing it counts as a change to the
              promise, so it is recorded in the version history like anything else.
            </span>
          </label>
          {habit.goal && (
            <>
              <GoalFields draft={draft} onChange={setDraft} showBase={false} />
              <p className="field-hint">Changing the numbers draws the plan again from today.</p>
            </>
          )}

          <div className="field-label" style={{ marginTop: "var(--space-4)" }}>
            What kind of change is this
          </div>
          <p className="field-hint">
            Only you know whether this is a correction or a different promise — the app cannot
            tell from the words.
          </p>
          <div className="bump-options">
            {BUMPS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`bump-option${bump === option.value ? " bump-option-selected" : ""}`}
                onClick={() => setBump(option.value)}
              >
                <span className="bump-option-label">{option.label}</span>
                <span className="bump-option-version">v{nextVersion(habit.version, option.value)}</span>
                <span className="bump-option-hint">{option.hint}</span>
              </button>
            ))}
          </div>

          {error && <p className="field-error">{error}</p>}

          <div className="habit-editor-actions">
            <Button variant="primary" onClick={save} disabled={busy || !title.trim()}>
              Save as v{nextVersion(habit.version, bump)}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setTitle(habit.title);
                setNote(habit.note ?? "");
                setDraft(initialDraft);
                setEditing(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="habit-editor-actions">
          <Button variant="primary" onClick={() => setEditing(true)}>
            Improve it
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => setArchived(!habit.archived)}>
            {habit.archived ? "Start again" : "Stop this"}
          </Button>
          {confirming ? (
            <>
              <Button variant="danger-ghost" disabled={busy} onClick={remove}>
                Delete for good
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>
                Keep it
              </Button>
            </>
          ) : (
            <Button variant="ghost" disabled={busy} onClick={() => setConfirming(true)}>
              Delete
            </Button>
          )}
        </div>
      )}

      {habit.history.length > 1 && (
        <>
          <div className="text-section-heading" style={{ marginTop: "var(--space-8)" }}>
            How it has changed
          </div>
          <div className="version-list">
            {habit.history.map((version) => (
              <div key={version.clientId} className="version-row">
                <div className="version-tag">v{version.version}</div>
                <div>
                  <p className="text-body">{version.title}</p>
                  {version.atTime && <p className="entry-card-disclosure-field-body">at {version.atTime}</p>}
                  {version.note && <p className="entry-card-disclosure-field-body">{version.note}</p>}
                  <p className="version-date">{formatDate(version.createdAt)}</p>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}

/** Shows what the number will become, so the choice is concrete. */
function nextVersion(current: string, bump: Bump): string {
  const [major = 0, minor = 0, patch = 0] = current.split(".").map((n) => Number(n) || 0);
  if (bump === "major") return `${major + 1}.0.0`;
  if (bump === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

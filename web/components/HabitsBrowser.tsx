"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { HabitView } from "@/lib/habits";
import { localDateString } from "@/lib/habits";
import { Button } from "./Button";
import { EmptyState } from "./EmptyState";
import { SearchField } from "./SearchField";
import { SegmentedControl } from "./SegmentedControl";
import { CheckIcon } from "./icons";

type Filter = "active" | "stopped";

export type LinkableEntry = { clientId: string; lesson: string };

/**
 * The day is computed here rather than on the server, and only after mount:
 * rendering it during SSR would bake the server's date into the HTML and give
 * a viewer in another timezone the wrong day.
 */
export function HabitsBrowser({
  habits,
  completionDates,
  entries,
}: {
  habits: HabitView[];
  completionDates: Record<string, string[]>;
  entries: LinkableEntry[];
}) {
  const [today, setToday] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("active");
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const router = useRouter();

  useEffect(() => setToday(localDateString()), []);

  // Ticking a box has to feel immediate. Waiting for the round trip and the
  // server re-render left the checkmark looking like it had not registered,
  // so the click is reflected locally at once and the server confirms after.
  const [optimistic, setOptimistic] = useState<Record<string, boolean>>({});

  const doneToday = useMemo(() => {
    if (!today) return new Set<string>();
    const fromServer = Object.entries(completionDates)
      .filter(([, dates]) => dates.includes(today))
      .map(([clientId]) => clientId);
    const set = new Set(fromServer);
    for (const [clientId, done] of Object.entries(optimistic)) {
      if (done) set.add(clientId);
      else set.delete(clientId);
    }
    return set;
  }, [completionDates, today, optimistic]);

  const activeCount = habits.filter((h) => !h.archived).length;
  const stoppedCount = habits.filter((h) => h.archived).length;

  const filtered = useMemo(() => {
    const byStatus = habits.filter((h) => (filter === "stopped" ? h.archived : !h.archived));
    const q = query.trim().toLowerCase();
    if (!q) return byStatus;
    return byStatus.filter(
      (h) => h.title.toLowerCase().includes(q) || (h.note ?? "").toLowerCase().includes(q),
    );
  }, [habits, filter, query]);

  async function toggle(habit: HabitView) {
    if (!today) return;
    const next = !doneToday.has(habit.clientId);
    setOptimistic((current) => ({ ...current, [habit.clientId]: next }));
    setBusy(habit.clientId);
    try {
      const res = await fetch(`/api/habits/${habit.clientId}/completion`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ localDate: today, done: next }),
      });
      if (!res.ok) throw new Error("failed");
      router.refresh();
    } catch {
      // Put it back rather than leave a checkmark that means nothing.
      setOptimistic((current) => ({ ...current, [habit.clientId]: !next }));
    } finally {
      setBusy(null);
    }
  }

  if (habits.length === 0) {
    return (
      <>
        {adding ? (
          <NewHabit entries={entries} onDone={() => { setAdding(false); router.refresh(); }} onCancel={() => setAdding(false)} />
        ) : (
          <EmptyState
            icon={<CheckIcon size={20} />}
            title="No habits yet"
            body="A habit is usually a lesson you stopped needing to be reminded of. Every day, no exceptions."
            action={<Button variant="primary" onClick={() => setAdding(true)}>New habit</Button>}
          />
        )}
      </>
    );
  }

  return (
    <>
      <div className="toolbar">
        <SearchField value={query} onChange={setQuery} label="Search habits" placeholder="Search habits" />
        <SegmentedControl
          label="Filter by status"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "active", label: "Active", count: activeCount },
            { value: "stopped", label: "Stopped", count: stoppedCount },
          ]}
        />
      </div>

      {adding ? (
        <NewHabit entries={entries} onDone={() => { setAdding(false); router.refresh(); }} onCancel={() => setAdding(false)} />
      ) : (
        <div style={{ marginBottom: "var(--space-4)" }}>
          <Button variant="secondary" onClick={() => setAdding(true)}>
            New habit
          </Button>
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState icon={<CheckIcon size={20} />} title="Nothing matches" body="Try a different search." />
      ) : (
        <div className="habit-list">
          {filtered.map((habit) => {
            const done = doneToday.has(habit.clientId);
            const streak = today ? streakLength(completionDates[habit.clientId] ?? [], today) : 0;
            return (
              <div key={habit.clientId} className="habit-row">
                <button
                  type="button"
                  className={`habit-check${done ? " habit-check-done" : ""}`}
                  aria-pressed={done}
                  aria-label={done ? `Undo ${habit.title}` : `Mark ${habit.title} done`}
                  disabled={habit.archived || busy === habit.clientId || !today}
                  onClick={() => toggle(habit)}
                >
                  {done && <CheckIcon size={14} />}
                </button>

                <Link href={`/habits/${habit.clientId}`} className="habit-body">
                  <span className="habit-title">{habit.title}</span>
                  <span className="habit-meta">
                    {habit.atTime && <span className="habit-time">{habit.atTime}</span>}
                    v{habit.version}
                    {streak > 0 && !habit.archived && (
                      <> · {streak} day{streak === 1 ? "" : "s"} running</>
                    )}
                    {habit.archived && <> · stopped</>}
                    {habit.entryClientId && <> · from a lesson</>}
                  </span>
                </Link>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

function NewHabit({
  entries,
  onDone,
  onCancel,
}: {
  entries: LinkableEntry[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [atTime, setAtTime] = useState("");
  const [entryClientId, setEntryClientId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/habits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, note, atTime: atTime || null, entryClientId }),
      });
      if (!res.ok) throw new Error("Couldn't save that habit.");
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save that habit.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="habit-editor">
      <label className="field">
        <span className="field-label">What you will do</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Walk thirty minutes" />
      </label>
      <label className="field">
        <span className="field-label">Why, if it needs saying</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
      </label>
      <label className="field">
        <span className="field-label">Time of day</span>
        <input type="time" value={atTime} onChange={(e) => setAtTime(e.target.value)} />
        {/* No reminder fires at it. The app pushes one thing at you at a time
            and a daily nag would be exactly the pile-up it avoids — this is
            for your own ordering. */}
        <span className="field-hint">Optional, and it never sends a notification. It orders the list.</span>
      </label>

      {entries.length > 0 && (
        <div className="field">
          <span className="field-label">From a lesson</span>
          <p className="field-hint" style={{ marginTop: 0, marginBottom: "var(--space-2)" }}>
            Most habits are a lesson you stopped needing reminding of. Some are just things you
            do — leave this alone for those.
          </p>
          <div className="link-options">
            {entries.map((entry) => (
              <button
                key={entry.clientId}
                type="button"
                className={`link-option${entryClientId === entry.clientId ? " link-option-selected" : ""}`}
                onClick={() =>
                  setEntryClientId(entryClientId === entry.clientId ? null : entry.clientId)
                }
              >
                {entry.lesson}
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="field-hint">Starts at v0.0.0. You can improve the wording later without losing this one.</p>
      {error && <p className="field-error">{error}</p>}
      <div className="habit-editor-actions">
        <Button variant="primary" onClick={save} disabled={saving || !title.trim()}>
          Save
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/**
 * Consecutive days ending today, or ending yesterday when today is not done
 * yet — a streak should not read as broken merely because the day is young.
 */
function streakLength(dates: string[], today: string): number {
  const set = new Set(dates);
  const cursor = new Date(`${today}T00:00:00`);
  if (!set.has(today)) cursor.setDate(cursor.getDate() - 1);
  let count = 0;
  while (set.has(localDateString(cursor))) {
    count++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}

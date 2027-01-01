"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { HabitView } from "@/lib/habits";
import { localDateString } from "@/lib/habits";
import { useBanner } from "./Banner";
import { Button } from "./Button";
import { EmptyState } from "./EmptyState";
import { SearchField } from "./SearchField";
import { SegmentedControl } from "./SegmentedControl";
import { CheckIcon } from "./icons";
import { StreakBadge } from "./StreakFlame";
import { doneDays, goalStatus, nudge as goalNudge, progressLine, type GoalLogs } from "@/lib/habitGoal";
import { AmountEditor, EMPTY_GOAL, FinishedShelf, FinishPanel, GoalBar, GoalFields, goalFromDraft, type GoalDraft } from "./HabitGoal";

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
  completionLogs,
  entries,
}: {
  habits: HabitView[];
  completionDates: Record<string, string[]>;
  /** Each habit's amount per day; null is a plain tick. */
  completionLogs: Record<string, GoalLogs>;
  entries: LinkableEntry[];
}) {
  const [today, setToday] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("active");
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [order, setOrder] = useState<string[] | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => setToday(localDateString()), []);

  // Ticking a box has to feel immediate. Waiting for the round trip and the
  // server re-render left the checkmark looking like it had not registered,
  // so the click is reflected locally at once and the server confirms after.
  const [optimistic, setOptimistic] = useState<Record<string, boolean>>({});
  // The same for a goal's amount today: 0 means taken back.
  const [optimisticAmount, setOptimisticAmount] = useState<Record<string, number>>({});
  const [editingAmount, setEditingAmount] = useState<string | null>(null);
  const [finishing, setFinishing] = useState<string | null>(null);
  // One habit open at a time: the list stays one clean line per habit.
  const [open, setOpen] = useState<string | null>(null);

  /** A goal habit's days with today's optimistic figure folded in. */
  function logsFor(clientId: string): GoalLogs {
    const logs = { ...(completionLogs[clientId] ?? {}) };
    if (today && clientId in optimisticAmount) {
      if (optimisticAmount[clientId] > 0) logs[today] = optimisticAmount[clientId];
      else delete logs[today];
    }
    return logs;
  }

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
    // While a drag is in flight the local order wins, so rows follow the
    // pointer instead of snapping back until the server catches up.
    const arranged = order
      ? [...byStatus].sort((a, b) => order.indexOf(a.clientId) - order.indexOf(b.clientId))
      : byStatus;
    const q = query.trim().toLowerCase();
    if (!q) return arranged;
    return arranged.filter(
      (h) => h.title.toLowerCase().includes(q) || (h.note ?? "").toLowerCase().includes(q),
    );
  }, [habits, filter, query, order]);

  // Reordering only makes sense on the full, unfiltered list: dragging row 2
  // above row 5 of a search result says nothing about where they sit overall.
  const reorderable = filter === "active" && query.trim() === "";

  async function persistOrder(ids: string[]) {
    try {
      await fetch("/api/habits/order", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientIds: ids }),
      });
      router.refresh();
    } catch {
      // Drop the local arrangement and let the server's stand, rather than
      // showing an order that was never saved.
      setOrder(null);
    }
  }

  /**
   * Rearranges locally only. dragover fires continuously while the pointer
   * moves, so saving here would mean a request per pixel — the order is
   * written once, when the drag ends.
   */
  function moveTo(clientId: string, targetId: string) {
    if (clientId === targetId) return;
    setOrder((current) => {
      const ids = current ?? filtered.map((h) => h.clientId);
      const from = ids.indexOf(clientId);
      const to = ids.indexOf(targetId);
      if (from < 0 || to < 0) return ids;
      const next = [...ids];
      next.splice(to, 0, next.splice(from, 1)[0]);
      return next;
    });
  }

  /** Keyboard equivalent, so the order is not reachable only by dragging. */
  function nudge(clientId: string, direction: -1 | 1) {
    const current = filtered.map((h) => h.clientId);
    const from = current.indexOf(clientId);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= current.length) return;
    const next = [...current];
    [next[from], next[to]] = [next[to], next[from]];
    setOrder(next);
    void persistOrder(next);
  }

  /** A goal's day, saved: a tick is the daily amount, a typed figure the day's whole amount. */
  async function logAmount(habit: HabitView, amount: number) {
    if (!today || !habit.goal) return;
    const before = optimisticAmount[habit.clientId];
    setOptimisticAmount((current) => ({ ...current, [habit.clientId]: amount }));
    setBusy(habit.clientId);
    try {
      const res = await fetch(`/api/habits/${habit.clientId}/completion`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ localDate: today, amount }),
      });
      if (!res.ok) throw new Error("failed");
      router.refresh();
    } catch {
      setOptimisticAmount((current) => {
        const next = { ...current };
        if (before === undefined) delete next[habit.clientId];
        else next[habit.clientId] = before;
        return next;
      });
    } finally {
      setBusy(null);
    }
  }

  async function toggle(habit: HabitView) {
    if (!today) return;
    if (habit.goal) {
      const status = goalStatus(habit.goal, logsFor(habit.clientId), today);
      await logAmount(habit, status.doneToday ? 0 : Math.max(status.loggedToday, habit.goal.daily));
      return;
    }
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
          <NewHabit entries={entries} today={today} onDone={() => { setAdding(false); router.refresh(); }} onCancel={() => setAdding(false)} />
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
        <NewHabit entries={entries} today={today} onDone={() => { setAdding(false); router.refresh(); }} onCancel={() => setAdding(false)} />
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
          {filtered.map((habit, index) => {
            const logs = habit.goal ? logsFor(habit.clientId) : null;
            const status = habit.goal && logs && today ? goalStatus(habit.goal, logs, today) : null;
            const done = status ? status.doneToday : doneToday.has(habit.clientId);
            const days = habit.goal && logs ? doneDays(logs, habit.goal.daily) : completionDates[habit.clientId] ?? [];
            const streak = today ? streakLength(days, today) : 0;
            const isOpen = open === habit.clientId;
            const line = habit.goal && status ? goalNudge(habit.goal, status) : null;
            return (
              <div
                key={habit.clientId}
                className={`habit-row habit-card${isOpen ? " habit-card-open" : ""}${dragging === habit.clientId ? " habit-row-dragging" : ""}`}
                draggable={reorderable && !isOpen}
                onDragStart={() => setDragging(habit.clientId)}
                onDragEnd={() => {
                  setDragging(null);
                  if (order) void persistOrder(order);
                }}
                onDragOver={(e) => {
                  if (!reorderable || !dragging) return;
                  e.preventDefault();
                  if (dragging !== habit.clientId) moveTo(dragging, habit.clientId);
                }}
              >
                <div className="habit-line">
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

                  <button
                    type="button"
                    className="habit-head"
                    aria-expanded={isOpen}
                    aria-controls={`habit-details-${habit.clientId}`}
                    onClick={() => {
                      setOpen(isOpen ? null : habit.clientId);
                      setEditingAmount(null);
                      setFinishing(null);
                    }}
                  >
                    <span className="habit-title">{habit.title}</span>
                    {habit.goal && status ? (
                      <span className="habit-head-goal">
                        {habit.goal.total !== null && (
                          <GoalBar progress={status.progress} total={habit.goal.total} reached={status.reached} dimmed={habit.archived} />
                        )}
                        <span className={`habit-head-count${status.reached ? " habit-head-reached" : ""}`}>
                          {habit.goal.total !== null ? `${status.progress}/${habit.goal.total}` : `${status.progress} ${habit.goal.unit}`}
                        </span>
                      </span>
                    ) : (
                      streak > 0 && !habit.archived && (
                        <span className="habit-head-streak">
                          <StreakBadge streak={streak} lit={done} />
                        </span>
                      )
                    )}
                  </button>
                </div>

                <div className="habit-details" id={`habit-details-${habit.clientId}`} hidden={!isOpen}>
                  <p className="habit-meta">
                    {habit.atTime && <span className="habit-time">{habit.atTime}</span>}
                    v{habit.version}
                    {streak > 0 && !habit.archived && <> · {streak} day{streak === 1 ? "" : "s"} running</>}
                    {habit.archived && <> · stopped</>}
                    {habit.entryClientId && <> · from a lesson</>}
                    {habit.goal && <> · {habit.goal.daily} {habit.goal.unit} a day</>}
                  </p>
                  {habit.goal && status && (
                    <p className={`habit-goal-line${status.reached ? " habit-goal-reached" : ""}`}>{progressLine(habit.goal, status)}</p>
                  )}
                  {line && status && (
                    <p className={`habit-goal-nudge${status.catchUp !== null || status.offPlan ? " habit-goal-urgent" : ""}`}>{line}</p>
                  )}

                  <div className="habit-detail-actions">
                    {habit.goal && status && !habit.archived && (
                      status.reached ? (
                        <Button variant="primary" onClick={() => setFinishing(habit.clientId)}>
                          Finish line 🎉
                        </Button>
                      ) : (
                        <Button variant="secondary" disabled={busy === habit.clientId} onClick={() => setEditingAmount(editingAmount === habit.clientId ? null : habit.clientId)}>
                          Log {habit.goal.unit}
                        </Button>
                      )
                    )}
                    <Link href={`/habits/${habit.clientId}`} className="btn btn-ghost">
                      Open
                    </Link>
                    {reorderable && (
                      <span className="habit-move">
                        <button
                          type="button"
                          className="habit-move-btn"
                          aria-label={`Move ${habit.title} up`}
                          disabled={index === 0}
                          onClick={() => nudge(habit.clientId, -1)}
                        >
                          &uarr;
                        </button>
                        <button
                          type="button"
                          className="habit-move-btn"
                          aria-label={`Move ${habit.title} down`}
                          disabled={index === filtered.length - 1}
                          onClick={() => nudge(habit.clientId, 1)}
                        >
                          &darr;
                        </button>
                      </span>
                    )}
                  </div>

                  {habit.goal && status && editingAmount === habit.clientId && (
                    <AmountEditor
                      goal={habit.goal}
                      logged={status.loggedToday}
                      onCancel={() => setEditingAmount(null)}
                      onSave={(amount) => {
                        setEditingAmount(null);
                        void logAmount(habit, amount);
                      }}
                    />
                  )}
                  {habit.goal && finishing === habit.clientId && (
                    <FinishPanel
                      habit={habit}
                      goal={habit.goal}
                      onCancel={() => setFinishing(null)}
                      onDone={() => {
                        setFinishing(null);
                        setOpen(null);
                        router.refresh();
                      }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {filter === "active" && !query.trim() && <FinishedShelf habits={habits} />}
    </>
  );
}

function NewHabit({
  entries,
  today,
  onDone,
  onCancel,
}: {
  entries: LinkableEntry[];
  today: string | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [kind, setKind] = useState<"plain" | "goal">("plain");
  const [draft, setDraft] = useState<GoalDraft>(EMPTY_GOAL);
  const goal = kind === "goal" ? goalFromDraft(draft) : null;
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [atTime, setAtTime] = useState("");
  const [entryClientId, setEntryClientId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const say = useBanner();

  async function save() {
    if (!title.trim() || (kind === "goal" && !goal)) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/habits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, note, atTime: atTime || null, entryClientId, goal, localDate: today ?? undefined }),
      });
      if (!res.ok) throw new Error("Couldn't save that habit.");
      say(`Habit added · ${title.trim()}`);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save that habit.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="habit-editor">
      <div style={{ marginBottom: "var(--space-4)" }}>
        <SegmentedControl
          label="Kind of habit"
          value={kind}
          onChange={setKind}
          options={[
            { value: "plain", label: "A habit" },
            { value: "goal", label: "A habit with a goal" },
          ]}
        />
      </div>
      <label className="field">
        <span className="field-label">What you will do</span>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={kind === "goal" ? "Read Atomic Habits" : "Walk thirty minutes"}
        />
      </label>
      {kind === "goal" && <GoalFields draft={draft} onChange={setDraft} />}
      <label className="field">
        <span className="field-label">Why, if it needs saying</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
      </label>
      <label className="field">
        <span className="field-label">Time of day</span>
        <input type="time" value={atTime} onChange={(e) => setAtTime(e.target.value)} />
        <span className="field-hint">
          {kind === "goal"
            ? "Optional. The phone reminds you then with today's amount, unless it is already done."
            : "Optional. It orders the list, and the phone reminds you then if it is not done."}
        </span>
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
        <Button variant="primary" onClick={save} disabled={saving || !title.trim() || (kind === "goal" && !goal)}>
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

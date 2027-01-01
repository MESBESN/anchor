"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { localDateString } from "@/lib/habits";
import { doneDays, type GoalLogs, type HabitGoal } from "@/lib/habitGoal";
import {
  isDone,
  isMilestone,
  leafDone,
  leaves,
  leftLabel,
  routineStreak,
  streak as streakOf,
  stepsLeft,
  timeLabel,
  wouldCycle,
  ROUTINE_TIMES,
  type RoutineTime,
  type RoutineWorld,
} from "@/lib/routines";
import type { Routine, RoutineCheck, RoutineItem } from "@/lib/routinesDb";
import { useBanner } from "./Banner";
import { Button } from "./Button";
import { SegmentedControl } from "./SegmentedControl";
import { CheckIcon } from "./icons";
import { StreakBadge, StreakFlame } from "./StreakFlame";

export type RoutineHabit = { clientId: string; title: string; archived: boolean; goal: HabitGoal | null };

function timeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    return null;
  }
}

async function routineOp(body: Record<string, unknown>): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch("/api/routines", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, error: typeof data?.error === "string" ? data.error : undefined };
}

/**
 * Routines at the top of the Habits page: one clean row each (flame and
 * streak, name, steps left); tapping a row opens its checklist underneath,
 * where every step carries its own small streak. Ticking a habit line ticks
 * the habit itself. "Edit" in the open routine changes it.
 *
 * Today is the browser's, worked out after mount, like the habit list.
 */
export function RoutinesSection({
  routines,
  items,
  checks,
  habits,
  completionDates,
  completionLogs,
}: {
  routines: Routine[];
  items: RoutineItem[];
  checks: RoutineCheck[];
  habits: RoutineHabit[];
  completionDates: Record<string, string[]>;
  completionLogs: Record<string, GoalLogs>;
}) {
  const router = useRouter();
  const say = useBanner();
  const [today, setToday] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [trail, setTrail] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  // Ticks shown at once; the server confirms after.
  const [stepTicks, setStepTicks] = useState<Record<string, boolean>>({});
  const [habitTicks, setHabitTicks] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => setToday(localDateString()), []);
  // A fresh server render supersedes what was guessed.
  useEffect(() => {
    setStepTicks({});
    setHabitTicks({});
  }, [checks, completionDates]);

  const world: RoutineWorld | null = useMemo(() => {
    if (!today) return null;
    const stepDays: Record<string, string[]> = {};
    for (const c of checks) if (c.kind === "step") (stepDays[c.target_client_id] ??= []).push(c.local_date);
    for (const [id, done] of Object.entries(stepTicks)) {
      const days = new Set(stepDays[id] ?? []);
      if (done) days.add(today);
      else days.delete(today);
      stepDays[id] = [...days];
    }
    const habitDays: Record<string, string[]> = {};
    for (const h of habits) {
      const days = new Set(h.goal ? doneDays(completionLogs[h.clientId] ?? {}, h.goal.daily) : completionDates[h.clientId] ?? []);
      if (h.clientId in habitTicks) {
        if (habitTicks[h.clientId]) days.add(today);
        else days.delete(today);
      }
      habitDays[h.clientId] = [...days];
    }
    return {
      routines: Object.fromEntries(
        routines.map((r) => [
          r.client_id,
          {
            id: r.client_id,
            archived: r.archived_at !== null,
            lines: items
              .filter((i) => i.routine_client_id === r.client_id)
              .map((i) => ({ id: i.client_id, kind: i.kind, habitId: i.habit_client_id, childId: i.child_routine_client_id })),
          },
        ]),
      ),
      stepDays,
      habitDays,
      activeHabits: habits.filter((h) => !h.archived).map((h) => h.clientId),
    };
  }, [today, routines, items, checks, habits, completionDates, completionLogs, stepTicks, habitTicks]);

  const recorded = useMemo(() => {
    const out: Record<string, string[]> = {};
    for (const c of checks) if (c.kind === "routine") (out[c.target_client_id] ??= []).push(c.local_date);
    return out;
  }, [checks]);

  const routineById = useMemo(() => new Map(routines.map((r) => [r.client_id, r])), [routines]);
  const habitById = useMemo(() => new Map(habits.map((h) => [h.clientId, h])), [habits]);

  function stateOf(id: string) {
    if (!world || !today) return { done: false, streak: 0, left: 0, total: 0 };
    const done = isDone(world, id, today);
    return {
      done,
      streak: routineStreak(recorded[id] ?? [], done, today),
      left: stepsLeft(world, id, today),
      total: leaves(world, id).length,
    };
  }

  /** The moment a routine becomes done: a word, bigger at 7 / 30 / 100. */
  function announce(before: Map<string, boolean>, after: RoutineWorld) {
    if (!today) return;
    for (const r of routines) {
      if (before.get(r.client_id) || !isDone(after, r.client_id, today)) continue;
      const n = routineStreak(recorded[r.client_id] ?? [], true, today);
      say(isMilestone(n) ? `${n} days in a row · ${r.name}` : `${r.name} · done`);
    }
  }

  function snapshot(): Map<string, boolean> {
    return new Map(routines.map((r) => [r.client_id, world && today ? isDone(world, r.client_id, today) : false]));
  }

  async function tickStep(itemId: string, done: boolean) {
    if (!today || !world) return;
    const before = snapshot();
    setStepTicks((t) => ({ ...t, [itemId]: done }));
    const days = new Set(world.stepDays[itemId] ?? []);
    if (done) days.add(today);
    else days.delete(today);
    announce(before, { ...world, stepDays: { ...world.stepDays, [itemId]: [...days] } });
    setBusy(itemId);
    const res = await routineOp({ op: "tick", clientId: itemId, localDate: today, done }).catch(() => ({ ok: false }));
    setBusy(null);
    if (!res.ok) setStepTicks((t) => ({ ...t, [itemId]: !done }));
    router.refresh();
  }

  async function tickHabit(habitId: string, done: boolean) {
    if (!today || !world) return;
    const before = snapshot();
    setHabitTicks((t) => ({ ...t, [habitId]: done }));
    const days = new Set(world.habitDays[habitId] ?? []);
    if (done) days.add(today);
    else days.delete(today);
    announce(before, { ...world, habitDays: { ...world.habitDays, [habitId]: [...days] } });
    setBusy(habitId);
    const ok = await fetch(`/api/habits/${habitId}/completion`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ localDate: today, done }),
    })
      .then((r) => r.ok)
      .catch(() => false);
    setBusy(null);
    if (!ok) setHabitTicks((t) => ({ ...t, [habitId]: !done }));
    router.refresh();
  }

  function toggleOpen(id: string) {
    if (open === id) {
      setOpen(null);
      setTrail([]);
    } else {
      setOpen(id);
      setTrail([id]);
    }
    setEditing(false);
  }

  const active = routines.filter((r) => r.archived_at === null);
  const stopped = routines.filter((r) => r.archived_at !== null);

  return (
    <section className="routines" aria-labelledby="routines-title">
      <div className="routines-head">
        <h2 id="routines-title">Routines</h2>
        {!creating && (
          <Button variant="ghost" onClick={() => setCreating(true)}>
            New routine
          </Button>
        )}
      </div>

      {creating && (
        <NewRoutine
          onCancel={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            setOpen(id);
            setTrail([id]);
            setEditing(true);
            router.refresh();
          }}
        />
      )}

      {routines.length === 0 && !creating && (
        <p className="field-hint" style={{ marginTop: 0 }}>
          A routine is a run of things you do together — Morning, Night. Steps, habits, even other routines.
        </p>
      )}

      <div className="habit-list">
        {[...active, ...stopped].map((r) => {
          const s = stateOf(r.client_id);
          const isOpen = open === r.client_id;
          const shownId = isOpen ? trail[trail.length - 1] ?? r.client_id : r.client_id;
          const shown = routineById.get(shownId) ?? r;
          return (
            <div key={r.client_id} className={`habit-row habit-card${isOpen ? " habit-card-open" : ""}`}>
              <div className="habit-line">
                <span className="routine-flame">
                  <StreakFlame streak={s.streak} lit={s.done} size={24} />
                </span>
                <button
                  type="button"
                  className="habit-head"
                  aria-expanded={isOpen}
                  aria-controls={`routine-${r.client_id}`}
                  onClick={() => toggleOpen(r.client_id)}
                >
                  <span className="habit-title">
                    {r.name}
                    <span className="routine-sub">
                      {timeLabel(r.time_of_day)}
                      {r.remind_at && <> · {r.remind_at}</>}
                      {s.streak > 0 && <> · {s.streak} day{s.streak === 1 ? "" : "s"}</>}
                      {r.archived_at && <> · stopped</>}
                    </span>
                  </span>
                  <span className={`routine-left${s.done ? " routine-left-done" : ""}`}>{leftLabel(s.left, s.total)}</span>
                </button>
              </div>

              {isOpen && world && today && (
                <div className="habit-details" id={`routine-${r.client_id}`}>
                  {trail.length > 1 && (
                    <p className="habit-meta">
                      <button type="button" className="routine-step-open" onClick={() => setTrail((t) => t.slice(0, -1))}>
                        ← {routineById.get(trail[trail.length - 2])?.name ?? "Back"}
                      </button>{" "}
                      · {shown.name}
                    </p>
                  )}
                  <Checklist
                    routine={shown}
                    items={items.filter((i) => i.routine_client_id === shown.client_id)}
                    world={world}
                    today={today}
                    editing={editing}
                    busy={busy}
                    habitById={habitById}
                    routineById={routineById}
                    recorded={recorded}
                    onTickStep={tickStep}
                    onTickHabit={tickHabit}
                    onOpenChild={(id) => {
                      setTrail((t) => [...t, id]);
                      setEditing(false);
                    }}
                    onChanged={() => router.refresh()}
                  />
                  {editing && (
                    <Editor
                      routine={shown}
                      routines={routines}
                      items={items}
                      habits={habits}
                      onChanged={() => router.refresh()}
                      onDeleted={() => {
                        if (trail.length > 1) setTrail((t) => t.slice(0, -1));
                        else setOpen(null);
                        setEditing(false);
                        router.refresh();
                      }}
                    />
                  )}
                  <div className="habit-detail-actions">
                    <Button variant={editing ? "primary" : "secondary"} onClick={() => setEditing(!editing)}>
                      {editing ? "Done editing" : "Edit"}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <h2 className="habits-head" style={{ marginTop: "var(--space-6)" }}>
        Habits
      </h2>
    </section>
  );
}

function Checklist({
  routine,
  items,
  world,
  today,
  editing,
  busy,
  habitById,
  routineById,
  recorded,
  onTickStep,
  onTickHabit,
  onOpenChild,
  onChanged,
}: {
  routine: Routine;
  items: RoutineItem[];
  world: RoutineWorld;
  today: string;
  editing: boolean;
  busy: string | null;
  habitById: Map<string, RoutineHabit>;
  routineById: Map<string, Routine>;
  recorded: Record<string, string[]>;
  onTickStep: (id: string, done: boolean) => void;
  onTickHabit: (id: string, done: boolean) => void;
  onOpenChild: (id: string) => void;
  onChanged: () => void;
}) {
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);

  const lines = items.filter((i) => {
    if (i.kind === "habit") return !!i.habit_client_id && habitById.get(i.habit_client_id)?.archived === false;
    if (i.kind === "routine") return !!i.child_routine_client_id && routineById.get(i.child_routine_client_id)?.archived_at === null;
    return true;
  });

  async function move(index: number, dir: -1 | 1) {
    const ids = lines.map((l) => l.client_id);
    const to = index + dir;
    if (to < 0 || to >= ids.length) return;
    [ids[index], ids[to]] = [ids[to], ids[index]];
    await routineOp({ op: "reorderItems", clientIds: ids });
    onChanged();
  }

  if (lines.length === 0) {
    return <p className="habit-meta">Nothing in it yet. {editing ? "Add a step below." : "Press Edit to add steps, habits or routines."}</p>;
  }

  return (
    <ul className="routine-steps">
      {lines.map((line, index) => {
        let title = line.title ?? "";
        let done = false;
        let streak = 0;
        let kind: string | null = null;
        if (line.kind === "step") {
          done = leafDone(world, { key: "", kind: "step", id: line.client_id }, today);
          streak = streakOf(world.stepDays[line.client_id] ?? [], today);
        } else if (line.kind === "habit") {
          const h = habitById.get(line.habit_client_id!)!;
          title = h.title;
          done = (world.habitDays[h.clientId] ?? []).includes(today);
          streak = streakOf(world.habitDays[h.clientId] ?? [], today);
          kind = "habit";
        } else {
          const child = routineById.get(line.child_routine_client_id!)!;
          title = child.name;
          done = isDone(world, child.client_id, today);
          streak = routineStreak(recorded[child.client_id] ?? [], done, today);
          kind = `routine · ${leftLabel(stepsLeft(world, child.client_id, today), leaves(world, child.client_id).length)}`;
        }
        const target = line.kind === "habit" ? line.habit_client_id! : line.client_id;
        return (
          <li key={line.client_id} className={`routine-step${done ? " routine-step-done" : ""}`}>
            {line.kind === "routine" ? (
              <span className="routine-flame" style={{ width: 28, height: 28 }}>
                <StreakFlame streak={streak} lit={done} size={18} />
              </span>
            ) : (
              <button
                type="button"
                className={`habit-check${done ? " habit-check-done" : ""}`}
                aria-pressed={done}
                aria-label={done ? `Undo ${title}` : `Tick ${title}`}
                disabled={editing || busy === target}
                onClick={() => (line.kind === "habit" ? onTickHabit(target, !done) : onTickStep(target, !done))}
              >
                {done && <CheckIcon size={12} />}
              </button>
            )}
            {renaming?.id === line.client_id ? (
              <form
                className="routine-add"
                style={{ flex: 1 }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (renaming.title.trim()) await routineOp({ op: "editItem", clientId: line.client_id, title: renaming.title });
                  setRenaming(null);
                  onChanged();
                }}
              >
                <input value={renaming.title} onChange={(e) => setRenaming({ id: line.client_id, title: e.target.value })} aria-label="Step name" autoFocus />
                <Button variant="primary" type="submit">
                  Save
                </Button>
              </form>
            ) : line.kind === "routine" && !editing ? (
              <button type="button" className="routine-step-title routine-step-open" onClick={() => onOpenChild(line.child_routine_client_id!)}>
                {title} →<span className="routine-step-kind">{kind}</span>
              </button>
            ) : (
              <span className="routine-step-title">
                {title}
                {kind && <span className="routine-step-kind">{kind}</span>}
              </span>
            )}
            {editing ? (
              <span className="habit-move">
                {line.kind === "step" && renaming?.id !== line.client_id && (
                  <button type="button" className="habit-move-btn" aria-label={`Rename ${title}`} onClick={() => setRenaming({ id: line.client_id, title })}>
                    ✎
                  </button>
                )}
                <button type="button" className="habit-move-btn" aria-label={`Move ${title} up`} disabled={index === 0} onClick={() => move(index, -1)}>
                  &uarr;
                </button>
                <button type="button" className="habit-move-btn" aria-label={`Move ${title} down`} disabled={index === lines.length - 1} onClick={() => move(index, 1)}>
                  &darr;
                </button>
                <button
                  type="button"
                  className="habit-move-btn"
                  aria-label={`Remove ${title}`}
                  onClick={async () => {
                    await routineOp({ op: "removeItem", clientId: line.client_id });
                    onChanged();
                  }}
                >
                  ×
                </button>
              </span>
            ) : (
              streak > 0 && <StreakBadge streak={streak} lit={done} size={14} />
            )}
          </li>
        );
      })}
    </ul>
  );
}

function NewRoutine({ onCancel, onCreated }: { onCancel: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState("");
  const [time, setTime] = useState<RoutineTime>("morning");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!name.trim()) return;
    setSaving(true);
    const res = await fetch("/api/routines", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ op: "create", name, timeOfDay: time, tz: timeZone() }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    setSaving(false);
    if (!res?.ok || typeof data.clientId !== "string") {
      setError("Couldn't make that routine.");
      return;
    }
    onCreated(data.clientId);
  }

  return (
    <div className="habit-editor">
      <label className="field">
        <span className="field-label">Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Morning" autoFocus />
      </label>
      <div className="field">
        <SegmentedControl
          label="Time of day"
          value={time}
          onChange={setTime}
          options={ROUTINE_TIMES.map((t) => ({ value: t, label: timeLabel(t) }))}
        />
      </div>
      {error && <p className="field-error">{error}</p>}
      <div className="habit-editor-actions">
        <Button variant="primary" onClick={save} disabled={saving || !name.trim()}>
          Create
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function Editor({
  routine,
  routines,
  items,
  habits,
  onChanged,
  onDeleted,
}: {
  routine: Routine;
  routines: Routine[];
  items: RoutineItem[];
  habits: RoutineHabit[];
  onChanged: () => void;
  onDeleted: () => void;
}) {
  const [name, setName] = useState(routine.name);
  const [time, setTime] = useState<RoutineTime>(routine.time_of_day);
  const [remind, setRemind] = useState(routine.remind_at ?? "");
  const [step, setStep] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setName(routine.name);
    setTime(routine.time_of_day);
    setRemind(routine.remind_at ?? "");
  }, [routine.client_id, routine.name, routine.time_of_day, routine.remind_at]);

  const own = items.filter((i) => i.routine_client_id === routine.client_id);
  const pickableHabits = habits.filter((h) => !h.archived && !own.some((i) => i.habit_client_id === h.clientId));
  const children: Record<string, string[]> = {};
  for (const i of items) if (i.kind === "routine" && i.child_routine_client_id) (children[i.routine_client_id] ??= []).push(i.child_routine_client_id);
  const nestable = routines.filter(
    (r) => r.archived_at === null && !own.some((i) => i.child_routine_client_id === r.client_id) && !wouldCycle(children, routine.client_id, r.client_id),
  );
  const changed = name.trim() !== routine.name || time !== routine.time_of_day || remind !== (routine.remind_at ?? "");

  async function run(body: Record<string, unknown>) {
    setError(null);
    const res = await routineOp(body).catch(() => ({ ok: false, error: "Couldn't save that." }));
    if (!res.ok) setError(res.error ?? "Couldn't save that.");
    onChanged();
    return res.ok;
  }

  return (
    <div className="habit-editor" style={{ marginTop: "var(--space-3)" }}>
      <div className="routine-add">
        <input
          value={step}
          onChange={(e) => setStep(e.target.value)}
          placeholder="Add a step"
          aria-label="New step"
          onKeyDown={async (e) => {
            if (e.key === "Enter" && step.trim()) {
              const title = step;
              setStep("");
              await run({ op: "addItem", routineClientId: routine.client_id, kind: "step", title });
            }
          }}
        />
        <Button
          variant="secondary"
          disabled={!step.trim()}
          onClick={async () => {
            const title = step;
            setStep("");
            await run({ op: "addItem", routineClientId: routine.client_id, kind: "step", title });
          }}
        >
          Add step
        </Button>
      </div>
      <div className="routine-add" style={{ marginTop: "var(--space-2)" }}>
        <select
          aria-label="Pick a habit"
          value=""
          disabled={pickableHabits.length === 0}
          onChange={(e) => e.target.value && run({ op: "addItem", routineClientId: routine.client_id, kind: "habit", habitClientId: e.target.value })}
        >
          <option value="">{pickableHabits.length ? "Pick a habit…" : "No habits to add"}</option>
          {pickableHabits.map((h) => (
            <option key={h.clientId} value={h.clientId}>
              {h.title}
            </option>
          ))}
        </select>
        <select
          aria-label="Pick a routine"
          value=""
          disabled={nestable.length === 0}
          onChange={(e) =>
            e.target.value && run({ op: "addItem", routineClientId: routine.client_id, kind: "routine", childRoutineClientId: e.target.value })
          }
        >
          <option value="">{nestable.length ? "Pick a routine…" : "No routines to nest"}</option>
          {nestable.map((r) => (
            <option key={r.client_id} value={r.client_id}>
              {r.name}
            </option>
          ))}
        </select>
      </div>

      <div className="routine-edit" style={{ marginTop: "var(--space-4)" }}>
        <label className="field">
          <span className="field-label">Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Reminder</span>
          <input type="time" value={remind} onChange={(e) => setRemind(e.target.value)} />
        </label>
        <SegmentedControl
          label="Time of day"
          value={time}
          onChange={setTime}
          options={ROUTINE_TIMES.map((t) => ({ value: t, label: timeLabel(t) }))}
        />
      </div>
      <p className="field-hint">One reminder at that time with the steps left, none once it is done.</p>
      {error && <p className="routine-error">{error}</p>}
      <div className="habit-editor-actions">
        <Button
          variant="primary"
          disabled={!changed || !name.trim()}
          onClick={() => run({ op: "edit", clientId: routine.client_id, name, timeOfDay: time, remindAt: remind || null, tz: timeZone() })}
        >
          Save
        </Button>
        <Button variant="secondary" onClick={() => run({ op: "edit", clientId: routine.client_id, archived: routine.archived_at === null })}>
          {routine.archived_at === null ? "Stop" : "Restart"}
        </Button>
        <Button
          variant="ghost"
          onClick={async () => {
            if (!confirmDelete) {
              setConfirmDelete(true);
              return;
            }
            if (await run({ op: "delete", clientId: routine.client_id })) onDeleted();
          }}
        >
          {confirmDelete ? "Really delete" : "Delete"}
        </Button>
      </div>
    </div>
  );
}

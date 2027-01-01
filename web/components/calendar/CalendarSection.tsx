"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { useBanner } from "@/components/Banner";
import type { CalendarSlotRow } from "@/lib/db";
import {
  HOURS,
  MAX_TEXT,
  habitHour,
  hourRange,
  slotClientId,
  weekStart,
  type WeekDeadline,
  type WeekProject,
  type WeekStep,
} from "@/lib/calendar";
import { addDays, formatDayLong, formatWeekRange, localDateString } from "@/lib/work";

type CalendarData = {
  friday: string;
  days: string[];
  slots: CalendarSlotRow[];
  habits: { title: string; at_time: string }[];
  work: WeekProject[];
  roadmap: { active: WeekStep[]; deadlines: WeekDeadline[] };
};

/** Which slot the editor is open on. hour null is the line for the whole day. */
type Editing = { date: string; hour: number | null };

const dayName = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { weekday: "short" });
const dayNumber = (iso: string) => Number(iso.slice(8, 10));

/**
 * The week an hour at a time, Friday to Thursday, 09:00 to midnight, with a
 * line under each day for what belongs to the day but to no hour. Each hour
 * holds a plan and what actually happened. Shared with the phone: the newer
 * edit of an hour wins.
 */
export function CalendarSection() {
  const [today] = useState(() => localDateString());
  const [friday, setFriday] = useState(() => weekStart(today));
  const [data, setData] = useState<CalendarData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const say = useBanner();

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/calendar?today=${today}&week=${friday}&tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`, { cache: "no-store" });
      if (!res.ok) throw new Error(res.status === 401 ? "Sign in again." : "Could not load the calendar.");
      setData(await res.json());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the calendar.");
    }
  }, [today, friday]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = useCallback(
    async (date: string, hour: number | null, plan: string, actual: string): Promise<string | null> => {
      // The phone's tick is not shown here yet, so a save carries it over unchanged.
      const done = data?.slots.find((s) => s.client_id === slotClientId(date, hour))?.done ?? false;
      try {
        const res = await fetch("/api/calendar", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ localDate: date, hour, plan, actual, done }),
        });
        if (!res.ok) {
          const payload = await res.json().catch(() => null);
          return payload?.error ?? "Could not save.";
        }
        await load();
        say(hour === null ? "Day saved" : `Saved ${hourRange(hour)}`);
        return null;
      } catch {
        return "Could not reach the server.";
      }
    },
    [data, load, say],
  );

  const stepper = (
    <div className="work-stepper">
      <Button variant="ghost" onClick={() => setFriday(addDays(friday, -7))} aria-label="Previous week">
        ‹
      </Button>
      <span className="work-stepper-label">{formatWeekRange(friday)}</span>
      <Button variant="ghost" onClick={() => setFriday(addDays(friday, 7))} aria-label="Next week">
        ›
      </Button>
      <span className="work-stepper-trailing">
        {friday !== weekStart(today) && (
          <Button variant="ghost" onClick={() => setFriday(weekStart(today))}>
            This week
          </Button>
        )}
      </span>
    </div>
  );

  if (error && !data) return <>{stepper}<p className="field-error">{error}</p></>;
  if (!data || data.friday !== friday) return <>{stepper}<p className="text-meta">Loading…</p></>;

  const slot = (date: string, hour: number | null) =>
    data.slots.find((s) => s.client_id === slotClientId(date, hour)) ?? null;
  const habitsAt = (hour: number) => data.habits.filter((h) => habitHour(h.at_time) === hour);
  const outsideHabits = data.habits.filter((h) => habitHour(h.at_time) === null);
  const nowHour = new Date().getHours();

  return (
    <div className="calendar">
      {stepper}
      {error && <p className="field-error">{error}</p>}

      <WeekPanel work={data.work} roadmap={data.roadmap} />

      <div className="calendar-scroll">
        <div className="calendar-grid">
          <div className="calendar-corner" />
          {data.days.map((d) => (
            <div key={d} className={`calendar-day-head${d === today ? " is-today" : ""}`}>
              <span>{dayName(d)}</span>
              <strong>{dayNumber(d)}</strong>
            </div>
          ))}

          {HOURS.map((hour) => (
            <Row key={hour} label={`${String(hour).padStart(2, "0")}:00`}>
              {data.days.map((d) => (
                <Cell
                  key={d}
                  slot={slot(d, hour)}
                  habits={habitsAt(hour)}
                  now={d === today && hour === nowHour}
                  past={d < today || (d === today && hour < nowHour)}
                  label={`${formatDayLong(d)}, ${hourRange(hour)}`}
                  onOpen={() => setEditing({ date: d, hour })}
                />
              ))}
            </Row>
          ))}

          <Row label="Day">
            {data.days.map((d) => (
              <Cell
                key={d}
                day
                slot={slot(d, null)}
                habits={outsideHabits}
                now={false}
                past={d < today}
                label={`${formatDayLong(d)}, the whole day`}
                onOpen={() => setEditing({ date: d, hour: null })}
              />
            ))}
          </Row>
        </div>
      </div>

      {editing && (
        <SlotEditor
          key={slotClientId(editing.date, editing.hour)}
          editing={editing}
          slot={slot(editing.date, editing.hour)}
          habits={editing.hour === null ? outsideHabits : habitsAt(editing.hour)}
          save={save}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <div className="calendar-hour">
        {label}
      </div>
      {children}
    </>
  );
}

function Cell({
  slot,
  habits,
  now,
  past,
  day = false,
  label,
  onOpen,
}: {
  slot: CalendarSlotRow | null;
  habits: { title: string; at_time: string }[];
  now: boolean;
  past: boolean;
  day?: boolean;
  label: string;
  onOpen: () => void;
}) {
  const classes = ["calendar-cell", day ? "is-day" : "", now ? "is-now" : "", past ? "is-past" : ""].filter(Boolean).join(" ");
  return (
    <button type="button" className={classes} onClick={onOpen} aria-label={label}>
      {habits.map((h) => (
        <span key={h.title} className="calendar-habit">
          {day ? `${h.at_time} ` : ""}
          {h.title}
        </span>
      ))}
      {slot?.plan && <span className="calendar-plan">{slot.plan}</span>}
      {slot?.actual && <span className="calendar-actual">{slot.actual}</span>}
    </button>
  );
}

/**
 * The editor for one hour, as a native <dialog>: Escape and the backdrop close
 * it, and focus is held inside it while it is open, without writing any of that.
 */
function SlotEditor({
  editing,
  slot,
  habits,
  save,
  onClose,
}: {
  editing: Editing;
  slot: CalendarSlotRow | null;
  habits: { title: string; at_time: string }[];
  save: (date: string, hour: number | null, plan: string, actual: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [plan, setPlan] = useState(slot?.plan ?? "");
  const [actual, setActual] = useState(slot?.actual ?? "");
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const isDay = editing.hour === null;

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const result = await save(editing.date, editing.hour, plan, isDay ? "" : actual);
    setSaving(false);
    if (result) setFailure(result);
    else onClose();
  };

  return (
    <dialog
      ref={ref}
      className="calendar-dialog"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      aria-labelledby="calendar-dialog-title"
    >
      <form onSubmit={submit}>
        <h2 id="calendar-dialog-title" className="calendar-dialog-title">
          {formatDayLong(editing.date)}
        </h2>
        <p className="text-meta">{isDay ? "The whole day, at no particular hour" : hourRange(editing.hour as number)}</p>

        {habits.length > 0 && (
          <ul className="calendar-dialog-habits">
            {habits.map((h) => (
              <li key={h.title} className="calendar-habit">
                {h.at_time} {h.title}
              </li>
            ))}
          </ul>
        )}

        <div className="field">
          <label htmlFor="calendar-plan">{isDay ? "For the day" : "Plan"}</label>
          <textarea
            id="calendar-plan"
            rows={isDay ? 5 : 3}
            maxLength={MAX_TEXT}
            value={plan}
            onChange={(e) => setPlan(e.target.value)}
            placeholder={isDay ? "Anything that belongs to today" : "What this hour is for"}
            autoFocus
          />
        </div>
        {!isDay && (
          <div className="field">
            <label htmlFor="calendar-actual">What happened</label>
            <textarea
              id="calendar-actual"
              rows={3}
              maxLength={MAX_TEXT}
              value={actual}
              onChange={(e) => setActual(e.target.value)}
              placeholder="Filled in after, if it went differently"
            />
          </div>
        )}
        {failure && <p className="field-error">{failure}</p>}
        <div className="calendar-dialog-actions">
          <Button type="button" variant="ghost" onClick={() => ref.current?.close()}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={saving}>
            Save
          </Button>
        </div>
      </form>
    </dialog>
  );
}

function WeekPanel({ work, roadmap }: { work: WeekProject[]; roadmap: { active: WeekStep[]; deadlines: WeekDeadline[] } }) {
  if (work.length === 0 && roadmap.active.length === 0 && roadmap.deadlines.length === 0) return null;
  return (
    <section className="calendar-week" aria-label="This week">
      {work.length > 0 && (
        <div>
          <h2 className="text-section-heading">Work this week</h2>
          {work.map((project) => (
            <div key={project.name} className="calendar-week-group">
              <span className="calendar-week-name">{project.name}</span>
              <ul>
                {project.goals.map((g, i) => (
                  <li key={`${g.title}-${i}`} className={g.done ? "is-done" : undefined}>
                    {g.done ? "✓ " : ""}
                    {g.title}
                    {g.carried && <span className="text-meta"> · carried</span>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {(roadmap.active.length > 0 || roadmap.deadlines.length > 0) && (
        <div>
          <h2 className="text-section-heading">Roadmap</h2>
          {roadmap.active.length > 0 && (
            <div className="calendar-week-group">
              <span className="calendar-week-name">In progress</span>
              <ul>
                {roadmap.active.map((s, i) => (
                  <li key={`${s.title}-${i}`}>
                    {s.title} <span className="text-meta">· {s.roadmap}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {roadmap.deadlines.length > 0 && (
            <div className="calendar-week-group">
              <span className="calendar-week-name">Due this week</span>
              <ul>
                {roadmap.deadlines.map((d) => (
                  <li key={`${d.roadmap}-${d.title}`}>
                    {d.title}{" "}
                    <span className="text-meta">
                      · {formatDayLong(d.date)} · {d.left} {d.left === 1 ? "step" : "steps"} left
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

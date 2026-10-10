"use client";

import { useState } from "react";
import type { MoneyEntryRow } from "@/lib/db";
import { formatMoney, weekReport, weekStartOf } from "@/lib/money";
import { addDays, formatWeekRange } from "@/lib/work";

const dayHeading = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });

/**
 * The week, day by day: which day money went out, on what, and how much.
 *
 * The arrows walk back through earlier weeks, each read against the limit it
 * had (with a monthly budget, every week's limit is its own); there is no
 * walking forward past the current week, because nothing has been spent there yet.
 */
export function WeekReport({
  entries,
  limitFor,
  today,
}: {
  entries: MoneyEntryRow[];
  limitFor: (day: string) => number;
  today: string;
}) {
  const thisWeek = weekStartOf(today);
  const [start, setStart] = useState(thisWeek);
  const days = weekReport(entries, start);
  const limit = limitFor(start);
  const spent = days.reduce((t, d) => t + d.total, 0);
  const left = limit - spent;

  return (
    <section className="money-card" aria-label="The week, day by day">
      <div className="money-months">
        <button type="button" className="money-link" aria-label="Previous week" onClick={() => setStart(addDays(start, -7))}>
          ‹
        </button>
        <h2 className="money-month">{formatWeekRange(start)}</h2>
        <button
          type="button"
          className="money-link"
          aria-label="Next week"
          disabled={start >= thisWeek}
          onClick={() => setStart(addDays(start, 7))}
        >
          ›
        </button>
      </div>

      <dl className="money-figures">
        <div className="money-figure">
          <dt className="text-meta">Spent</dt>
          <dd>{formatMoney(spent)}</dd>
        </div>
        <div className="money-figure">
          <dt className="text-meta">Limit</dt>
          <dd>{formatMoney(limit)}</dd>
        </div>
        <div className="money-figure">
          <dt className="text-meta">Left</dt>
          <dd className={left < 0 ? "money-over" : "money-in"}>{formatMoney(left)}</dd>
        </div>
      </dl>

      <ul className="money-week">
        {days.map((day) => (
          <li key={day.date} className="money-day">
            <div className="money-day-head">
              <span className={`money-row-title${day.date === today ? " money-today" : ""}`}>{dayHeading(day.date)}</span>
              <span className={`money-amount${day.entries.length === 0 ? " text-meta" : ""}`}>
                {day.entries.length === 0 ? "—" : formatMoney(day.total)}
              </span>
            </div>
            {day.entries.length > 0 && (
              <ul className="money-rows">
                {day.entries.map((e) => (
                  <li key={e.client_id}>
                    <span>
                      {e.category}
                      <span className="text-meta"> {[e.account, e.note].filter(Boolean).join("  ·  ")}</span>
                    </span>
                    <span className="money-amount">−{formatMoney(e.amount_minor)}</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import type { Balance } from "@/lib/money";
import { formatMoney } from "@/lib/money";

// Plain SVG and CSS, no chart library: six small charts do not earn one.
// Colours are tokens (--viz-*, set in the Money block of globals.css, light and
// dark each validated against their own surface); text always wears the text
// tokens, never a series colour. Every mark carries a <title>, so hovering any
// bar, slice or day reads its value, and every value is also somewhere in plain
// text on the page.

/**
 * The chart's own width in pixels, so one SVG unit is one pixel and text stays
 * the size it says at any card width. 320 until the first measure.
 */
function useWidth() {
  const ref = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(320);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(200, Math.round(entry.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Compact axis figure: 12.500 ₺ -> "12,5K". The exact amount is in the tooltip. */
function short(minor: number): string {
  const lira = minor / 100;
  const abs = Math.abs(lira);
  if (abs >= 1_000_000) return `${(lira / 1_000_000).toFixed(1).replace(".", ",")}M`;
  if (abs >= 1_000) return `${(lira / 1_000).toFixed(abs >= 10_000 ? 0 : 1).replace(".", ",")}K`;
  return String(Math.round(lira));
}

/** A column rising from `base`, rounded at its data end only. */
function column(x: number, top: number, width: number, base: number): string {
  const h = base - top;
  if (h <= 0) return "";
  const r = Math.min(4, h, width / 2);
  return `M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + width - r}Q${x + width},${top} ${x + width},${top + r}V${base}Z`;
}

const dayInitial = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { weekday: "narrow" });

const dayLabel = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

/**
 * The week's seven days as columns, against the even daily share of the
 * week's limit (the hairline). Today is the one labelled.
 */
export function WeekBars({ days, limit, today }: { days: { date: string; total: number }[]; limit: number; today: string }) {
  const [ref, W] = useWidth();
  const H = 120;
  const base = H - 18;
  const share = limit / 7;
  const top = Math.max(share, ...days.map((d) => d.total), 1) * 1.15;
  const slot = W / 7;
  const bar = Math.min(24, slot * 0.55);
  const y = (v: number) => base - (v / top) * (base - 14);

  return (
    <figure className="money-chart" ref={ref}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Spending per day this week against the daily share">
        <line x1="0" x2={W} y1={base} y2={base} className="viz-axis" />
        {share > 0 && (
          <>
            <line x1="0" x2={W} y1={y(share)} y2={y(share)} className="viz-ref" />
            <text x={W} y={y(share) - 4} textAnchor="end" className="viz-label">
              {short(share)} a day
            </text>
          </>
        )}
        {days.map((d, i) => {
          const x = i * slot + (slot - bar) / 2;
          const isToday = d.date === today;
          return (
            <g key={d.date}>
              <path d={column(x, y(d.total), bar, base)} className={isToday ? "viz-fill-strong" : "viz-fill"} />
              {isToday && d.total > 0 && (
                <text x={x + bar / 2} y={y(d.total) - 4} textAnchor="middle" className="viz-value">
                  {short(d.total)}
                </text>
              )}
              <text x={i * slot + slot / 2} y={H - 4} textAnchor="middle" className={isToday ? "viz-label viz-today" : "viz-label"}>
                {dayInitial(d.date)}
              </text>
              <rect x={i * slot} y="0" width={slot} height={base} className="viz-hit">
                <title>{`${dayLabel(d.date)}: ${formatMoney(d.total)}`}</title>
              </rect>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

/**
 * The month's spending, added up day by day, against the straight line a
 * monthly budget would follow if spent evenly. Above the line is ahead of pace.
 * Without a monthly budget there is no line, only the climb.
 */
export function BurnChart({ month, daily, budget, lastDay }: { month: string; daily: number[]; budget: number; lastDay: number }) {
  const [ref, W] = useWidth();
  const H = 150;
  const base = H - 18;
  const n = daily.length;
  const cumulative: number[] = [];
  daily.slice(0, lastDay).reduce((t, v) => {
    cumulative.push(t + v);
    return t + v;
  }, 0);
  const spent = cumulative.at(-1) ?? 0;
  const top = Math.max(budget, spent, 1) * 1.1;
  const x = (day: number) => ((day - 0.5) / n) * W;
  const y = (v: number) => base - (v / top) * (base - 10);
  const line = cumulative.map((v, i) => `${i === 0 ? "M" : "L"}${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const area = cumulative.length ? `${line}L${x(cumulative.length).toFixed(1)},${base}L${x(1).toFixed(1)},${base}Z` : "";
  const end = cumulative.length;

  return (
    <figure className="money-chart" ref={ref}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Spending so far this month against the budget's even pace">
        <line x1="0" x2={W} y1={base} y2={base} className="viz-axis" />
        {budget > 0 && (
          <>
            <line x1={x(0.5)} y1={base} x2={x(n + 0.5)} y2={y(budget)} className="viz-ref" />
            <text x={W} y={y(budget) + 12} textAnchor="end" className="viz-label">
              budget {short(budget)}
            </text>
          </>
        )}
        {area && <path d={area} className="viz-wash" />}
        {line && <path d={line} className="viz-line" pathLength={1} />}
        {end > 0 && (
          <>
            <circle cx={x(end)} cy={y(spent)} r="4" className="viz-dot" />
            <text x={Math.min(x(end) + 8, W - 2)} y={y(spent) - 8} textAnchor={x(end) > W - 60 ? "end" : "start"} className="viz-value">
              {short(spent)}
            </text>
          </>
        )}
        {[1, 15, n].map((d) => (
          <text key={d} x={x(d)} y={H - 4} textAnchor="middle" className="viz-label">
            {d}
          </text>
        ))}
        {cumulative.map((v, i) => (
          <rect key={i} x={(i / n) * W} y="0" width={W / n} height={base} className="viz-hit">
            <title>
              {`${month}-${String(i + 1).padStart(2, "0")}: ${formatMoney(v)} spent so far` +
                (budget > 0 ? ` · even pace ${formatMoney(Math.round((budget * (i + 1)) / n))}` : "")}
            </title>
          </rect>
        ))}
      </svg>
    </figure>
  );
}

/** Up to five categories by colour, the rest folded into Other: a sixth hue would not read. */
export function CategoryDonut({ rows }: { rows: [string, number][] }) {
  const total = rows.reduce((t, [, v]) => t + v, 0);
  if (total <= 0) return null;
  const slices = rows.length > 6 ? [...rows.slice(0, 5), ["Other", rows.slice(5).reduce((t, [, v]) => t + v, 0)] as [string, number]] : rows;
  const R = 52;
  const r = 34;
  const c = 60;
  let angle = -Math.PI / 2;
  const point = (rad: number, a: number) => `${(c + rad * Math.cos(a)).toFixed(2)},${(c + rad * Math.sin(a)).toFixed(2)}`;

  return (
    <figure className="money-chart money-donut">
      <svg width="120" height="120" viewBox="0 0 120 120" role="img" aria-label="Spending by category">
        {slices.map(([name, value], i) => {
          const sweep = (value / total) * Math.PI * 2;
          const a0 = angle;
          const a1 = (angle += sweep);
          const large = sweep > Math.PI ? 1 : 0;
          const d =
            slices.length === 1
              ? `M${c - R},${c}A${R},${R} 0 1 1 ${c + R},${c}A${R},${R} 0 1 1 ${c - R},${c}M${c - r},${c}A${r},${r} 0 1 0 ${c + r},${c}A${r},${r} 0 1 0 ${c - r},${c}Z`
              : `M${point(R, a0)}A${R},${R} 0 ${large} 1 ${point(R, a1)}L${point(r, a1)}A${r},${r} 0 ${large} 0 ${point(r, a0)}Z`;
          return (
            <path key={name} d={d} fillRule="evenodd" className={`viz-slice viz-s${name === "Other" && i === 5 ? "o" : i + 1}`}>
              <title>{`${name}: ${formatMoney(value)} (${Math.round((value / total) * 100)}%)`}</title>
            </path>
          );
        })}
        <text x={c} y={c + 4} textAnchor="middle" className="viz-value">
          {short(total)}
        </text>
      </svg>
      <ul className="viz-legend">
        {slices.map(([name, value], i) => (
          <li key={name} title={`${name}: ${formatMoney(value)}`}>
            <span className={`viz-key viz-s${name === "Other" && i === 5 ? "o" : i + 1}`} aria-hidden="true" />
            <span className="viz-legend-name">{name}</span>
            <span className="text-meta">
              {short(value)} · {Math.round((value / total) * 100)}%
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

const KIND_LABEL: Record<string, string> = { CASH: "Cash", BANK: "Bank", CARD: "Card" };

/**
 * Where the money is: one bar per account from a shared zero. A card in debt
 * reads left of zero, in the error colour, so what you owe never hides inside
 * the total. Each name opens that account's own screen.
 */
export function AccountBars({ balances, hrefFor }: { balances: Balance[]; hrefFor: (name: string) => string }) {
  const most = Math.max(1, ...balances.map((b) => b.balance));
  const least = Math.min(0, ...balances.map((b) => b.balance));
  const span = most - least || 1;
  const zero = (-least / span) * 100;

  return (
    <ul className="viz-accounts">
      {balances.map((b) => {
        const width = (Math.abs(b.balance) / span) * 100;
        return (
          <li key={b.name} title={`${b.name}: ${formatMoney(b.balance)}`}>
            <span className="viz-account-name">
              <a href={hrefFor(b.name)}>{b.name}</a>
              {b.kind && <span className="text-meta"> {KIND_LABEL[b.kind]}</span>}
            </span>
            <span className="viz-track">
              {least < 0 && <span className="viz-zero" style={{ left: `${zero}%` }} />}
              <span
                className={b.balance < 0 ? "viz-bar viz-bar-neg" : "viz-bar"}
                style={b.balance < 0 ? { right: `${100 - zero}%`, width: `${width}%` } : { left: `${zero}%`, width: `${width}%` }}
              />
            </span>
            <span className={`money-amount${b.balance < 0 ? " money-over" : ""}`}>{formatMoney(b.balance)}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** What is held, by everything or by one account, at the end of each day of the month so far. */
export function WorthLine({ month, values, label = "What you hold" }: { month: string; values: number[]; label?: string }) {
  const [ref, W] = useWidth();
  const H = 120;
  const base = H - 18;
  const lo = Math.min(0, ...values);
  const hi = Math.max(1, ...values);
  const span = hi - lo || 1;
  const n = Math.max(values.length, 2);
  const x = (i: number) => (i / (n - 1)) * (W - 40) + 4;
  const y = (v: number) => base - ((v - lo) / span) * (base - 14);
  const line = values.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const last = values.length - 1;

  return (
    <figure className="money-chart" ref={ref}>
      {values.length > 0 && (
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}, day by day this month`}>
        <line x1="0" x2={W} y1={y(Math.max(lo, 0))} y2={y(Math.max(lo, 0))} className="viz-axis" />
        <path d={`${line}L${x(last).toFixed(1)},${y(Math.max(lo, 0))}L${x(0)},${y(Math.max(lo, 0))}Z`} className="viz-wash" />
        <path d={line} className="viz-line" pathLength={1} />
        <circle cx={x(last)} cy={y(values[last])} r="4" className="viz-dot" />
        <text x={x(last) + 8} y={y(values[last]) + 4} className="viz-value">
          {short(values[last])}
        </text>
        <text x="4" y={H - 4} className="viz-label">
          1
        </text>
        <text x={x(last)} y={H - 4} textAnchor="middle" className="viz-label">
          {values.length}
        </text>
        {values.map((v, i) => (
          <rect key={i} x={x(i) - (W - 40) / (n - 1) / 2} y="0" width={(W - 40) / (n - 1)} height={base} className="viz-hit">
            <title>{`${month}-${String(i + 1).padStart(2, "0")}: ${formatMoney(v)}`}</title>
          </rect>
        ))}
      </svg>
      )}
    </figure>
  );
}

const monthInitial = (month: string) =>
  new Date(`${month}-01T00:00:00`).toLocaleDateString(undefined, { month: "short" });

/** Money in and money out, month by month, side by side. */
export function MonthPairs({ rows }: { rows: { month: string; income: number; spent: number }[] }) {
  const [ref, W] = useWidth();
  const H = 130;
  const base = H - 18;
  const top = Math.max(1, ...rows.flatMap((r) => [r.income, r.spent])) * 1.1;
  const slot = W / rows.length;
  const bar = Math.min(18, slot * 0.3);
  const y = (v: number) => base - (v / top) * (base - 8);

  return (
    <figure className="money-chart" ref={ref}>
      <ul className="viz-legend viz-legend-row">
        <li>
          <span className="viz-key viz-in" aria-hidden="true" />
          In
        </li>
        <li>
          <span className="viz-key viz-out" aria-hidden="true" />
          Out
        </li>
      </ul>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Money in and out, month by month">
        <line x1="0" x2={W} y1={base} y2={base} className="viz-axis" />
        {rows.map((r, i) => {
          const mid = i * slot + slot / 2;
          return (
            <g key={r.month}>
              <path d={column(mid - bar - 1, y(r.income), bar, base)} className="viz-in">
                <title>{`${monthInitial(r.month)} in: ${formatMoney(r.income)}`}</title>
              </path>
              <path d={column(mid + 1, y(r.spent), bar, base)} className="viz-out">
                <title>{`${monthInitial(r.month)} out: ${formatMoney(r.spent)}`}</title>
              </path>
              <text x={mid} y={H - 4} textAnchor="middle" className="viz-label">
                {monthInitial(r.month)}
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

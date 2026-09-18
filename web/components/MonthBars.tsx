import type { MonthRow } from "@/lib/db";

/** The last `months` months, oldest first, as "YYYY-MM". */
function lastMonths(months: number): string[] {
  const now = new Date();
  return Array.from({ length: months }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1 - i), 1));
    return d.toISOString().slice(0, 7);
  });
}

const MONTH_NAMES = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

/**
 * A plain SVG bar chart over the last twelve months. `field` picks the count
 * or the average; `max` pins the scale (a 1–3 rating should not auto-scale to
 * make 2.1 look like a mountain).
 */
export function MonthBars({
  title,
  rows,
  field = "n",
  max,
  format = (v) => String(Math.round(v)),
}: {
  title: string;
  rows: MonthRow[];
  field?: "n" | "avg";
  max?: number;
  format?: (v: number) => string;
}) {
  const byMonth = new Map(rows.map((r) => [r.month, r[field]]));
  const months = lastMonths(12);
  const values = months.map((m) => byMonth.get(m) ?? null);
  const top = max ?? Math.max(1, ...values.map((v) => v ?? 0));
  const total = field === "n" ? values.reduce<number>((a, v) => a + (v ?? 0), 0) : null;

  const width = 300;
  const height = 90;
  const slot = width / months.length;
  const barWidth = slot * 0.62;

  return (
    <figure className="admin-chart">
      <figcaption className="admin-chart-title">
        <span>{title}</span>
        {total !== null && <span className="admin-chart-total">{total} in 12 months</span>}
      </figcaption>
      <svg viewBox={`0 0 ${width} ${height + 14}`} role="img" aria-label={title} preserveAspectRatio="none">
        {values.map((v, i) => {
          const h = v === null ? 0 : Math.max(2, (v / top) * height);
          return (
            <g key={months[i]}>
              <rect
                x={i * slot + (slot - barWidth) / 2}
                y={height - h}
                width={barWidth}
                height={h}
                rx="2"
                className="admin-chart-bar"
              >
                <title>{`${months[i]}: ${v === null ? "—" : format(v)}`}</title>
              </rect>
              <text x={i * slot + slot / 2} y={height + 11} textAnchor="middle" className="admin-chart-label">
                {MONTH_NAMES[Number(months[i].slice(5)) - 1]}
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

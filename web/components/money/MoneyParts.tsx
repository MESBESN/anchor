import { ChevronDownIcon } from "@/components/icons";
import { shiftMonth } from "@/lib/money";

export function monthLabel(month: string): string {
  return new Date(`${month}-01T00:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

/** The month being read, with arrows either side. Goes no further than `last`. */
export function MonthSteps({ month, last, onChange }: { month: string; last: string; onChange: (month: string) => void }) {
  return (
    <div className="money-months">
      <button type="button" className="money-step money-step-back" aria-label="Previous month" onClick={() => onChange(shiftMonth(month, -1))}>
        <ChevronDownIcon size={20} />
      </button>
      <h2 key={month} className="money-month">
        {monthLabel(month)}
      </h2>
      <button
        type="button"
        className="money-step money-step-next"
        aria-label="Next month"
        disabled={month >= last}
        onClick={() => onChange(shiftMonth(month, 1))}
      >
        <ChevronDownIcon size={20} />
      </button>
    </div>
  );
}

export function Figure({ label, value, tone }: { label: string; value: string; tone?: "good" | "over" }) {
  return (
    <div className="money-figure">
      <dt className="text-meta">{label}</dt>
      <dd className={tone === "good" ? "money-in" : tone === "over" ? "money-over" : undefined}>{value}</dd>
    </div>
  );
}

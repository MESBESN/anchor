// A habit with a goal: a daily amount ("10 pages") and, usually, a finish line
// ("320 pages"). The arithmetic mirrors the phone's GoalMath.kt word for word,
// and scripts/check-habit-goal.mjs holds both to the same numbers.
//
// startedOn is the first day this run counts (a "next one" starts a new run on
// the same habit); base is what was done before it; planFrom is the day the
// current plan was drawn, so changing the daily amount redraws the plan rather
// than declaring you suddenly behind; doneOn is set once the finish line is
// celebrated.

export type HabitGoal = {
  daily: number;
  unit: string;
  total: number | null;
  base: number;
  startedOn: string;
  planFrom: string;
  doneOn: string | null;
};

export type GoalStatus = {
  progress: number;
  loggedToday: number;
  doneToday: boolean;
  reached: boolean;
  projected: string | null;
  planned: string | null;
  catchUp: number | null;
  offPlan: boolean;
};

/** One amount per day; null is a plain tick, which counts as the daily amount. */
export type GoalLogs = Record<string, number | null>;

const CATCH_UP_DAYS = 3;

export function amountOf(logged: number | null | undefined, daily: number): number {
  return logged ?? daily;
}

export function doneDays(logs: GoalLogs, daily: number): string[] {
  return Object.entries(logs)
    .filter(([, a]) => amountOf(a, daily) >= daily)
    .map(([d]) => d);
}

function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + n));
  return date.toISOString().slice(0, 10);
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

const ceilDiv = (a: number, b: number) => Math.floor((a + b - 1) / b);

export function goalStatus(goal: HabitGoal, logs: GoalLogs, today: string): GoalStatus {
  const daily = Math.max(1, goal.daily);
  const counted = Object.entries(logs).filter(([d]) => d >= goal.startedOn);
  const progress = goal.base + counted.reduce((sum, [, a]) => sum + amountOf(a, daily), 0);
  const loggedToday = today in logs ? amountOf(logs[today], daily) : 0;
  const doneToday = loggedToday >= daily;
  const total = goal.total;
  if (total === null || goal.doneOn !== null || progress >= total) {
    return {
      progress, loggedToday, doneToday,
      reached: total !== null && goal.doneOn === null && progress >= total,
      projected: null, planned: null, catchUp: null, offPlan: false,
    };
  }

  const remaining = total - progress;
  let projected: string;
  if (today < goal.startedOn) {
    projected = addDays(goal.startedOn, ceilDiv(remaining, daily) - 1);
  } else {
    const afterToday = remaining - Math.max(0, daily - loggedToday);
    projected = afterToday <= 0 ? today : addDays(today, ceilDiv(afterToday, daily));
  }

  const anchor = goal.planFrom > goal.startedOn ? goal.planFrom : goal.startedOn;
  const beforeAnchor = goal.base + counted.filter(([d]) => d < anchor).reduce((sum, [, a]) => sum + amountOf(a, daily), 0);
  const planned = addDays(anchor, ceilDiv(Math.max(1, total - beforeAnchor), daily) - 1);

  let catchUp: number | null = null;
  let offPlan = false;
  if (today > planned) {
    offPlan = true;
  } else if (today >= anchor) {
    const days = daysBetween(anchor, today) + 1;
    const expected = Math.min(total, beforeAnchor + daily * days);
    const need = expected - (progress - loggedToday);
    if (need > daily * CATCH_UP_DAYS) offPlan = true;
    else if (need > daily) catchUp = need;
  }
  return { progress, loggedToday, doneToday, reached: false, projected, planned, catchUp, offPlan };
}

// ---- words ---------------------------------------------------------------------

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Jan 14". */
export function dayLabel(day: string): string {
  const [, m, d] = day.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}

export function progressLine(goal: HabitGoal, s: GoalStatus): string {
  if (goal.total === null) return `${s.progress} ${goal.unit} so far`;
  const head = `${s.progress} / ${goal.total} ${goal.unit}`;
  if (goal.doneOn) return `${head} · finished ${dayLabel(goal.doneOn)}`;
  if (s.reached) return `${head} · finish line reached`;
  if (s.projected) return `${head} · done ~${dayLabel(s.projected)}`;
  return head;
}

export function nudge(goal: HabitGoal, s: GoalStatus): string | null {
  if (goal.total === null || s.reached || goal.doneOn) return null;
  if (s.catchUp !== null && s.loggedToday < s.catchUp) {
    const more = s.catchUp - s.loggedToday;
    const words = s.loggedToday > 0 ? `${more} more ${goal.unit}` : `${more} ${goal.unit}`;
    return `${words} today keeps you on track for ${dayLabel(s.planned!)}`;
  }
  if (s.offPlan && s.projected) return `Behind plan · at ${goal.daily} a day, done ~${dayLabel(s.projected)}`;
  if (s.loggedToday > 0 && s.loggedToday < goal.daily) return `${s.loggedToday} / ${goal.daily} ${goal.unit} today`;
  return null;
}

export function reminder(goal: HabitGoal, s: GoalStatus): string {
  const ask =
    s.catchUp !== null && s.loggedToday < s.catchUp
      ? `${s.catchUp - s.loggedToday} ${goal.unit} today keeps you on track`
      : `${Math.max(1, goal.daily - s.loggedToday)} ${goal.unit} today`;
  const where = goal.total !== null ? `${s.progress} / ${goal.total}` : `${s.progress} so far`;
  return `${ask} · ${where}`;
}

/** A new run starts today, unless today already has a log: that belongs to the run just finished. */
export function nextRunStart(loggedToday: boolean, today: string): string {
  return loggedToday ? addDays(today, 1) : today;
}

/** A positive whole number from a form or a phone, or null. */
export function readAmount(value: unknown, max = 9_999_999): number | null {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isInteger(n) && n > 0 && n <= max ? n : null;
}

export function readUnit(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 20) : null;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A version's goal from a phone push or a form: daily amount and unit are
 * required, the rest defaults. Null when the version carries no goal.
 */
export function readVersionGoal(
  raw: Record<string, unknown> | null | undefined,
  today: string,
): HabitGoal | null {
  if (!raw) return null;
  const daily = readAmount(raw.goalDaily ?? raw.daily, 999_999);
  const unit = readUnit(raw.goalUnit ?? raw.unit);
  if (daily === null || unit === null) return null;
  const total = readAmount(raw.goalTotal ?? raw.total);
  const base = readAmount(raw.goalBase ?? raw.base) ?? 0;
  const day = (v: unknown) => (typeof v === "string" && DAY.test(v.slice(0, 10)) ? v.slice(0, 10) : null);
  const startedOn = day(raw.goalStartedOn ?? raw.startedOn) ?? today;
  return {
    daily,
    unit,
    total,
    base: total === null ? 0 : Math.min(base, total),
    startedOn,
    planFrom: day(raw.goalPlanFrom ?? raw.planFrom) ?? startedOn,
    doneOn: day(raw.goalDoneOn ?? raw.doneOn),
  };
}

/** The goal a stored version carries, or null for a plain habit. */
export function goalOfVersion(
  v: {
    goal_daily: number | null;
    goal_unit: string | null;
    goal_total: number | null;
    goal_base: number | null;
    goal_started_on: unknown;
    goal_plan_from: unknown;
    goal_done_on: unknown;
    created_at: unknown;
  } | null,
  dayOf: (value: unknown) => string,
): HabitGoal | null {
  if (!v || v.goal_daily === null || v.goal_daily === undefined) return null;
  const startedOn = (v.goal_started_on ? dayOf(v.goal_started_on) : "") || dayOf(v.created_at).slice(0, 10);
  return {
    daily: Number(v.goal_daily),
    unit: v.goal_unit ?? "",
    total: v.goal_total === null ? null : Number(v.goal_total),
    base: Number(v.goal_base ?? 0),
    startedOn,
    planFrom: (v.goal_plan_from ? dayOf(v.goal_plan_from) : "") || startedOn,
    doneOn: v.goal_done_on ? dayOf(v.goal_done_on) : null,
  };
}

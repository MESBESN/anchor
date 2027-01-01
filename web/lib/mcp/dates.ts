// Dates for the MCP tools. Claude speaks in "today", "Tuesday", "tomorrow",
// "18:00"; the app stores yyyy-mm-dd days and whole calendar hours. Everything
// here is pure and works on yyyy-mm-dd strings, like the rest of lib/.

export const DEFAULT_TIME_ZONE = "Europe/Istanbul";

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export function isRealDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}

export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || !value) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** Today in a time zone, as yyyy-mm-dd. An unknown zone falls back to Istanbul. */
export function todayIn(timeZone: string = DEFAULT_TIME_ZONE, now: Date = new Date()): string {
  const zone = isTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE;
  // en-CA formats as yyyy-mm-dd.
  return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** The day Claude means: an explicit localDate wins, else today in the zone. */
export function resolveToday(localDate?: string, timeZone?: string, now?: Date): string {
  return isRealDay(localDate) ? localDate : todayIn(timeZone, now);
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function weekdayName(day: string): string {
  const name = WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()];
  return name[0].toUpperCase() + name.slice(1);
}

/**
 * "2027-01-05", "today", "tomorrow", "yesterday", or a weekday ("tue",
 * "Tuesday", "next tuesday"). A bare weekday is the next one on or after
 * today; "next <weekday>" skips today. Null when it does not parse.
 */
export function resolveDay(text: string, today: string): string | null {
  const t = text.trim().toLowerCase();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return isRealDay(t) ? t : null;
  if (t === "today") return today;
  if (t === "tomorrow") return addDays(today, 1);
  if (t === "yesterday") return addDays(today, -1);
  const next = t.startsWith("next ");
  const word = next ? t.slice(5).trim() : t;
  if (word.length < 3) return null;
  const index = WEEKDAYS.findIndex((w) => w.startsWith(word));
  if (index < 0) return null;
  const todayIndex = new Date(`${today}T00:00:00Z`).getUTCDay();
  let ahead = (index - todayIndex + 7) % 7;
  if (next && ahead === 0) ahead = 7;
  return addDays(today, ahead);
}

/**
 * A clock time to a calendar hour: "18:00", "18", "6pm", "6:30 pm" -> 18.
 * Minutes are dropped: the calendar holds whole hours. Null when it does not
 * parse; the caller decides whether the hour is inside the calendar's day.
 */
export function parseHour(text: string): number | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, "");
  const m = /^(\d{1,2})(?::|\.)?(\d{2})?(am|pm)?$/.exec(t);
  if (!m) return null;
  let hour = Number(m[1]);
  const minutes = m[2] === undefined ? 0 : Number(m[2]);
  if (minutes > 59) return null;
  if (m[3]) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (m[3] === "pm" ? 12 : 0);
  }
  return hour >= 0 && hour <= 23 ? hour : null;
}

/** "2027-01-05" -> "Tue 5 Jan". */
export function shortDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  const month = date.toLocaleString("en-GB", { month: "short", timeZone: "UTC" });
  return `${weekdayName(day).slice(0, 3)} ${date.getUTCDate()} ${month}`;
}

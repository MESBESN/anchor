import type { MoneyAccountRow, MoneyEntryRow, MoneySubscriptionRow } from "@/lib/db";
import { addDays, localDateString } from "@/lib/work";

// The TypeScript copy of the phone's MoneyMath.kt. The two have to agree to the
// kurus -- "left today" is shown on both -- so check-money.mjs asserts the same
// numbers MoneyMathTest.kt does.
//
// Everything is pure and works on yyyy-mm-dd strings, never on Date objects in
// a zone, so a day can only be the day somebody wrote.

// one currency, set here. Per-entry currencies if you ever hold another.
export const CURRENCY = "₺";

/** The weekly limit until one is set: 3000 TL. */
export const DEFAULT_WEEKLY_BUDGET = 300_000;

export const CASHBACK = "Cashback";
export const BONUS = "Bonus";
export const CASH = "Cash";
export const TRANSFER = "Transfer";

export type AccountKind = "CASH" | "BANK" | "CARD";
export const ACCOUNT_KINDS: AccountKind[] = ["CASH", "BANK", "CARD"];

export const SPEND_CATEGORIES = ["Food", "Fast food", "Transport", "Bills", "Shopping", "Other"];
export const INCOME_CATEGORIES = ["Salary", "Cashback", "Bonus", "Gift", "Other"];

export type Cadence = "WEEKLY" | "MONTHLY" | "YEARLY";

type Entry = Pick<MoneyEntryRow, "amount_minor" | "income" | "category" | "account" | "local_date"> & {
  to_account?: string | null;
};

/**
 * Spending is what leaves you: not income, and not a transfer, which only
 * moves money between two of your own accounts. Every budget and breakdown
 * below counts this and nothing else.
 */
export const isSpend = (e: Pick<Entry, "income" | "to_account">): boolean => !e.income && !e.to_account;
type Sub = Pick<MoneySubscriptionRow, "amount_minor" | "cadence" | "start_date" | "ended_at">;

/** 123456 -> "1.234,56 ₺". Always two decimals, so a column of them lines up. */
export function formatMoney(minor: number): string {
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sign}${whole},${String(abs % 100).padStart(2, "0")} ${CURRENCY}`;
}

/** "12", "12.5" or "12,50" -> minor units. Null for anything else, zero included. */
export function parseMinor(text: string): number | null {
  const clean = text.trim().replace(",", ".");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(clean)) return null;
  const [whole, frac = ""] = clean.split(".");
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return minor > 0 ? minor : null;
}

/** 1250 -> "12.50": an amount back into the text a field would hold. Keeps a minus sign. */
export function minorToInput(minor: number): string {
  const abs = Math.abs(minor);
  return `${minor < 0 ? "-" : ""}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** An account balance as typed: like parseMinor, but zero and a leading minus (a card's debt) are allowed. */
export function parseSignedMinor(text: string): number | null {
  const t = text.trim();
  const negative = t.startsWith("-");
  const body = negative ? t.slice(1).trim() : t;
  if (/^0+([.,]0{0,2})?$/.test(body)) return 0;
  const minor = parseMinor(body);
  return minor === null ? null : negative ? -minor : minor;
}

/** "2026-10" moved by `by` months. */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

// ---- subscriptions ---------------------------------------------------------

export const daysIn = (month: string): number => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

const dayNumber = (isoDate: string): number => {
  const [y, m, d] = isoDate.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * The day an ended subscription stopped, as the viewer's local date. The phone
 * stores the instant it was ended; the day it falls on is read where you
 * stand, as the phone reads it where it stands.
 */
export function endDate(sub: Pick<Sub, "ended_at">): string | null {
  return sub.ended_at ? localDateString(new Date(sub.ended_at)) : null;
}

/**
 * The days in `month` ("yyyy-mm") on which `sub` is paid.
 *
 * Monthly and yearly follow the start day and clamp to a short month, so a
 * subscription begun on the 31st lands on the 30th or the 28th instead of
 * vanishing. Nothing is paid before its start date or on/after the day it was
 * ended.
 */
export function paymentsIn(sub: Sub, month: string): string[] {
  const start = sub.start_date.slice(0, 10);
  const end = endDate(sub);
  const length = daysIn(month);
  const startDay = Number(start.slice(8, 10));
  const clamped = `${month}-${pad(Math.min(startDay, length))}`;

  let days: string[];
  switch (sub.cadence as Cadence) {
    case "WEEKLY":
      days = Array.from({ length }, (_, i) => `${month}-${pad(i + 1)}`).filter((d) => {
        const n = dayNumber(d) - dayNumber(start);
        return n >= 0 && n % 7 === 0;
      });
      break;
    case "MONTHLY":
      days = [clamped];
      break;
    case "YEARLY":
      days = month.slice(5, 7) === start.slice(5, 7) ? [clamped] : [];
      break;
    default:
      days = [];
  }
  return days.filter((d) => d >= start && (end === null || d < end));
}

/** The first payment on or after `from`, or null once the subscription has ended. */
export function nextPayment(sub: Sub, from: string): string | null {
  let [y, m] = from.slice(0, 7).split("-").map(Number);
  // A yearly one is at most a year away; a month past that means it ended.
  for (let i = 0; i < 14; i++) {
    const hit = paymentsIn(sub, `${y}-${pad(m)}`).find((d) => d >= from);
    if (hit) return hit;
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return null;
}

// ---- summaries -------------------------------------------------------------

const inMonth = (e: Pick<Entry, "local_date">, month: string) => e.local_date.startsWith(month);

export type MonthSummary = {
  income: number;
  spent: number;
  subscriptions: number;
  net: number;
  /** Net once the subscriptions due this month are paid. They are due, not noted, so they stay out of spent. */
  afterSubscriptions: number;
};

export function summarize(entries: Entry[], subs: Sub[], month: string): MonthSummary {
  const mine = entries.filter((e) => inMonth(e, month));
  const sum = (rows: Entry[]) => rows.reduce((total, e) => total + e.amount_minor, 0);
  const income = sum(mine.filter((e) => e.income));
  const spent = sum(mine.filter(isSpend));
  const subscriptions = subs.reduce((total, s) => total + s.amount_minor * paymentsIn(s, month).length, 0);
  return { income, spent, subscriptions, net: income - spent, afterSubscriptions: income - spent - subscriptions };
}

/** Where a month's money went (or came from), biggest first. */
export function breakdown(
  entries: Entry[],
  month: string,
  income: boolean,
  by: (e: Entry) => string,
): [string, number][] {
  const totals = new Map<string, number>();
  for (const e of entries) {
    if (inMonth(e, month) && (income ? e.income : isSpend(e))) totals.set(by(e), (totals.get(by(e)) ?? 0) + e.amount_minor);
  }
  return [...totals.entries()].sort((a, b) => b[1] - a[1]);
}

export type CardSummary = { card: MoneyAccountRow; spent: number; expected: number; received: number };

/**
 * What a card did this month: spent on it, the cashback its percentage
 * implies, and the cashback/bonus income you actually noted against it. The
 * two differ on purpose -- the first is a promise, the second is money.
 */
export function cardSummaries(accounts: MoneyAccountRow[], entries: Entry[], month: string): CardSummary[] {
  return accounts.filter((a) => a.kind === "CARD").map((card) => {
    const mine = entries.filter((e) => inMonth(e, month) && e.account === card.name);
    const spent = mine.filter(isSpend).reduce((t, e) => t + e.amount_minor, 0);
    const received = mine
      .filter((e) => e.income && (e.category === CASHBACK || e.category === BONUS))
      .reduce((t, e) => t + e.amount_minor, 0);
    return { card, spent, expected: Math.round((spent * card.cashback_percent) / 100), received };
  });
}

// ---- the weekly budget -----------------------------------------------------

/** The budget week begins on this day (JS numbering, Sunday = 0) and includes it: Friday. */
export const WEEK_STARTS_ON = 5;

export type Budget = {
  limit: number;
  spentWeek: number;
  spentToday: number;
  daysLeft: number;
  weekLeft: number;
  todayLeft: number;
};

/**
 * A week's spending against its limit. Weeks run Friday to Thursday.
 *
 * todayLeft spreads what the week had left at the start of today over the days
 * remaining (today included), then takes today's spending off. Overspend one
 * day and every later day's allowance shrinks, instead of the week just
 * reading "over". It goes negative rather than stopping at zero: overspending
 * should stay visible. Income never raises the limit.
 */
/** Days since the week began: 0 on the start day, 6 on the day before the next one. */
const sinceWeekStart = (day: string): number =>
  (new Date(`${day}T00:00:00Z`).getUTCDay() - WEEK_STARTS_ON + 7) % 7;

/** The first day of the budget week that `day` falls in. */
export const weekStartOf = (day: string): string => addDays(day, -sinceWeekStart(day));

export type DayReport<E> = { date: string; entries: E[]; total: number };

/**
 * The seven days of the week beginning `start`, each with its spending. Income
 * is left out: this answers "where did the week's money go". Days with nothing
 * are kept, empty, so the week always reads as seven.
 */
export function weekReport<E extends Entry>(entries: E[], start: string): DayReport<E>[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    const mine = entries.filter((e) => isSpend(e) && e.local_date === date);
    return { date, entries: mine, total: mine.reduce((t, e) => t + e.amount_minor, 0) };
  });
}

export function budgetFor(entries: Entry[], limit: number, today: string): Budget {
  const dow = sinceWeekStart(today);
  const start = addDays(today, -dow);
  const end = addDays(start, 6);
  const week = entries.filter((e) => isSpend(e) && e.local_date >= start && e.local_date <= end);
  const spentWeek = week.reduce((t, e) => t + e.amount_minor, 0);
  const spentToday = week.filter((e) => e.local_date === today).reduce((t, e) => t + e.amount_minor, 0);
  const daysLeft = 7 - dow;
  return {
    limit,
    spentWeek,
    spentToday,
    daysLeft,
    weekLeft: limit - spentWeek,
    // Truncates toward zero, as Kotlin's Long division does.
    todayLeft: Math.trunc((limit - (spentWeek - spentToday)) / daysLeft) - spentToday,
  };
}

/**
 * What this week may cost.
 *
 * With no monthly budget (0) it is the weekly one, as set. With one, the month
 * decides: what the month has left when the week begins is shared evenly over
 * the month's remaining days, and the week gets its days' worth. Overspend this
 * week and next week starts from less; underspend and it starts from more.
 *
 * A week that straddles two months takes each month's share for its own days,
 * so 30 Sep to 6 Oct is one day of September's remainder plus six of October's
 * budget. Fixed for the week once it begins: spending inside the week moves
 * "left today", not the limit. Never below zero; a month already blown gives a
 * week of nothing, and "left today" shows how far under.
 */
export function weekLimit(entries: Entry[], weekly: number, monthly: number, today: string): number {
  if (monthly <= 0) return weekly;
  const start = weekStartOf(today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  let limit = 0;
  for (const month of [...new Set(days.map((d) => d.slice(0, 7)))]) {
    const from = start.startsWith(month) ? start : `${month}-01`;
    const daysLeft = daysIn(month) - Number(from.slice(8, 10)) + 1;
    const spentBefore = entries
      .filter((e) => isSpend(e) && inMonth(e, month) && e.local_date < start)
      .reduce((t, e) => t + e.amount_minor, 0);
    const ours = days.filter((d) => d.startsWith(month)).length;
    limit += Math.floor((Math.max(0, monthly - spentBefore) * ours) / daysLeft);
  }
  return limit;
}

// ---- where the money is ----------------------------------------------------

export type Balance = { name: string; kind: AccountKind | null; balance: number };

/**
 * Every account's balance: its opening amount, plus income, minus spending,
 * with transfers moving money from one to the other. A name an entry uses that
 * is no live account (removed since, or never added) still gets a row, kind
 * null, so no money goes missing from the total.
 */
export function balances(accounts: Pick<MoneyAccountRow, "name" | "kind" | "opening_minor">[], entries: Entry[]): Balance[] {
  const byName = new Map<string, Balance>();
  for (const a of accounts) byName.set(a.name, { name: a.name, kind: a.kind as AccountKind, balance: a.opening_minor });
  const at = (name: string): Balance => {
    if (!byName.has(name)) byName.set(name, { name, kind: null, balance: 0 });
    return byName.get(name)!;
  };
  for (const e of entries) {
    if (e.to_account) {
      at(e.account).balance -= e.amount_minor;
      at(e.to_account).balance += e.amount_minor;
    } else {
      at(e.account).balance += e.income ? e.amount_minor : -e.amount_minor;
    }
  }
  return [...byName.values()];
}

// ---- chart series ----------------------------------------------------------

/** A month's spending, one number per day of the month. */
export function spendByDay(entries: Entry[], month: string): number[] {
  const days = Array<number>(daysIn(month)).fill(0);
  for (const e of entries) if (isSpend(e) && inMonth(e, month)) days[Number(e.local_date.slice(8, 10)) - 1] += e.amount_minor;
  return days;
}

/**
 * Everything you hold, at the end of each day of `month`: the accounts'
 * opening amounts plus all income less all spending up to that day. Transfers
 * cancel out. Stops at `lastDay` (today, for the month you are in).
 */
export function worthByDay(
  accounts: Pick<MoneyAccountRow, "opening_minor">[],
  entries: Entry[],
  month: string,
  lastDay: number = daysIn(month),
): number[] {
  const net = (e: Entry) => (e.to_account ? 0 : e.income ? e.amount_minor : -e.amount_minor);
  let running = accounts.reduce((t, a) => t + a.opening_minor, 0);
  const daily = Array<number>(daysIn(month)).fill(0);
  for (const e of entries) {
    if (e.local_date < `${month}-01`) running += net(e);
    else if (inMonth(e, month)) daily[Number(e.local_date.slice(8, 10)) - 1] += net(e);
  }
  return daily.slice(0, lastDay).map((d) => (running += d));
}

/** One movement on an account: what it changed the balance by, and the balance it left. */
export type AccountMove<E extends Entry = Entry> = { entry: E; change: number; after: number };

/**
 * One account's whole history, newest first. `entries` come newest first, as
 * they are listed everywhere. The first row's `after` is the balance now, the
 * same figure balances() gives; with no rows it is the opening amount.
 */
export function accountMoves<E extends Entry>(name: string, opening: number, entries: E[]): AccountMove<E>[] {
  let after = opening;
  return entries
    .filter((e) => e.account === name || e.to_account === name)
    .reverse()
    .map((entry) => {
      const arrives = entry.to_account ? entry.to_account === name : entry.income;
      const change = arrives ? entry.amount_minor : -entry.amount_minor;
      return { entry, change, after: (after += change) };
    })
    .reverse();
}

/** What an account held at the end of each day of `month`, from its accountMoves. Stops at `lastDay`. */
export function accountByDay(moves: AccountMove[], opening: number, month: string, lastDay: number = daysIn(month)): number[] {
  return Array.from({ length: lastDay }, (_, i) => {
    const day = `${month}-${pad(i + 1)}`;
    return moves.find((m) => m.entry.local_date <= day)?.after ?? opening;
  });
}

/** Income and spending for each of `months`, in the order given. */
export function monthTotals(entries: Entry[], months: string[]): { month: string; income: number; spent: number }[] {
  return months.map((month) => {
    const mine = entries.filter((e) => inMonth(e, month));
    return {
      month,
      income: mine.filter((e) => e.income).reduce((t, e) => t + e.amount_minor, 0),
      spent: mine.filter(isSpend).reduce((t, e) => t + e.amount_minor, 0),
    };
  });
}

// ---- input -----------------------------------------------------------------
// One reader for what arrives, whether from the phone's push or the website's
// own forms. Anything that does not parse is dropped rather than repaired: a
// half-understood amount is worse than a missing one.

type Raw = Record<string, unknown>;

const text = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.trim() !== "" && v.length <= max ? v.trim() : null;

const optionalText = (v: unknown, max: number): string | null | undefined => {
  if (v === undefined || v === null) return null;
  return typeof v === "string" && v.length <= max ? v.trim() || null : undefined;
};

const isoOrNull = (v: unknown): string | null | undefined => {
  if (v === undefined || v === null) return null;
  return typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : undefined;
};

const isMinor = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0 && (v as number) <= 99_999_999_999;

// A real calendar day: 2026-02-30 and 2026-13-01 are both refused. The round
// trip is what catches the first (Date rolls it to March); the NaN check is what
// stops the second from throwing in toISOString.
const isDay = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const time = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(v);
};

export type EntryInput = {
  clientId: string;
  amountMinor: number;
  income: boolean;
  category: string;
  account: string;
  toAccount: string | null;
  note: string | null;
  localDate: string;
  createdAt?: string;
  updatedAt: string;
  deletedAt: string | null;
};

/** `now` stamps a write made on the website; the phone sends the time it edited. */
export function readEntry(raw: Raw, now?: string): EntryInput | null {
  const updatedAt = now ?? isoOrNull(raw.updatedAt);
  const deletedAt = isoOrNull(raw.deletedAt);
  const createdAt = isoOrNull(raw.createdAt);
  const note = optionalText(raw.note, 500);
  const clientId = text(raw.clientId, 80);
  const category = text(raw.category, 80);
  const account = text(raw.account, 80);
  const toAccount = optionalText(raw.toAccount, 80);
  if (!clientId || !category || !account || !updatedAt || deletedAt === undefined || createdAt === undefined || note === undefined) {
    return null;
  }
  if (!isMinor(raw.amountMinor) || typeof raw.income !== "boolean" || !isDay(raw.localDate)) return null;
  // A transfer goes from one account to a different one, and is never income.
  if (toAccount === undefined || (toAccount !== null && (raw.income || toAccount === account))) return null;
  return {
    clientId,
    amountMinor: raw.amountMinor,
    income: raw.income,
    category,
    account,
    toAccount,
    note,
    localDate: raw.localDate,
    createdAt: createdAt ?? undefined,
    updatedAt,
    deletedAt,
  };
}

export type SubscriptionInput = {
  clientId: string;
  name: string;
  amountMinor: number;
  cadence: Cadence;
  startDate: string;
  account: string;
  endedAt: string | null;
  updatedAt: string;
  deletedAt: string | null;
};

export function readSubscription(raw: Raw, now?: string): SubscriptionInput | null {
  const updatedAt = now ?? isoOrNull(raw.updatedAt);
  const deletedAt = isoOrNull(raw.deletedAt);
  const endedAt = isoOrNull(raw.endedAt);
  const clientId = text(raw.clientId, 80);
  const name = text(raw.name, 80);
  const account = text(raw.account, 80);
  const cadence = raw.interval ?? raw.cadence;
  if (!clientId || !name || !account || !updatedAt || deletedAt === undefined || endedAt === undefined) return null;
  if (!isMinor(raw.amountMinor) || !isDay(raw.startDate)) return null;
  if (cadence !== "WEEKLY" && cadence !== "MONTHLY" && cadence !== "YEARLY") return null;
  return { clientId, name, amountMinor: raw.amountMinor, cadence, startDate: raw.startDate, account, endedAt, updatedAt, deletedAt };
}

export type AccountInput = {
  clientId: string;
  name: string;
  kind: AccountKind;
  openingMinor: number;
  cashbackPercent: number;
  /** "#rrggbb", null for the default, undefined when the sender does not know colours (kept as stored). */
  color?: string | null;
  updatedAt: string;
  deletedAt: string | null;
};

/** The card palette, the same ten on the phone (AccountColors.kt). Any other "#rrggbb" is a custom pick. */
export const ACCOUNT_COLORS: string[] = [
  "#2f6fde", "#1f9d8b", "#3f9d4a", "#c9a227", "#e07b39",
  "#d64545", "#c2417e", "#7b4fd6", "#4b5563", "#1f2937",
];

/** The colour a card wears when none was picked: blue, or gold for a credit card. */
export function accountColor(account: { color?: string | null; kind: string }): string {
  return account.color ?? (account.kind === "CARD" ? "#c9a227" : "#2f6fde");
}

export function readColor(raw: unknown): string | null | undefined | false {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  if (typeof raw === "string" && /^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toLowerCase();
  return false;
}

/**
 * What a page of the accounts pager says about debt: a credit card below zero
 * owes that much, and so does any other account that has gone negative.
 */
export function accountDebt(balance: number): number {
  return balance < 0 ? -balance : 0;
}

export function readAccount(raw: Raw, now?: string): AccountInput | null {
  const updatedAt = now ?? isoOrNull(raw.updatedAt);
  const deletedAt = isoOrNull(raw.deletedAt);
  const clientId = text(raw.clientId, 80);
  const name = text(raw.name, 80);
  const percent = raw.cashbackPercent ?? 0;
  const opening = raw.openingMinor ?? 0;
  if (!clientId || !name || !updatedAt || deletedAt === undefined) return null;
  if (!ACCOUNT_KINDS.includes(raw.kind as AccountKind)) return null;
  if (typeof percent !== "number" || !(percent >= 0 && percent <= 100)) return null;
  // Signed: a card that starts in debt opens below zero.
  if (!Number.isInteger(opening) || Math.abs(opening as number) > 99_999_999_999) return null;
  const color = readColor(raw.color);
  if (color === false) return null;
  return {
    clientId,
    name,
    kind: raw.kind as AccountKind,
    openingMinor: opening as number,
    cashbackPercent: percent,
    ...(color === undefined ? {} : { color }),
    updatedAt,
    deletedAt,
  };
}

export type BudgetInput = { weeklyBudgetMinor: number; monthlyBudgetMinor: number; updatedAt: string };

/** The monthly budget is optional (0 is "none"); the weekly one is always there, as the fallback. */
export function readBudget(raw: Raw, now?: string): BudgetInput | null {
  const updatedAt = now ?? isoOrNull(raw.updatedAt);
  const monthly = raw.monthlyBudgetMinor ?? 0;
  if (!updatedAt || !isMinor(raw.weeklyBudgetMinor)) return null;
  if (monthly !== 0 && !isMinor(monthly)) return null;
  return { weeklyBudgetMinor: raw.weeklyBudgetMinor, monthlyBudgetMinor: monthly as number, updatedAt };
}

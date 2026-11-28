import { addDays } from "@/lib/work";
import { budgetFor, isSpend, weekLimit, weekStartOf, type Budget } from "@/lib/money";

// The TypeScript copy of the phone's JarMath.kt. The Jar's balance is shown on
// both, so check-jar.mjs asserts the numbers JarMathTest.kt does.
//
//  - Every closed week (Friday to Thursday, as the budget runs) adds what it
//    did not spend of its limit, and takes away what it overspent. The Jar
//    never goes below zero.
//  - Claiming a goal takes its price out, on the day you claim it. Its margin
//    stays in: that part is savings on top of the thing you bought.
//  - The three goals stack. Slot 1 unlocks at its price + 300 ₺; slot 2 at
//    that plus its own price + 500 ₺; slot 3 at that plus its price + 1.000 ₺.

/** Fast food, junk: the spending the Jar exists to redirect. */
export const FAST_FOOD = "Fast food";

export const SLOTS = [1, 2, 3] as const;

/** The margin each slot adds on top of its price, in minor units: +300, +500, +1.000 ₺. */
export const slotMargin = (slot: number): number => (slot === 1 ? 30_000 : slot === 2 ? 50_000 : 100_000);

export type JarGoal = {
  client_id: string;
  slot: number;
  name: string;
  price_minor: number;
  link: string | null;
  photo_url: string | null;
  current_price_minor: number | null;
  price_checked_at: string | null;
  price_error?: string | null;
  claimed_at: string | null;
  claimed_price_minor: number | null;
  retired_at: string | null;
  created_at: string;
};

type Entry = { amount_minor: number; income: boolean; category: string; account: string; local_date: string; to_account?: string | null };

/** What a goal costs now: the shop's latest price once known, else the one you typed. */
export const priceOf = (g: Pick<JarGoal, "price_minor" | "current_price_minor">): number => g.current_price_minor ?? g.price_minor;

export const isClaimed = (g: Pick<JarGoal, "claimed_at">): boolean => g.claimed_at !== null;

export type JarWeek = { start: string; limit: number; spent: number; delta: number };
export type JarClaim = { day: string; amount: number };
export type JarState = { balance: number; weeks: JarWeek[]; streak: number };

/** The start of every week from the one holding `start` that has fully ended by `today`. */
export function closedWeeks(start: string, today: string): string[] {
  const current = weekStartOf(today);
  const weeks: string[] = [];
  for (let w = weekStartOf(start); w < current; w = addDays(w, 7)) weeks.push(w);
  return weeks;
}

/**
 * The Jar on `today`, from the week `start` falls in. A week counts on the day
 * after it ends, a claim on its own day, applied in that order, and the
 * balance stops at zero after each.
 */
export function jarState(
  entries: Entry[],
  start: string,
  today: string,
  claims: JarClaim[],
  limitFor: (week: string) => number,
): JarState {
  const weeks = closedWeeks(start, today).map((week) => {
    const last = addDays(week, 6);
    const spent = entries
      .filter((e) => isSpend(e) && e.local_date >= week && e.local_date <= last)
      .reduce((t, e) => t + e.amount_minor, 0);
    const limit = limitFor(week);
    return { start: week, limit, spent, delta: limit - spent };
  });

  // Stable sort, weeks before claims on the same day, as Kotlin's sortedBy keeps them.
  const events: [string, number][] = [
    ...weeks.map((w): [string, number] => [addDays(w.start, 7), w.delta]),
    ...claims.map((c): [string, number] => [c.day, -c.amount]),
  ];
  events.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  let balance = 0;
  for (const [, change] of events) balance = Math.max(0, balance + change);

  let streak = 0;
  for (let i = weeks.length - 1; i >= 0 && weeks[i].delta >= 0; i--) streak++;
  return { balance, weeks, streak };
}

export type GoalStatus = "LOCKED" | "UNLOCKED" | "CLAIMED";

export type GoalProgress = {
  goal: JarGoal;
  margin: number;
  /** What the Jar must hold for this goal; for a claimed one, what it took. */
  threshold: number;
  status: GoalStatus;
  /** 0..1 toward threshold; 1 once unlocked or claimed. */
  fraction: number;
};

/**
 * The live goals in slot order, each with the amount the Jar needs before it
 * unlocks. A claimed goal keeps only its margin in the stack.
 * 2.800 / 1.000 / 4.000 ₺ unlock at 3.100, 4.600, 9.600.
 */
export function goalPath(goals: JarGoal[], balance: number): GoalProgress[] {
  let running = 0;
  return [...goals]
    .sort((a, b) => a.slot - b.slot)
    .map((goal) => {
      const margin = slotMargin(goal.slot);
      if (isClaimed(goal)) {
        running += margin;
        return { goal, margin, threshold: goal.claimed_price_minor ?? priceOf(goal), status: "CLAIMED" as const, fraction: 1 };
      }
      running += priceOf(goal) + margin;
      const unlocked = balance >= running;
      return {
        goal,
        margin,
        threshold: running,
        status: unlocked ? ("UNLOCKED" as const) : ("LOCKED" as const),
        fraction: unlocked ? 1 : Math.min(1, Math.max(0, balance / Math.max(1, running))),
      };
    });
}

/** What fast food cost in the week holding `today`. */
export function fastFoodThisWeek(entries: Entry[], today: string): number {
  const start = weekStartOf(today);
  const end = addDays(start, 6);
  return entries
    .filter((e) => isSpend(e) && e.category === FAST_FOOD && e.local_date >= start && e.local_date <= end)
    .reduce((t, e) => t + e.amount_minor, 0);
}

/** The goal fast food is measured against: the first one not yet claimed. */
export function nextGoal(goals: JarGoal[]): JarGoal | null {
  return goals.filter((g) => !isClaimed(g)).sort((a, b) => a.slot - b.slot)[0] ?? null;
}

/** `amount` as a whole percentage of the goal's price, at least 1 for any spend. */
export function shareOf(amount: number, goal: Pick<JarGoal, "price_minor" | "current_price_minor">): number {
  if (amount <= 0) return 0;
  // Math.round on halves matches Kotlin's Math.round for positives.
  return Math.max(1, Math.round((amount * 100) / Math.max(1, priceOf(goal))));
}

export type JarView = {
  started: boolean;
  balance: number;
  streak: number;
  lastWeek: JarWeek | null;
  week: Budget;
  path: GoalProgress[];
  shelf: JarGoal[];
  fastFoodWeek: number;
  nextGoal: JarGoal | null;
};

/**
 * Everything the Jar draws. `claimDay` turns a claim's instant into the day it
 * fell on where the viewer stands (the browser passes localDateString).
 */
export function jarView(args: {
  entries: Entry[];
  goals: JarGoal[];
  claimed: JarGoal[];
  limits: Record<string, number>;
  start: string | null;
  weekly: number;
  monthly: number;
  today: string;
  claimDay: (at: string) => string;
}): JarView {
  const { entries, goals, claimed, limits, start, weekly, monthly, today, claimDay } = args;
  const state = start
    ? jarState(
        entries,
        start,
        today,
        claimed.map((g) => ({ day: claimDay(g.claimed_at!), amount: g.claimed_price_minor ?? priceOf(g) })),
        (week) => limits[week] ?? weekLimit(entries, weekly, monthly, week),
      )
    : null;
  const balance = state?.balance ?? 0;
  return {
    started: start !== null,
    balance,
    streak: state?.streak ?? 0,
    lastWeek: state?.weeks.at(-1) ?? null,
    week: budgetFor(entries, weekLimit(entries, weekly, monthly, today), today),
    path: goalPath(goals, balance),
    shelf: claimed,
    fastFoodWeek: fastFoodThisWeek(entries, today),
    nextGoal: nextGoal(goals),
  };
}

// ---- input -----------------------------------------------------------------

type Raw = Record<string, unknown>;

export type GoalInput = {
  clientId: string;
  slot: number;
  name: string;
  priceMinor: number;
  link: string | null;
  photoUrl: string | null;
  createdAt: string | null;
  claimedAt: string | null;
  claimedPriceMinor: number | null;
  retiredAt: string | null;
  updatedAt: string;
  deletedAt: string | null;
};

const iso = (v: unknown): string | null | undefined => {
  if (v === undefined || v === null) return null;
  return typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : undefined;
};
const isMinor = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0 && (v as number) <= 99_999_999_999;

/** A link the price watcher may fetch: http(s) only, nothing local. */
export function readLink(v: unknown): string | null | undefined {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string" || v.length > 2000) return undefined;
  try {
    const url = new URL(v.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** A goal as the phone pushes it or the website saves it. `now` stamps a website write. */
export function readGoal(raw: Raw, now?: string): GoalInput | null {
  const clientId = typeof raw.clientId === "string" && raw.clientId.length <= 80 ? raw.clientId : null;
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  const slot = raw.slot;
  const link = readLink(raw.link);
  const photoUrl = raw.photoUrl === undefined || raw.photoUrl === null ? null : typeof raw.photoUrl === "string" && /^https:\/\//.test(raw.photoUrl) ? raw.photoUrl : undefined;
  const updatedAt = now ?? iso(raw.updatedAt);
  const createdAt = iso(raw.createdAt);
  const claimedAt = iso(raw.claimedAt);
  const retiredAt = iso(raw.retiredAt);
  const deletedAt = iso(raw.deletedAt);
  const claimedPrice = raw.claimedPriceMinor ?? null;
  if (!clientId || !name || name.length > 120 || !(slot === 1 || slot === 2 || slot === 3)) return null;
  if (!isMinor(raw.priceMinor) || link === undefined || photoUrl === undefined || !updatedAt) return null;
  if (createdAt === undefined || claimedAt === undefined || retiredAt === undefined || deletedAt === undefined) return null;
  if (claimedPrice !== null && !isMinor(claimedPrice)) return null;
  return {
    clientId,
    slot,
    name,
    priceMinor: raw.priceMinor,
    link,
    photoUrl,
    createdAt,
    claimedAt,
    claimedPriceMinor: claimedAt ? ((claimedPrice as number | null) ?? raw.priceMinor) : null,
    retiredAt,
    updatedAt,
    deletedAt,
  };
}

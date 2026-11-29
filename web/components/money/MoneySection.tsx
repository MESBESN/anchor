"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/Button";
import { useBanner } from "@/components/Banner";
import { ChevronDownIcon } from "@/components/icons";
import { AccountForm, BudgetForm, EntryForm, SubscriptionForm } from "./MoneyForms";
import { AccountBars, BurnChart, CategoryDonut, MonthPairs, WeekBars, WorthLine } from "./MoneyCharts";
import { WeekReport } from "./WeekReport";
import { JarSection } from "./JarSection";
import { SegmentedControl } from "@/components/SegmentedControl";
import type { MoneyAccountRow, MoneyEntryRow, MoneySubscriptionRow } from "@/lib/db";
import {
  balances,
  breakdown,
  budgetFor,
  cardSummaries,
  daysIn,
  formatMoney,
  monthTotals,
  nextPayment,
  paymentsIn,
  shiftMonth,
  spendByDay,
  summarize,
  weekLimit,
  weekReport,
  weekStartOf,
  worthByDay,
} from "@/lib/money";
import { localDateString } from "@/lib/work";

type MoneyData = {
  entries: MoneyEntryRow[];
  subscriptions: MoneySubscriptionRow[];
  accounts: MoneyAccountRow[];
  weeklyBudget: number;
  monthlyBudget: number;
};

function monthLabel(month: string): string {
  return new Date(`${month}-01T00:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

const CADENCE_LABEL = { WEEKLY: "Weekly", MONTHLY: "Monthly", YEARLY: "Yearly" } as const;

const SAVES = new Set(["saveEntry", "saveAccount", "addSubscription", "setBudget"]);

/** The banner line for a write that went through, in the phone's words. */
function savedLine(body: Record<string, unknown>): string {
  const amount = typeof body.amountMinor === "number" ? formatMoney(body.amountMinor) : "";
  switch (body.op) {
    case "saveEntry":
      if (body.toAccount) return `Moved ${amount} · ${body.account} → ${body.toAccount}`;
      return `${body.income ? "Income" : "Spent"} ${amount} · ${body.account}`;
    case "addSubscription":
      return `Added ${body.name}`;
    case "saveAccount":
      return `Saved ${body.name}`;
    case "setBudget":
      return "Budget saved";
    default:
      return "Saved";
  }
}

/**
 * Money on the website: the same figures as the phone, from the same records.
 *
 * Both sides edit, and the newer edit wins; the phone picks up what is done
 * here on its next sync, and this page shows what the phone has pushed the
 * next time it loads. The figures (this week, this month) are computed here,
 * in the browser, because "today" is the day you are standing in.
 */
export function MoneySection() {
  const [data, setData] = useState<MoneyData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [today] = useState(() => localDateString());
  const [month, setMonth] = useState(() => today.slice(0, 7));
  const [entryForm, setEntryForm] = useState<MoneyEntryRow | "new" | "move" | null>(null);
  const [accountForm, setAccountForm] = useState<MoneyAccountRow | "new" | null>(null);
  const [subscriptionForm, setSubscriptionForm] = useState(false);
  const [editingBudget, setEditingBudget] = useState(false);
  const [weekOpen, setWeekOpen] = useState(false);
  const [tab, setTab] = useState<"spending" | "jar">("spending");
  const say = useBanner();

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/money", { cache: "no-store" });
      if (!res.ok) throw new Error(res.status === 401 ? "Sign in again." : "Could not load Money.");
      setData(await res.json());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load Money.");
    }
  }, []);

  useEffect(() => {
    void load();
    if (location.hash === "#jar") setTab("jar");
  }, [load]);

  /** Sends one write and reloads. Returns the failure to show, or null. */
  const save = useCallback(
    async (body: Record<string, unknown>): Promise<string | null> => {
      try {
        const res = await fetch("/api/money", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          const payload = await res.json().catch(() => null);
          return payload?.error ?? "Could not save.";
        }
        await load();
        if (SAVES.has(String(body.op))) say(savedLine(body));
        return null;
      } catch {
        return "Could not reach the server.";
      }
    },
    [load, say],
  );

  /**
   * Removals happen at once and the banner offers Undo, instead of asking
   * "Sure?" first: the second click was friction on every removal to guard
   * against the rare mistake, and Undo guards against it after the fact.
   */
  const remove = useCallback(
    async (op: string, undoOp: string, clientId: string, line: string) => {
      const failure = await save({ op, clientId });
      if (failure) {
        setError(failure);
        return;
      }
      say(line, () => {
        void save({ op: undoOp, clientId }).then((f) => f && setError(f));
      });
    },
    [save, say],
  );

  if (error && !data) return <p className="field-error">{error}</p>;
  if (!data) return <p className="text-meta">Loading…</p>;

  const { entries, subscriptions, accounts, weeklyBudget, monthlyBudget } = data;
  const limit = weekLimit(entries, weeklyBudget, monthlyBudget, today);
  const budget = budgetFor(entries, limit, today);
  const summary = summarize(entries, subscriptions, month);
  const shown = entries.filter((e) => e.local_date.startsWith(month));
  const byCategory = breakdown(entries, month, false, (e) => e.category);
  const used = Math.min(1, Math.max(0, budget.spentWeek / Math.max(1, budget.limit)));
  const isCurrentMonth = month >= today.slice(0, 7);
  const lastDay = isCurrentMonth ? Number(today.slice(8, 10)) : daysIn(month);
  const held = balances(accounts, entries);
  const total = held.reduce((t, b) => t + b.balance, 0);
  const monthLeft = monthlyBudget - summary.spent;
  const monthUsed = monthlyBudget > 0 ? Math.min(1, Math.max(0, summary.spent / monthlyBudget)) : 0;
  const sixMonths = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5));
  const cards = cardSummaries(accounts, entries, month);
  const formOpen = entryForm !== null;

  const spending = (
    <div className="money">
      {error && <p className="field-error">{error}</p>}

      <section className="money-card money-budget" aria-label="This week">
        <span className="field-label">Left today</span>
        <p className={`money-hero${budget.todayLeft < 0 ? " money-over" : ""}`}>{formatMoney(budget.todayLeft)}</p>
        <div className="money-bar" role="img" aria-label={`${Math.round(used * 100)}% of the week's budget spent`}>
          <div className={`money-bar-fill${budget.weekLeft < 0 ? " money-bar-over" : ""}`} style={{ width: `${used * 100}%` }} />
        </div>
        <dl className="money-figures">
          <Figure label="Spent this week" value={formatMoney(budget.spentWeek)} />
          <Figure label="Week left" value={formatMoney(budget.weekLeft)} tone={budget.weekLeft < 0 ? "over" : "good"} />
          <Figure label="Days left" value={String(budget.daysLeft)} />
        </dl>
        <WeekBars days={weekReport(entries, weekStartOf(today))} limit={budget.limit} today={today} />
        {editingBudget ? (
          <BudgetForm weekly={weeklyBudget} monthly={monthlyBudget} save={save} onDone={() => setEditingBudget(false)} />
        ) : (
          <p className="text-meta">
            {monthlyBudget > 0
              ? `${formatMoney(budget.limit)} this week, from the ${formatMoney(monthlyBudget)} monthly budget. Friday to Thursday.`
              : `Limit ${formatMoney(budget.limit)} a week, Friday to Thursday.`}{" "}
            <button type="button" className="money-link" onClick={() => setEditingBudget(true)}>
              Budgets
            </button>
          </p>
        )}
        <button type="button" className="money-link money-block" aria-expanded={weekOpen} onClick={() => setWeekOpen(!weekOpen)}>
          {weekOpen ? "Hide the week ‹" : "Day by day ›"}
        </button>
      </section>

      {weekOpen && (
        <WeekReport entries={entries} limitFor={(day) => weekLimit(entries, weeklyBudget, monthlyBudget, day)} today={today} />
      )}

      <section className="money-card" aria-label="Where your money is">
        <div className="money-total">
          <span className="field-label">Where it is</span>
          <div className="money-row-actions">
            <button type="button" className="money-link" onClick={() => setEntryForm("move")} disabled={formOpen}>
              Transfer
            </button>
            <button type="button" className="money-link" onClick={() => setAccountForm("new")} disabled={accountForm !== null}>
              Add account
            </button>
          </div>
        </div>
        <p className={`money-hero${total < 0 ? " money-over" : ""}`}>{formatMoney(total)}</p>
        {held.length === 0 ? (
          <p className="text-meta">Add your accounts (cash, each bank, each card) and their balances, and this shows where every lira is.</p>
        ) : (
          <AccountBars balances={held} />
        )}
        {entryForm === "move" && (
          <EntryForm key="move" entry={null} startKind="move" accounts={accounts} save={save} onDone={() => setEntryForm(null)} />
        )}
        {accountForm !== null && (
          <AccountForm
            key={accountForm === "new" ? "new" : accountForm.client_id}
            account={accountForm === "new" ? null : accountForm}
            save={save}
            onDone={() => setAccountForm(null)}
          />
        )}
        {accounts.length > 0 && accountForm === null && (
          <ul className="money-list">
            {accounts.map((a) => (
              <li key={a.client_id} className="money-row money-row-card">
                <span className="money-row-title">
                  {a.name}{" "}
                  <span className="text-meta">
                    opened at {formatMoney(a.opening_minor)}
                    {a.kind === "CARD" && a.cashback_percent > 0 ? ` · ${a.cashback_percent}% cashback` : ""}
                  </span>
                </span>
                <div className="money-row-actions">
                  <button type="button" className="money-link" onClick={() => setAccountForm(a)}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className="money-link"
                    onClick={() => remove("deleteAccount", "restoreAccount", a.client_id, `Removed ${a.name}`)}
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="money-months">
        <button type="button" className="money-step money-step-back" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>
          <ChevronDownIcon size={20} />
        </button>
        <h2 key={month} className="money-month">
          {monthLabel(month)}
        </h2>
        <button
          type="button"
          className="money-step money-step-next"
          aria-label="Next month"
          disabled={isCurrentMonth}
          onClick={() => setMonth(shiftMonth(month, 1))}
        >
          <ChevronDownIcon size={20} />
        </button>
      </div>

      <section className="money-card" aria-label="Month summary">
        <span className="field-label">Net</span>
        <p className="money-hero">{formatMoney(summary.net)}</p>
        <dl className="money-figures">
          <Figure label="In" value={formatMoney(summary.income)} tone="good" />
          <Figure label="Out" value={formatMoney(summary.spent)} />
          <Figure label="Subscriptions" value={formatMoney(summary.subscriptions)} />
        </dl>
        {summary.subscriptions > 0 && (
          <p className="text-meta">After subscriptions {formatMoney(summary.afterSubscriptions)}</p>
        )}
        {monthlyBudget > 0 && (
          <>
            <div className="money-bar" role="img" aria-label={`${Math.round(monthUsed * 100)}% of the monthly budget spent`}>
              <div className={`money-bar-fill${monthLeft < 0 ? " money-bar-over" : ""}`} style={{ width: `${monthUsed * 100}%` }} />
            </div>
            <p className="text-meta">
              Budget {formatMoney(monthlyBudget)} ·{" "}
              <span className={monthLeft < 0 ? "money-over" : "money-in"}>
                {monthLeft < 0 ? `${formatMoney(-monthLeft)} over` : `${formatMoney(monthLeft)} left`}
              </span>
            </p>
          </>
        )}
        <BurnChart month={month} daily={spendByDay(entries, month)} budget={monthlyBudget} lastDay={lastDay} />
      </section>

      <div className="money-charts">
        {byCategory.length > 0 && (
          <section className="money-card" aria-label="Spent on">
            <span className="field-label">Spent on</span>
            <CategoryDonut rows={byCategory} />
          </section>
        )}
        {accounts.length > 0 && (
          <section className="money-card" aria-label="What you hold">
            <span className="field-label">What you hold, day by day</span>
            <WorthLine month={month} values={worthByDay(accounts, entries, month, lastDay)} />
          </section>
        )}
        <section className="money-card" aria-label="Six months">
          <span className="field-label">Six months</span>
          <MonthPairs rows={monthTotals(entries, sixMonths)} />
        </section>
      </div>

      <section className="money-section" aria-label="Entries">
        <div className="money-section-head">
          <h2 className="text-section-heading">Noted</h2>
          {!formOpen && (
            <Button variant="primary" onClick={() => setEntryForm("new")}>
              Add
            </Button>
          )}
        </div>
        {formOpen && entryForm !== "move" && (
          <div className="money-card">
            <EntryForm
              key={entryForm === "new" ? "new" : entryForm.client_id}
              entry={entryForm === "new" ? null : entryForm}
              accounts={accounts}
              save={save}
              onDone={() => setEntryForm(null)}
            />
          </div>
        )}
        {shown.length === 0 && (
          <p className="text-meta">{entries.length === 0 ? "Nothing yet. Add the first one." : "Nothing noted this month."}</p>
        )}
        <ul className="money-list">
          {shown.map((e) => (
            <li key={e.client_id} className="money-row">
              <div className="money-row-main">
                <span className="money-row-title">{e.to_account ? `${e.account} → ${e.to_account}` : e.category}</span>
                <span className="text-meta">
                  {[e.local_date, e.to_account ? "Transfer" : e.account, e.note].filter(Boolean).join("  ·  ")}
                </span>
              </div>
              <span className={`money-amount${e.income ? " money-in" : ""}`}>
                {e.to_account ? "" : e.income ? "+" : "−"}
                {formatMoney(e.amount_minor)}
              </span>
              <div className="money-row-actions">
                <button type="button" className="money-link" onClick={() => setEntryForm(e)}>
                  Edit
                </button>
                <button
                  type="button"
                  className="money-link"
                  onClick={() =>
                    remove("deleteEntry", "restoreEntry", e.client_id, `Deleted ${e.to_account ? "transfer" : e.category} · ${formatMoney(e.amount_minor)}`)
                  }
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="money-section" aria-label="Subscriptions">
        <div className="money-section-head">
          <h2 className="text-section-heading">Subscriptions</h2>
          {!subscriptionForm && (
            <Button variant="secondary" onClick={() => setSubscriptionForm(true)}>
              Add
            </Button>
          )}
        </div>
        {subscriptionForm && (
          <div className="money-card">
            <SubscriptionForm accounts={accounts} save={save} onDone={() => setSubscriptionForm(false)} />
          </div>
        )}
        {subscriptions.length > 0 && <SubscriptionMonth subscriptions={subscriptions} month={month} today={today} />}
        {subscriptions.length === 0 && !subscriptionForm && <p className="text-meta">No subscriptions.</p>}
        <ul className="money-list">
          {subscriptions.map((s) => {
            const next = nextPayment(s, today);
            const ended = s.ended_at !== null;
            return (
              <li key={s.client_id} className="money-row">
                <div className="money-row-main">
                  <span className="money-row-title">{s.name}</span>
                  <span className="text-meta">
                    {CADENCE_LABEL[s.cadence as keyof typeof CADENCE_LABEL]} · {s.account} ·{" "}
                    {ended ? "ended" : next ? `next ${next}` : "no more payments"}
                  </span>
                </div>
                <span className="money-amount">{formatMoney(s.amount_minor)}</span>
                <div className="money-row-actions">
                  {!ended && (
                    <button
                      type="button"
                      className="money-link"
                      onClick={() => remove("endSubscription", "reopenSubscription", s.client_id, `Ended ${s.name}`)}
                    >
                      End
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {cards.length > 0 && (
        <section className="money-section" aria-label="Cards">
          <h2 className="text-section-heading">Cards &amp; cashback</h2>
          <p className="text-meta">
            Spend with a card to count toward it. Note cashback and sign-up bonuses as income, category Cashback or Bonus, on that card.
          </p>
          <ul className="money-list">
            {cards.map((c) => (
              <li key={c.card.client_id} className="money-row money-row-card">
                <div className="money-row-main">
                  <span className="money-row-title">
                    {c.card.name} <span className="text-meta">{c.card.cashback_percent}%</span>
                  </span>
                  <dl className="money-figures">
                    <Figure label="Spent" value={formatMoney(c.spent)} />
                    <Figure label="Should earn" value={formatMoney(c.expected)} />
                    <Figure label="Received" value={formatMoney(c.received)} tone="good" />
                  </dl>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );

  return (
    <div className="money-tabs">
      <SegmentedControl
        label="Money"
        value={tab}
        onChange={(next) => {
          setTab(next);
          // Kept in the address, so a reload or a shared link opens the same face.
          history.replaceState(null, "", next === "jar" ? "#jar" : location.pathname + location.search);
        }}
        options={[
          { value: "spending", label: "Spending" },
          { value: "jar", label: "The Jar" },
        ]}
      />
      {tab === "jar" ? (
        <JarSection entries={entries} weeklyBudget={weeklyBudget} monthlyBudget={monthlyBudget} today={today} />
      ) : (
        spending
      )}
    </div>
  );
}

function Figure({ label, value, tone }: { label: string; value: string; tone?: "good" | "over" }) {
  return (
    <div className="money-figure">
      <dt className="text-meta">{label}</dt>
      <dd className={tone === "good" ? "money-in" : tone === "over" ? "money-over" : undefined}>{value}</dd>
    </div>
  );
}

/**
 * The month's subscription payments, as on the phone: a Monday-first grid with
 * the payment days filled in, then those payments in date order. Follows the
 * page's month arrows.
 */
function SubscriptionMonth({ subscriptions, month, today }: { subscriptions: MoneySubscriptionRow[]; month: string; today: string }) {
  const payments = subscriptions
    .flatMap((s) => paymentsIn(s, month).map((date) => ({ date, sub: s })))
    .sort((a, b) => a.date.localeCompare(b.date));
  const paid = new Set(payments.map((p) => p.date));
  const lead = (new Date(`${month}-01T00:00:00`).getDay() + 6) % 7;
  const days = Array.from({ length: daysIn(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);

  return (
    <div className="money-card sub-month">
      <div className="sub-grid" role="grid" aria-label={`Payments in ${monthLabel(month)}`}>
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
          <span key={i} className="sub-weekday" aria-hidden="true">{d}</span>
        ))}
        {Array.from({ length: lead }, (_, i) => <span key={`lead-${i}`} />)}
        {days.map((day) => (
          <span
            key={day}
            className={`sub-day${paid.has(day) ? " is-paid" : ""}${day === today ? " is-today" : ""}`}
            aria-label={paid.has(day) ? `${day}: payment` : undefined}
          >
            {Number(day.slice(8))}
          </span>
        ))}
      </div>
      {payments.length === 0 ? (
        <p className="text-meta">No payments in {monthLabel(month)}.</p>
      ) : (
        <ul className="sub-payments">
          {payments.map(({ date, sub }) => (
            <li key={`${sub.client_id}-${date}`}>
              <span className="sub-payment-day">{date.slice(8)}</span>
              <span className="sub-payment-name">{sub.name}</span>
              <span className="money-amount">{formatMoney(sub.amount_minor)}</span>
            </li>
          ))}
          <li className="text-meta">Total {formatMoney(payments.reduce((t, p) => t + p.sub.amount_minor, 0))}</li>
        </ul>
      )}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/Button";
import { CardForm, EntryForm, SubscriptionForm } from "./MoneyForms";
import { WeekReport } from "./WeekReport";
import type { MoneyCardRow, MoneyEntryRow, MoneySubscriptionRow } from "@/lib/db";
import {
  breakdown,
  budgetFor,
  cardSummaries,
  formatMoney,
  minorToInput,
  nextPayment,
  parseMinor,
  summarize,
} from "@/lib/money";
import { localDateString } from "@/lib/work";

type MoneyData = {
  entries: MoneyEntryRow[];
  subscriptions: MoneySubscriptionRow[];
  cards: MoneyCardRow[];
  weeklyBudget: number;
};

/** "2026-10" moved by `by` months. */
function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(month: string): string {
  return new Date(`${month}-01T00:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

const CADENCE_LABEL = { WEEKLY: "Weekly", MONTHLY: "Monthly", YEARLY: "Yearly" } as const;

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
  const [entryForm, setEntryForm] = useState<MoneyEntryRow | "new" | null>(null);
  const [cardForm, setCardForm] = useState<MoneyCardRow | "new" | null>(null);
  const [subscriptionForm, setSubscriptionForm] = useState(false);
  const [editingBudget, setEditingBudget] = useState(false);
  const [weekOpen, setWeekOpen] = useState(false);
  const [budgetText, setBudgetText] = useState("");
  // The id of the row whose removal is waiting for a second click.
  const [confirming, setConfirming] = useState<string | null>(null);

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
        return null;
      } catch {
        return "Could not reach the server.";
      }
    },
    [load],
  );

  const remove = useCallback(
    async (op: string, clientId: string) => {
      setConfirming(null);
      const failure = await save({ op, clientId });
      if (failure) setError(failure);
    },
    [save],
  );

  if (error && !data) return <p className="field-error">{error}</p>;
  if (!data) return <p className="text-meta">Loading…</p>;

  const { entries, subscriptions, cards, weeklyBudget } = data;
  const budget = budgetFor(entries, weeklyBudget, today);
  const summary = summarize(entries, subscriptions, month);
  const shown = entries.filter((e) => e.local_date.startsWith(month));
  const byCategory = breakdown(entries, month, false, (e) => e.category);
  const byAccount = breakdown(entries, month, false, (e) => e.account);
  const used = Math.min(1, Math.max(0, budget.spentWeek / Math.max(1, budget.limit)));
  const isCurrentMonth = month >= today.slice(0, 7);
  const budgetMinor = parseMinor(budgetText);

  return (
    <div className="money">
      {error && <p className="field-error">{error}</p>}

      <section className="money-card money-budget" aria-label="Weekly budget">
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
        {editingBudget ? (
          <form
            className="money-inline"
            onSubmit={async (e) => {
              e.preventDefault();
              if (budgetMinor === null) return;
              const failure = await save({ op: "setBudget", weeklyBudgetMinor: budgetMinor });
              if (failure) setError(failure);
              else setEditingBudget(false);
            }}
          >
            <input
              className="money-input"
              inputMode="decimal"
              value={budgetText}
              onChange={(e) => setBudgetText(e.target.value)}
              aria-label="Weekly budget in lira"
              autoFocus
            />
            <Button type="submit" variant="primary" disabled={budgetMinor === null}>
              Save
            </Button>
            <Button type="button" variant="ghost" onClick={() => setEditingBudget(false)}>
              Cancel
            </Button>
          </form>
        ) : (
          <p className="text-meta">
            Limit {formatMoney(budget.limit)} a week, Saturday to Friday.{" "}
            <button
              type="button"
              className="money-link"
              onClick={() => {
                setBudgetText(minorToInput(weeklyBudget));
                setEditingBudget(true);
              }}
            >
              Change
            </button>
          </p>
        )}
        <button type="button" className="money-link money-block" aria-expanded={weekOpen} onClick={() => setWeekOpen(!weekOpen)}>
          {weekOpen ? "Hide the week ‹" : "Day by day ›"}
        </button>
      </section>

      {weekOpen && <WeekReport entries={entries} limit={weeklyBudget} today={today} />}

      <div className="money-months">
        <button type="button" className="money-link" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>
          ‹
        </button>
        <h2 className="money-month">{monthLabel(month)}</h2>
        <button
          type="button"
          className="money-link"
          aria-label="Next month"
          disabled={isCurrentMonth}
          onClick={() => setMonth(shiftMonth(month, 1))}
        >
          ›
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
      </section>

      {byCategory.length > 0 && (
        <section className="money-card money-split" aria-label="Where it went">
          <div>
            <span className="field-label">Spent on</span>
            <Rows rows={byCategory} />
          </div>
          <div>
            <span className="field-label">Spent with</span>
            <Rows rows={byAccount} />
          </div>
        </section>
      )}

      <section className="money-section" aria-label="Entries">
        <div className="money-section-head">
          <h2 className="text-section-heading">Noted</h2>
          {entryForm === null && (
            <Button variant="primary" onClick={() => setEntryForm("new")}>
              Add
            </Button>
          )}
        </div>
        {entryForm !== null && (
          <div className="money-card">
            <EntryForm
              key={entryForm === "new" ? "new" : entryForm.client_id}
              entry={entryForm === "new" ? null : entryForm}
              cards={cards}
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
                <span className="money-row-title">{e.category}</span>
                <span className="text-meta">{[e.local_date, e.account, e.note].filter(Boolean).join("  ·  ")}</span>
              </div>
              <span className={`money-amount${e.income ? " money-in" : ""}`}>
                {e.income ? "+" : "−"}
                {formatMoney(e.amount_minor)}
              </span>
              <div className="money-row-actions">
                <button type="button" className="money-link" onClick={() => setEntryForm(e)}>
                  Edit
                </button>
                {confirming === `e:${e.client_id}` ? (
                  <button type="button" className="money-link money-danger" onClick={() => remove("deleteEntry", e.client_id)}>
                    Sure?
                  </button>
                ) : (
                  <button type="button" className="money-link" onClick={() => setConfirming(`e:${e.client_id}`)}>
                    Remove
                  </button>
                )}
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
            <SubscriptionForm cards={cards} save={save} onDone={() => setSubscriptionForm(false)} />
          </div>
        )}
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
                  {!ended &&
                    (confirming === `s:${s.client_id}` ? (
                      <button type="button" className="money-link money-danger" onClick={() => remove("endSubscription", s.client_id)}>
                        End it?
                      </button>
                    ) : (
                      <button type="button" className="money-link" onClick={() => setConfirming(`s:${s.client_id}`)}>
                        End
                      </button>
                    ))}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="money-section" aria-label="Cards">
        <div className="money-section-head">
          <h2 className="text-section-heading">Cards &amp; cashback</h2>
          {cardForm === null && (
            <Button variant="secondary" onClick={() => setCardForm("new")}>
              Add
            </Button>
          )}
        </div>
        <p className="text-meta">
          Spend with a card to count toward it. Note cashback and sign-up bonuses as income, category Cashback or Bonus, on that card.
        </p>
        {cardForm !== null && (
          <div className="money-card">
            <CardForm
              key={cardForm === "new" ? "new" : cardForm.client_id}
              card={cardForm === "new" ? null : cardForm}
              save={save}
              onDone={() => setCardForm(null)}
            />
          </div>
        )}
        {cards.length === 0 && cardForm === null && <p className="text-meta">No cards yet.</p>}
        <ul className="money-list">
          {cardSummaries(cards, entries, month).map((c) => (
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
              <div className="money-row-actions">
                <button type="button" className="money-link" onClick={() => setCardForm(c.card)}>
                  Edit
                </button>
                {confirming === `c:${c.card.client_id}` ? (
                  <button type="button" className="money-link money-danger" onClick={() => remove("deleteCard", c.card.client_id)}>
                    Sure?
                  </button>
                ) : (
                  <button type="button" className="money-link" onClick={() => setConfirming(`c:${c.card.client_id}`)}>
                    Remove
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>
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

function Rows({ rows }: { rows: [string, number][] }) {
  return (
    <ul className="money-rows">
      {rows.map(([name, minor]) => (
        <li key={name}>
          <span>{name}</span>
          <span className="text-meta">{formatMoney(minor)}</span>
        </li>
      ))}
    </ul>
  );
}

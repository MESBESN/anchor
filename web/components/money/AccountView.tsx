"use client";

import { useState } from "react";
import type { MoneyAccountRow, MoneyEntryRow } from "@/lib/db";
import { accountByDay, accountDebt, accountMoves, cardSummaries, daysIn, formatMoney } from "@/lib/money";
import { WorthLine } from "./MoneyCharts";
import { AccountForm, EntryForm } from "./MoneyForms";
import { Figure, MonthSteps } from "./MoneyParts";

const KIND_LABEL: Record<string, string> = { CASH: "Cash", BANK: "Bank account", CARD: "Credit card" };

const dayLabel = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

/**
 * One account or card, as on the phone: what it holds now, what it held on
 * each day of a month, and every movement in that month with the balance it
 * left behind.
 *
 * `accountKey` is the account's client id, or a plain name for money noted
 * against an account that is gone; that one can be read but not edited.
 */
export function AccountView({
  accountKey,
  accounts,
  entries,
  today,
  error,
  save,
  remove,
  onBack,
  embedded = false,
}: {
  /** Inside the accounts pager: no back link, and the card above already names it. */
  embedded?: boolean;
  accountKey: string;
  accounts: MoneyAccountRow[];
  entries: MoneyEntryRow[];
  today: string;
  error: string | null;
  save: (body: Record<string, unknown>) => Promise<string | null>;
  remove: (op: string, undoOp: string, clientId: string, line: string) => Promise<void>;
  onBack: () => void;
}) {
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [editingAccount, setEditingAccount] = useState(false);
  const [editingEntry, setEditingEntry] = useState<string | null>(null);

  const account = accounts.find((a) => a.client_id === accountKey) ?? null;
  const name = account?.name ?? accountKey;
  const opening = account?.opening_minor ?? 0;
  const moves = accountMoves(name, opening, entries);
  const shown = moves.filter((m) => m.entry.local_date.startsWith(month));
  const balance = moves[0]?.after ?? opening;
  const owed = account?.kind === "CARD" && balance < 0;
  // An entry can be dated ahead; its month has to be reachable, since the balance counts it.
  const newest = moves[0]?.entry.local_date.slice(0, 7) ?? thisMonth;
  const lastMonth = newest > thisMonth ? newest : thisMonth;
  const lastDay = month === thisMonth ? Number(today.slice(8, 10)) : daysIn(month);
  const cashback = account ? cardSummaries([account], entries, month)[0] : undefined;
  const arrived = shown.reduce((t, m) => t + Math.max(0, m.change), 0);
  const left = shown.reduce((t, m) => t + Math.max(0, -m.change), 0);

  const back = embedded ? null : (
    <button type="button" className="money-link money-block" onClick={onBack}>
      ‹ All money
    </button>
  );

  if (!account && moves.length === 0) {
    return (
      <div className="money">
        {back}
        <p className="text-meta">This account is no longer here.</p>
      </div>
    );
  }

  return (
    <div className="money">
      {back}
      {error && <p className="field-error">{error}</p>}

      <section className="money-card" aria-label={name}>
        <div className="money-total">
          <h2 className="text-section-heading">{name}</h2>
          {account && !editingAccount && (
            <div className="money-row-actions">
              <button type="button" className="money-link" onClick={() => setEditingAccount(true)}>
                Edit
              </button>
              <button
                type="button"
                className="money-link"
                onClick={() => {
                  onBack();
                  void remove("deleteAccount", "restoreAccount", account.client_id, `Removed ${account.name}`);
                }}
              >
                Remove
              </button>
            </div>
          )}
        </div>
        {embedded ? (
          <>
            <span className="field-label">Balance now</span>
            <p className={`money-hero${balance < 0 ? " money-over" : ""}`}>{formatMoney(balance)}</p>
            <dl className="money-figures">
              <Figure label="Debt" value={formatMoney(accountDebt(balance))} tone={balance < 0 ? "over" : undefined} />
              <Figure label="Type" value={account ? KIND_LABEL[account.kind] ?? account.kind : "Removed"} />
            </dl>
          </>
        ) : (
          <>
            <span className="field-label">{owed ? "You owe" : "Balance now"}</span>
            <p className={`money-hero${balance < 0 ? " money-over" : ""}`}>{formatMoney(owed ? -balance : balance)}</p>
          </>
        )}
        <p className="text-meta">
          {account
            ? `${KIND_LABEL[account.kind] ?? account.kind} · opened at ${formatMoney(opening)}`
            : "Not one of your accounts, but entries still name it."}
        </p>
        {account && editingAccount && <AccountForm account={account} save={save} onDone={() => setEditingAccount(false)} />}
      </section>

      <MonthSteps month={month} last={lastMonth} onChange={setMonth} />

      <section className="money-card" aria-label="The month on this account">
        <dl className="money-figures">
          <Figure label="In" value={formatMoney(arrived)} tone="good" />
          <Figure label="Out" value={formatMoney(left)} />
        </dl>
        <span className="field-label">Held at the end of each day</span>
        <WorthLine month={month} values={accountByDay(moves, opening, month, lastDay)} label={`Held in ${name}`} />
      </section>

      {account && cashback && (account.cashback_percent > 0 || cashback.received > 0) && (
        <section className="money-card" aria-label="Cashback">
          <span className="field-label">Cashback</span>
          <dl className="money-figures">
            <Figure label="Spent" value={formatMoney(cashback.spent)} />
            <Figure label={`Should earn ${account.cashback_percent}%`} value={formatMoney(cashback.expected)} />
            <Figure label="Received" value={formatMoney(cashback.received)} tone="good" />
          </dl>
        </section>
      )}

      <section className="money-section" aria-label="What moved it">
        <h2 className="text-section-heading">What moved it</h2>
        {shown.length === 0 && <p className="text-meta">Nothing moved this month.</p>}
        <ul className="money-list">
          {shown.map(({ entry: e, change, after }) =>
            editingEntry === e.client_id ? (
              <li key={e.client_id} className="money-card">
                <EntryForm entry={e} accounts={accounts} save={save} onDone={() => setEditingEntry(null)} />
              </li>
            ) : (
              <li key={e.client_id} className="money-row">
                <div className="money-row-main">
                  <span className="money-row-title">{!e.to_account ? e.category : change > 0 ? `From ${e.account}` : `To ${e.to_account}`}</span>
                  <span className="text-meta">{[dayLabel(e.local_date), e.note].filter(Boolean).join("  ·  ")}</span>
                </div>
                <div className="money-row-main money-row-after">
                  <span className={`money-amount${change > 0 ? " money-in" : ""}`}>
                    {change > 0 ? "+" : "−"}
                    {formatMoney(e.amount_minor)}
                  </span>
                  <span className="text-meta">then {formatMoney(after)}</span>
                </div>
                <div className="money-row-actions">
                  <button type="button" className="money-link" onClick={() => setEditingEntry(e.client_id)}>
                    Edit
                  </button>
                </div>
              </li>
            ),
          )}
        </ul>
      </section>
    </div>
  );
}

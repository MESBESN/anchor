"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { SegmentedControl } from "@/components/SegmentedControl";
import type { MoneyCardRow, MoneyEntryRow } from "@/lib/db";
import {
  CASH,
  INCOME_CATEGORIES,
  SPEND_CATEGORIES,
  minorToInput,
  parseMinor,
  type Cadence,
} from "@/lib/money";
import { localDateString } from "@/lib/work";

type Saver = (body: Record<string, unknown>) => Promise<string | null>;

/**
 * Noting one income or one spend, or correcting one. Amount first, a click for
 * the category and the account, nothing else required; the date starts as today.
 */
export function EntryForm({
  entry,
  cards,
  save,
  onDone,
}: {
  entry: MoneyEntryRow | null;
  cards: MoneyCardRow[];
  save: Saver;
  onDone: () => void;
}) {
  const [income, setIncome] = useState(entry?.income ?? false);
  const [amount, setAmount] = useState(entry ? minorToInput(entry.amount_minor) : "");
  const [category, setCategory] = useState(entry?.category ?? "");
  const [account, setAccount] = useState(entry?.account ?? CASH);
  const [note, setNote] = useState(entry?.note ?? "");
  const [date, setDate] = useState(entry?.local_date ?? localDateString());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const minor = parseMinor(amount);
  // A card removed since this entry was noted still has to be choosable, or
  // opening the entry would quietly move it to Cash.
  const accounts = [CASH, ...cards.map((c) => c.name), ...(entry ? [entry.account] : [])].filter(
    (a, i, all) => all.indexOf(a) === i,
  );

  async function submit() {
    if (minor === null || !date) return;
    setBusy(true);
    const failure = await save({
      op: "saveEntry",
      clientId: entry?.client_id ?? crypto.randomUUID(),
      createdAt: entry?.created_at,
      amountMinor: minor,
      income,
      category: category.trim() || (income ? "Income" : "Spending"),
      account,
      note: note.trim() || null,
      localDate: date,
    });
    setBusy(false);
    if (failure) setError(failure);
    else onDone();
  }

  return (
    <form
      className="money-form"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <SegmentedControl
        label="Kind"
        value={income ? "in" : "out"}
        onChange={(v) => setIncome(v === "in")}
        options={[
          { value: "out", label: "Spend" },
          { value: "in", label: "Income" },
        ]}
      />

      <label className="money-field">
        <span className="field-label">Amount (₺)</span>
        <input
          className="money-input"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0,00"
          autoFocus
        />
      </label>

      <div className="money-field">
        <span className="field-label">Category</span>
        <div className="money-chips">
          {(income ? INCOME_CATEGORIES : SPEND_CATEGORIES).map((c) => (
            <button
              key={c}
              type="button"
              className="money-chip"
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
            >
              {c}
            </button>
          ))}
        </div>
        <input className="money-input" value={category} onChange={(e) => setCategory(e.target.value)} />
      </div>

      <div className="money-field">
        <span className="field-label">Account</span>
        <div className="money-chips">
          {accounts.map((a) => (
            <button key={a} type="button" className="money-chip" aria-pressed={account === a} onClick={() => setAccount(a)}>
              {a}
            </button>
          ))}
        </div>
        {income && account !== CASH && (
          <p className="field-hint">Category Cashback or Bonus counts toward this card&apos;s cashback.</p>
        )}
      </div>

      <label className="money-field">
        <span className="field-label">Note (optional)</span>
        <input className="money-input" value={note} onChange={(e) => setNote(e.target.value)} />
      </label>

      <label className="money-field">
        <span className="field-label">Date</span>
        <input className="money-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>

      {error && <p className="field-error">{error}</p>}
      <div className="money-actions">
        <Button type="submit" variant="primary" disabled={minor === null || !date || busy}>
          {entry ? "Save changes" : "Save"}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function SubscriptionForm({
  cards,
  save,
  onDone,
}: {
  cards: MoneyCardRow[];
  save: Saver;
  onDone: () => void;
}) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [cadence, setCadence] = useState<Cadence>("MONTHLY");
  const [start, setStart] = useState(localDateString());
  const [account, setAccount] = useState(CASH);
  const [error, setError] = useState<string | null>(null);
  const minor = parseMinor(amount);

  async function submit() {
    if (minor === null || !name.trim() || !start) return;
    const failure = await save({
      op: "addSubscription",
      clientId: crypto.randomUUID(),
      name,
      amountMinor: minor,
      interval: cadence,
      startDate: start,
      account,
    });
    if (failure) setError(failure);
    else onDone();
  }

  return (
    <form
      className="money-form"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <label className="money-field">
        <span className="field-label">Name</span>
        <input className="money-input" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      <label className="money-field">
        <span className="field-label">Amount (₺)</span>
        <input className="money-input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </label>
      <div className="money-field">
        <span className="field-label">How often</span>
        <SegmentedControl
          label="Interval"
          value={cadence}
          onChange={setCadence}
          options={[
            { value: "WEEKLY", label: "Weekly" },
            { value: "MONTHLY", label: "Monthly" },
            { value: "YEARLY", label: "Yearly" },
          ]}
        />
      </div>
      <label className="money-field">
        <span className="field-label">First payment</span>
        <input className="money-input" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
      </label>
      <div className="money-field">
        <span className="field-label">Paid with</span>
        <div className="money-chips">
          {[CASH, ...cards.map((c) => c.name)].map((a) => (
            <button key={a} type="button" className="money-chip" aria-pressed={account === a} onClick={() => setAccount(a)}>
              {a}
            </button>
          ))}
        </div>
      </div>
      {error && <p className="field-error">{error}</p>}
      <div className="money-actions">
        <Button type="submit" variant="primary" disabled={minor === null || !name.trim() || !start}>
          Add subscription
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function CardForm({
  card,
  save,
  onDone,
}: {
  card: MoneyCardRow | null;
  save: Saver;
  onDone: () => void;
}) {
  const [name, setName] = useState(card?.name ?? "");
  const [percent, setPercent] = useState(card ? String(card.cashback_percent) : "");
  const [error, setError] = useState<string | null>(null);
  const p = Number(percent.trim().replace(",", "."));
  const ok = name.trim() !== "" && percent.trim() !== "" && Number.isFinite(p) && p >= 0 && p <= 100;

  async function submit() {
    if (!ok) return;
    const failure = await save({
      op: "saveCard",
      clientId: card?.client_id ?? crypto.randomUUID(),
      name,
      cashbackPercent: p,
    });
    if (failure) setError(failure);
    else onDone();
  }

  return (
    <form
      className="money-form"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <label className="money-field">
        <span className="field-label">Name</span>
        <input className="money-input" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      <label className="money-field">
        <span className="field-label">Cashback % (0 if none)</span>
        <input className="money-input" inputMode="decimal" value={percent} onChange={(e) => setPercent(e.target.value)} />
      </label>
      {error && <p className="field-error">{error}</p>}
      <div className="money-actions">
        <Button type="submit" variant="primary" disabled={!ok}>
          {card ? "Save card" : "Add card"}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

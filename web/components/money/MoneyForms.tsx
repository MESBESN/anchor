"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { SegmentedControl } from "@/components/SegmentedControl";
import type { MoneyAccountRow, MoneyEntryRow } from "@/lib/db";
import {
  ACCOUNT_COLORS,
  ACCOUNT_KINDS,
  accountColor,
  CASH,
  INCOME_CATEGORIES,
  SPEND_CATEGORIES,
  TRANSFER,
  minorToInput,
  parseMinor,
  parseSignedMinor,
  type AccountKind,
  type Cadence,
} from "@/lib/money";
import { localDateString } from "@/lib/work";

type Saver = (body: Record<string, unknown>) => Promise<string | null>;

type Kind = "out" | "in" | "move";

/**
 * The names an entry can be noted against: the live accounts, or Cash until
 * there are any, plus whatever `keep` already names, so an account removed
 * since an entry was noted is still choosable and opening it moves nothing.
 */
export function accountNames(accounts: MoneyAccountRow[], ...keep: (string | null | undefined)[]): string[] {
  const names = accounts.length ? accounts.map((a) => a.name) : [CASH];
  return [...names, ...keep.filter((k): k is string => Boolean(k))].filter((a, i, all) => all.indexOf(a) === i);
}

/**
 * Noting one income, one spend or one transfer, or correcting one. Amount
 * first, a click for the category and the account, nothing else required; the
 * date starts as today. A transfer moves money from one account to another and
 * is neither income nor spending.
 */
export function EntryForm({
  entry,
  accounts,
  save,
  onDone,
  startKind = "out",
}: {
  entry: MoneyEntryRow | null;
  accounts: MoneyAccountRow[];
  save: Saver;
  onDone: () => void;
  startKind?: Kind;
}) {
  const [kind, setKind] = useState<Kind>(entry ? (entry.to_account ? "move" : entry.income ? "in" : "out") : startKind);
  const [amount, setAmount] = useState(entry ? minorToInput(entry.amount_minor) : "");
  const [category, setCategory] = useState(entry && !entry.to_account ? entry.category : "");
  const names = accountNames(accounts, entry?.account, entry?.to_account);
  const [account, setAccount] = useState(entry?.account ?? names[0]);
  const [toAccount, setToAccount] = useState(entry?.to_account ?? names.find((n) => n !== (entry?.account ?? names[0])) ?? "");
  const [note, setNote] = useState(entry?.note ?? "");
  const [date, setDate] = useState(entry?.local_date ?? localDateString());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const income = kind === "in";
  const move = kind === "move";
  const minor = parseMinor(amount);
  const ok = minor !== null && Boolean(date) && (!move || (toAccount !== "" && toAccount !== account));

  async function submit() {
    if (!ok || minor === null) return;
    setBusy(true);
    const failure = await save({
      op: "saveEntry",
      clientId: entry?.client_id ?? crypto.randomUUID(),
      createdAt: entry?.created_at,
      amountMinor: minor,
      income,
      category: move ? TRANSFER : category.trim() || (income ? "Income" : "Spending"),
      account,
      toAccount: move ? toAccount : null,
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
        value={kind}
        onChange={setKind}
        options={[
          { value: "out", label: "Spend" },
          { value: "in", label: "Income" },
          { value: "move", label: "Transfer" },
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

      {!move && (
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
      )}

      <AccountChips label={move ? "From" : "Account"} names={names} value={account} onChange={setAccount} />
      {move && <AccountChips label="To" names={names.filter((n) => n !== account)} value={toAccount} onChange={setToAccount} />}
      {move && names.length < 2 && <p className="field-hint">Add a second account first: a transfer needs somewhere to go.</p>}
      {income && accounts.find((a) => a.name === account)?.kind === "CARD" && (
        <p className="field-hint">Category Cashback or Bonus counts toward this card&apos;s cashback.</p>
      )}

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
        <Button type="submit" variant="primary" disabled={!ok || busy}>
          {entry ? "Save changes" : "Save"}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function AccountChips({
  label,
  names,
  value,
  onChange,
}: {
  label: string;
  names: string[];
  value: string;
  onChange: (name: string) => void;
}) {
  return (
    <div className="money-field">
      <span className="field-label">{label}</span>
      <div className="money-chips">
        {names.map((a) => (
          <button key={a} type="button" className="money-chip" aria-pressed={value === a} onClick={() => onChange(a)}>
            {a}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SubscriptionForm({
  accounts,
  save,
  onDone,
}: {
  accounts: MoneyAccountRow[];
  save: Saver;
  onDone: () => void;
}) {
  const names = accountNames(accounts);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [cadence, setCadence] = useState<Cadence>("MONTHLY");
  const [start, setStart] = useState(localDateString());
  const [account, setAccount] = useState(names[0]);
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
      <AccountChips label="Paid with" names={names} value={account} onChange={setAccount} />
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

const KIND_NAMES: Record<AccountKind, string> = { CASH: "Cash", BANK: "Bank account", CARD: "Credit card" };

/**
 * One place money sits. The opening balance is what it held when you started
 * noting here; every entry after it moves the balance. A card opens at what you
 * owe on it, as a minus.
 */
export function AccountForm({
  account,
  save,
  onDone,
}: {
  account: MoneyAccountRow | null;
  save: Saver;
  onDone: () => void;
}) {
  const [name, setName] = useState(account?.name ?? "");
  const [kind, setKind] = useState<AccountKind>((account?.kind as AccountKind) ?? "BANK");
  const [opening, setOpening] = useState(account ? minorToInput(account.opening_minor) : "");
  const [percent, setPercent] = useState(account ? String(account.cashback_percent) : "");
  const [color, setColor] = useState<string | null>(account?.color ?? null);
  const [error, setError] = useState<string | null>(null);
  const openingMinor = opening.trim() === "" ? 0 : parseSignedMinor(opening);
  const p = percent.trim() === "" ? 0 : Number(percent.trim().replace(",", "."));
  const ok = name.trim() !== "" && openingMinor !== null && Number.isFinite(p) && p >= 0 && p <= 100;

  async function submit() {
    if (!ok) return;
    const failure = await save({
      op: "saveAccount",
      clientId: account?.client_id ?? crypto.randomUUID(),
      name,
      kind,
      openingMinor,
      cashbackPercent: kind === "CARD" ? p : 0,
      color,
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
        <input className="money-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Bank A" autoFocus />
      </label>
      <div className="money-field">
        <span className="field-label">Kind</span>
        <SegmentedControl label="Kind" value={kind} onChange={setKind} options={ACCOUNT_KINDS.map((k) => ({ value: k, label: KIND_NAMES[k] }))} />
      </div>
      <label className="money-field">
        <span className="field-label">{kind === "CARD" ? "Owed when you start (as a minus, e.g. -1500)" : "Balance when you start (₺)"}</span>
        <input className="money-input" inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="0" />
      </label>
      <div className="money-field">
        <span className="field-label">Card colour</span>
        <ColorPicker value={color} fallback={accountColor({ kind, color: null })} onChange={setColor} />
      </div>
      {kind === "CARD" && (
        <label className="money-field">
          <span className="field-label">Cashback % (0 if none)</span>
          <input className="money-input" inputMode="decimal" value={percent} onChange={(e) => setPercent(e.target.value)} />
        </label>
      )}
      {error && <p className="field-error">{error}</p>}
      <div className="money-actions">
        <Button type="submit" variant="primary" disabled={!ok}>
          {account ? "Save account" : "Add account"}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/**
 * Both budgets. The weekly one always exists; the monthly one is optional, and
 * once set it decides each week's limit instead (see weekLimit).
 */
export function BudgetForm({
  weekly,
  monthly,
  save,
  onDone,
}: {
  weekly: number;
  monthly: number;
  save: Saver;
  onDone: () => void;
}) {
  const [weekText, setWeekText] = useState(minorToInput(weekly));
  const [monthText, setMonthText] = useState(monthly > 0 ? minorToInput(monthly) : "");
  const [error, setError] = useState<string | null>(null);
  const week = parseMinor(weekText);
  const month = monthText.trim() === "" ? 0 : parseMinor(monthText);
  const ok = week !== null && month !== null;

  async function submit() {
    if (!ok) return;
    const failure = await save({ op: "setBudget", weeklyBudgetMinor: week, monthlyBudgetMinor: month });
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
        <span className="field-label">Monthly budget (₺, empty for none)</span>
        <input className="money-input" inputMode="decimal" value={monthText} onChange={(e) => setMonthText(e.target.value)} autoFocus />
        <span className="field-hint">
          Set, it decides each week: what the month has left is shared over its remaining days. Overspend this week and the
          next starts lower.
        </span>
      </label>
      <label className="money-field">
        <span className="field-label">Weekly budget (₺)</span>
        <input className="money-input" inputMode="decimal" value={weekText} onChange={(e) => setWeekText(e.target.value)} />
        <span className="field-hint">Used when there is no monthly budget.</span>
      </label>
      {error && <p className="field-error">{error}</p>}
      <div className="money-actions">
        <Button type="submit" variant="primary" disabled={!ok}>
          Save
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Ten colours and a custom one. "Default" clears it, and the card wears its kind's colour. */
export function ColorPicker({ value, fallback, onChange }: { value: string | null; fallback: string; onChange: (c: string | null) => void }) {
  const custom = value !== null && !ACCOUNT_COLORS.includes(value);
  return (
    <div className="account-colors" role="radiogroup" aria-label="Card colour">
      <button type="button" role="radio" aria-checked={value === null} className="account-swatch account-swatch-default" style={{ background: fallback }} onClick={() => onChange(null)} title="Default">
        <span className="sr-only">Default</span>
      </button>
      {ACCOUNT_COLORS.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={value === c} className="account-swatch" style={{ background: c }} onClick={() => onChange(c)} title={c}>
          <span className="sr-only">{c}</span>
        </button>
      ))}
      <label className={`account-swatch account-swatch-custom${custom ? " account-swatch-on" : ""}`} style={custom ? { background: value } : undefined} title="Custom colour">
        <span className="sr-only">Custom colour</span>
        <input type="color" value={value ?? fallback} onChange={(e) => onChange(e.target.value.toLowerCase())} />
      </label>
    </div>
  );
}

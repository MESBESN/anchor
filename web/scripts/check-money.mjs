// Guards the TypeScript copy of the money math against the Kotlin one. These are
// the numbers asserted in MoneyMathTest.kt: if one side changes and the other
// does not, "left today" would read differently on the phone and the website.
import assert from "node:assert/strict";
import {
  ACCOUNT_COLORS,
  accountColor,
  accountDebt,
  accountByDay,
  accountMoves,
  balances,
  breakdown,
  budgetFor,
  cardSummaries,
  formatMoney,
  minorToInput,
  monthTotals,
  nextPayment,
  parseMinor,
  parseSignedMinor,
  paymentsIn,
  readAccount,
  readBudget,
  readEntry,
  readSubscription,
  spendByDay,
  summarize,
  weekLimit,
  weekReport,
  weekStartOf,
  worthByDay,
} from "../lib/money.ts";

const sub = (cadence, start_date, { ended_at = null, amount_minor = 10_000 } = {}) => ({
  cadence,
  start_date,
  ended_at,
  amount_minor,
});
const entry = (amount_minor, income, local_date, { category = "Misc", account = "Cash", to_account = null } = {}) => ({
  amount_minor,
  income,
  category,
  account,
  to_account,
  local_date,
});
const transfer = (amount_minor, local_date, from, to) =>
  entry(amount_minor, false, local_date, { category: "Transfer", account: from, to_account: to });

// parse and format
assert.equal(parseMinor("12,50"), 1250);
assert.equal(parseMinor("12.5"), 1250);
assert.equal(parseMinor("12"), 1200);
for (const bad of ["0", "-5", "1.234,50", ""]) assert.equal(parseMinor(bad), null, `reject ${bad}`);
assert.equal(formatMoney(5), "0,05 ₺");
assert.equal(formatMoney(123_450), "1.234,50 ₺");
assert.equal(formatMoney(-1200), "-12,00 ₺");
for (const n of [5, 100, 1250, 123_456]) assert.equal(parseMinor(minorToInput(n)), n);

// subscriptions
{
  const s = sub("MONTHLY", "2026-01-31");
  assert.deepEqual(paymentsIn(s, "2026-02"), ["2026-02-28"]);
  assert.deepEqual(paymentsIn(s, "2026-04"), ["2026-04-30"]);
  assert.deepEqual(paymentsIn(s, "2026-03"), ["2026-03-31"]);
}
{
  const s = sub("MONTHLY", "2026-06-15");
  assert.deepEqual(paymentsIn(s, "2026-05"), []);
  assert.deepEqual(paymentsIn(s, "2026-06"), ["2026-06-15"]);
}
assert.deepEqual(
  paymentsIn(sub("WEEKLY", "2026-10-02"), "2026-10"),
  ["2026-10-02", "2026-10-09", "2026-10-16", "2026-10-23", "2026-10-30"],
);
{
  const s = sub("YEARLY", "2024-02-29");
  assert.deepEqual(paymentsIn(s, "2026-03"), []);
  assert.deepEqual(paymentsIn(s, "2026-02"), ["2026-02-28"]);
  assert.deepEqual(paymentsIn(s, "2028-02"), ["2028-02-29"]);
}
{
  const s = sub("MONTHLY", "2026-01-05");
  assert.equal(nextPayment(s, "2026-10-20"), "2026-11-05");
  assert.equal(nextPayment(s, "2026-10-05"), "2026-10-05");
  // ended in 1970, long before it began
  assert.equal(nextPayment(sub("MONTHLY", "2026-01-05", { ended_at: "1970-01-01T00:00:01Z" }), "2026-10-01"), null);
}

// month summary
{
  const entries = [
    entry(500_000, true, "2026-10-01"),
    entry(12_000, false, "2026-10-03"),
    entry(3_000, false, "2026-10-09"),
    entry(99_999, false, "2026-09-30"), // another month
    transfer(70_000, "2026-10-04", "Bank", "Cash"), // moves money, spends none
  ];
  const s = summarize(entries, [sub("MONTHLY", "2026-01-05", { amount_minor: 25_000 })], "2026-10");
  assert.equal(s.income, 500_000);
  assert.equal(s.spent, 15_000);
  assert.equal(s.subscriptions, 25_000);
  assert.equal(s.net, 485_000);
  assert.equal(s.afterSubscriptions, 460_000);
}

// card summary
{
  const card = { name: "Visa", kind: "CARD", cashback_percent: 2.5 };
  const entries = [
    entry(40_000, false, "2026-10-02", { account: "Visa" }),
    entry(10_000, false, "2026-10-05", { account: "Cash" }),
    entry(750, true, "2026-10-06", { category: "Cashback", account: "Visa" }),
    entry(5_000, true, "2026-10-07", { category: "Salary", account: "Visa" }),
    transfer(40_000, "2026-10-08", "Bank", "Visa"), // paying it off is not spending on it
  ];
  // Only card accounts get a cashback summary.
  const c = cardSummaries([card, { name: "Bank", kind: "BANK", cashback_percent: 0 }], entries, "2026-10")[0];
  assert.equal(cardSummaries([card, { name: "Bank", kind: "BANK", cashback_percent: 0 }], entries, "2026-10").length, 1);
  assert.equal(c.spent, 40_000);
  assert.equal(c.expected, 1_000);
  assert.equal(c.received, 750);
}

// breakdown
assert.deepEqual(
  breakdown(
    [
      entry(1_000, false, "2026-10-01", { category: "Food" }),
      entry(5_000, false, "2026-10-02", { category: "Bills" }),
      entry(2_000, false, "2026-10-03", { category: "Food" }),
      entry(9_000, true, "2026-10-03", { category: "Salary" }),
      entry(7_000, false, "2026-09-30", { category: "Food" }),
      transfer(8_000, "2026-10-03", "Bank", "Cash"),
    ],
    "2026-10",
    false,
    (e) => e.category,
  ),
  [["Bills", 5_000], ["Food", 3_000]],
);

// the weekly budget. The week runs Friday to Thursday; 2026-10-02 is a Friday.
{
  const b = budgetFor([], 300_000, "2026-10-02");
  assert.equal(b.daysLeft, 7);
  assert.equal(b.weekLeft, 300_000);
  assert.equal(b.todayLeft, 42_857);
}
{
  const b = budgetFor([entry(10_000, false, "2026-10-02")], 300_000, "2026-10-02");
  assert.equal(b.weekLeft, 290_000);
  assert.equal(b.todayLeft, 42_857 - 10_000);
}
{
  // yesterday's overspend shrinks today's allowance
  const b = budgetFor([entry(120_000, false, "2026-10-02")], 300_000, "2026-10-03");
  assert.equal(b.daysLeft, 6);
  assert.equal(b.todayLeft, 30_000);
}
{
  // thursday: one day left; last week and income do not count
  const b = budgetFor(
    [entry(50_000, false, "2026-10-01"), entry(999_999, true, "2026-10-05"), entry(100_000, false, "2026-10-07")],
    300_000,
    "2026-10-08",
  );
  assert.equal(b.daysLeft, 1);
  assert.equal(b.spentWeek, 100_000);
  assert.equal(b.todayLeft, 200_000);
}
{
  // the week turns over on Friday, not Monday
  const entries = [entry(70_000, false, "2026-10-05")]; // a Monday
  assert.equal(budgetFor(entries, 300_000, "2026-10-08").spentWeek, 70_000); // Thursday, same week
  assert.equal(budgetFor(entries, 300_000, "2026-10-05").daysLeft, 4); // Monday: Mon..Thu
  assert.equal(budgetFor(entries, 300_000, "2026-10-09").spentWeek, 0); // next Friday, a new week
  assert.equal(budgetFor(entries, 300_000, "2026-10-09").daysLeft, 7);
}
{
  // the week report: seven days, spending only, grouped by day
  const entries = [
    entry(28_550, false, "2026-10-02", { category: "Food" }),
    entry(5_000, false, "2026-10-02", { category: "Transport" }),
    entry(94_000, false, "2026-10-04", { category: "Shopping" }),
    entry(999_999, true, "2026-10-03", { category: "Salary" }), // income: left out
    entry(7_000, false, "2026-10-09", { category: "Food" }), // next week: left out
    entry(1_000, false, "2026-10-01", { category: "Food" }), // last week: left out
    transfer(60_000, "2026-10-03", "Bank", "Cash"), // a transfer: left out
  ];
  const start = weekStartOf("2026-10-06");
  assert.equal(start, "2026-10-02");
  const days = weekReport(entries, start);
  assert.equal(days.length, 7);
  assert.equal(days[0].date, "2026-10-02");
  assert.equal(days[6].date, "2026-10-08");
  assert.deepEqual(days.map((d) => d.total), [33_550, 0, 94_000, 0, 0, 0, 0]);
  assert.deepEqual(days[0].entries.map((e) => e.category), ["Food", "Transport"]);
  assert.equal(days.reduce((t, d) => t + d.total, 0), budgetFor(entries, 300_000, "2026-10-06").spentWeek);
}
{
  // over budget goes negative instead of stopping at zero
  const b = budgetFor([entry(350_000, false, "2026-10-02")], 300_000, "2026-10-02");
  assert.equal(b.weekLeft, -50_000);
  assert.ok(b.todayLeft < 0);
}

// the week's limit from a monthly budget. October 2026 has 31 days.
{
  // No monthly budget: the weekly one, as set.
  assert.equal(weekLimit([entry(999_999, false, "2026-10-01")], 300_000, 0, "2026-10-05"), 300_000);

  // A week inside October: the month's remainder at the week's start, shared
  // over the 30 days from Friday 2nd, times the week's seven.
  const entries = [
    entry(100_000, false, "2026-10-01"),
    transfer(50_000, "2026-10-01", "Bank", "Cash"), // not spending
    entry(500_000, true, "2026-10-01"), // income never raises a budget
    entry(80_000, false, "2026-10-04"), // inside the week: moves "left today", not the limit
  ];
  assert.equal(weekLimit(entries, 300_000, 3_100_000, "2026-10-05"), 700_000); // 3_000_000 * 7 / 30

  // A week straddling September and October: six September days from what
  // September had left, one October day from October's budget.
  const straddle = [entry(2_000_000, false, "2026-09-10")];
  assert.equal(weekStartOf("2026-10-01"), "2026-09-25");
  assert.equal(weekLimit(straddle, 300_000, 3_000_000, "2026-10-01"), 1_000_000 + 96_774);

  // A month already blown gives the rest of it nothing, never a negative limit.
  assert.equal(weekLimit([entry(4_000_000, false, "2026-10-01")], 300_000, 3_000_000, "2026-10-05"), 0);
}

// where the money is
{
  const accounts = [
    { name: "Cash", kind: "CASH", opening_minor: 50_000 },
    { name: "Bank A", kind: "BANK", opening_minor: 1_000_000 },
    { name: "Card", kind: "CARD", opening_minor: -150_000 },
  ];
  const entries = [
    entry(500_000, true, "2026-10-01", { account: "Bank A" }),
    entry(20_000, false, "2026-10-02", { account: "Cash" }),
    transfer(100_000, "2026-10-02", "Bank A", "Cash"),
    entry(30_000, false, "2026-10-03", { account: "Card" }),
    transfer(150_000, "2026-10-04", "Bank A", "Card"),
    entry(5_000, false, "2026-10-04", { account: "Old" }), // no such account any more
  ];
  assert.deepEqual(balances(accounts, entries), [
    { name: "Cash", kind: "CASH", balance: 130_000 },
    { name: "Bank A", kind: "BANK", balance: 1_250_000 },
    { name: "Card", kind: "CARD", balance: -30_000 },
    { name: "Old", kind: null, balance: -5_000 },
  ]);

  // what you hold, end of each day: transfers cancel, earlier months carry in
  const worth = worthByDay(
    accounts,
    [
      entry(100_000, true, "2026-09-30"),
      entry(10_000, false, "2026-10-02"),
      transfer(40_000, "2026-10-02", "Bank A", "Cash"),
      entry(5_000, true, "2026-10-03"),
    ],
    "2026-10",
    3,
  );
  assert.deepEqual(worth, [1_000_000, 990_000, 995_000]);

  const daily = spendByDay([entry(10_000, false, "2026-10-02"), transfer(9_000, "2026-10-02", "Bank A", "Cash")], "2026-10");
  assert.equal(daily.length, 31);
  assert.equal(daily[1], 10_000);
  assert.deepEqual(
    monthTotals([entry(7_000, true, "2026-09-03"), entry(2_000, false, "2026-10-01"), transfer(1, "2026-10-01", "A", "B")], ["2026-09", "2026-10"]),
    [
      { month: "2026-09", income: 7_000, spent: 0 },
      { month: "2026-10", income: 0, spent: 2_000 },
    ],
  );
}

// one account's own history: newest first, each with the balance it left
{
  const entries = [
    transfer(150_000, "2026-10-04", "Bank A", "Card"),
    entry(20_000, false, "2026-10-02", { account: "Cash" }),
    transfer(100_000, "2026-10-02", "Bank A", "Cash"),
    entry(500_000, true, "2026-09-30", { account: "Bank A" }),
  ];
  const bank = accountMoves("Bank A", 1_000_000, entries);
  assert.deepEqual(bank.map((m) => [m.change, m.after]), [[-150_000, 1_250_000], [-100_000, 1_400_000], [500_000, 1_500_000]]);
  assert.deepEqual(accountMoves("Cash", 50_000, entries).map((m) => [m.change, m.after]), [[-20_000, 130_000], [100_000, 150_000]]);
  assert.deepEqual(accountMoves("Card", -150_000, entries).map((m) => m.after), [0]);
  assert.deepEqual(accountMoves("Unused", 5, entries), []);
  const live = [{ name: "Bank A", kind: "BANK", opening_minor: 1_000_000 }];
  assert.equal(bank[0].after, balances(live, entries)[0].balance);
  assert.deepEqual(accountByDay(bank, 1_000_000, "2026-10", 4), [1_500_000, 1_400_000, 1_400_000, 1_250_000]);
  assert.equal(accountByDay(bank, 1_000_000, "2026-09")[28], 1_000_000);
  assert.deepEqual(accountByDay([], 5, "2026-10", 2), [5, 5]);
}

// signed amounts, for an opening balance
assert.equal(parseSignedMinor("-1500"), -150_000);
assert.equal(parseSignedMinor("0"), 0);
assert.equal(parseSignedMinor("0,00"), 0);
assert.equal(parseSignedMinor("12,5"), 1250);
for (const bad of ["", "abc", "--5", "1.234,50"]) assert.equal(parseSignedMinor(bad), null, `reject ${bad}`);
for (const n of [-150_000, -5, 0, 1250]) assert.equal(parseSignedMinor(minorToInput(n)), n);

// input: what arrives from the phone or a form is read strictly. A record that
// does not parse is dropped, never repaired, and never throws.
{
  const at = "2026-10-05T10:00:00.000Z";
  const ok = { clientId: "x", amountMinor: 100, income: false, category: "Food", account: "Cash", localDate: "2026-10-05", updatedAt: at };
  assert.ok(readEntry(ok));
  for (const bad of [
    { ...ok, amountMinor: 0 },
    { ...ok, amountMinor: 1.5 },
    { ...ok, amountMinor: "100" },
    { ...ok, localDate: "2026-02-30" }, // rolls over to March
    { ...ok, localDate: "2026-13-01" }, // no such month; used to throw
    { ...ok, localDate: "05/10/2026" },
    { ...ok, income: "no" },
    { ...ok, category: "  " },
    { ...ok, updatedAt: undefined }, // the phone must say when it edited
    { ...ok, updatedAt: "garbage" },
    { ...ok, clientId: "" },
  ]) {
    assert.equal(readEntry(bad), null, JSON.stringify(bad));
  }
  // a write made on the website is stamped by the server, not trusted from the form
  assert.equal(readEntry({ ...ok, updatedAt: "1999-01-01T00:00:00Z" }, at)?.updatedAt, at);
  assert.ok(readSubscription({ clientId: "s", name: "n", amountMinor: 1, interval: "WEEKLY", startDate: "2026-10-05", account: "Cash", updatedAt: at }));
  assert.equal(readSubscription({ clientId: "s", name: "n", amountMinor: 1, interval: "DAILY", startDate: "2026-10-05", account: "Cash", updatedAt: at }), null);
  // transfers: from one account to a different one, never income
  assert.equal(readEntry({ ...ok, toAccount: "Bank" })?.toAccount, "Bank");
  assert.equal(readEntry(ok)?.toAccount, null);
  assert.equal(readEntry({ ...ok, toAccount: "Cash" }), null);
  assert.equal(readEntry({ ...ok, toAccount: "Bank", income: true }), null);
  // accounts
  const account = { clientId: "a", name: "Card", kind: "CARD", openingMinor: -150_000, cashbackPercent: 2, updatedAt: at };
  assert.equal(readAccount(account)?.openingMinor, -150_000);
  assert.equal(readAccount({ clientId: "a", name: "Cash", kind: "CASH", updatedAt: at })?.openingMinor, 0);
  // colour: kept when unsent, cleared by null or "", any #rrggbb, nothing else
  assert.equal("color" in readAccount(account), false);
  assert.equal(readAccount({ ...account, color: null }).color, null);
  assert.equal(readAccount({ ...account, color: "" }).color, null);
  assert.equal(readAccount({ ...account, color: "#1F9D8B" }).color, "#1f9d8b");
  assert.equal(ACCOUNT_COLORS.length, 10);
  assert.equal(accountColor({ kind: "CARD", color: null }), "#c9a227");
  assert.equal(accountColor({ kind: "BANK" }), "#2f6fde");
  assert.equal(accountColor({ kind: "BANK", color: "#123456" }), "#123456");
  assert.equal(accountDebt(-1500), 1500);
  assert.equal(accountDebt(200), 0);
  for (const bad of [{ kind: "SAVINGS" }, { cashbackPercent: 101 }, { openingMinor: 1.5 }, { name: "" }, { color: "red" }, { color: "#12345" }]) {
    assert.equal(readAccount({ ...account, ...bad }), null, JSON.stringify(bad));
  }
  // budgets: weekly always, monthly optional (0 is none)
  assert.equal(readBudget({ weeklyBudgetMinor: 0, updatedAt: at }), null);
  assert.equal(readBudget({ weeklyBudgetMinor: 1, updatedAt: at })?.monthlyBudgetMinor, 0);
  assert.equal(readBudget({ weeklyBudgetMinor: 1, monthlyBudgetMinor: 900_000, updatedAt: at })?.monthlyBudgetMinor, 900_000);
  assert.equal(readBudget({ weeklyBudgetMinor: 1, monthlyBudgetMinor: -5, updatedAt: at }), null);
}

console.log("money: ok");

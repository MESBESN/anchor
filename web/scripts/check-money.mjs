// Guards the TypeScript copy of the money math against the Kotlin one. These are
// the numbers asserted in MoneyMathTest.kt: if one side changes and the other
// does not, "left today" would read differently on the phone and the website.
import assert from "node:assert/strict";
import {
  breakdown,
  budgetFor,
  cardSummaries,
  formatMoney,
  minorToInput,
  nextPayment,
  parseMinor,
  paymentsIn,
  readBudget,
  readCard,
  readEntry,
  readSubscription,
  summarize,
  weekReport,
  weekStartOf,
} from "../lib/money.ts";

const sub = (cadence, start_date, { ended_at = null, amount_minor = 10_000 } = {}) => ({
  cadence,
  start_date,
  ended_at,
  amount_minor,
});
const entry = (amount_minor, income, local_date, { category = "Misc", account = "Cash" } = {}) => ({
  amount_minor,
  income,
  category,
  account,
  local_date,
});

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
  const card = { name: "Visa", cashback_percent: 2.5 };
  const entries = [
    entry(40_000, false, "2026-10-02", { account: "Visa" }),
    entry(10_000, false, "2026-10-05", { account: "Cash" }),
    entry(750, true, "2026-10-06", { category: "Cashback", account: "Visa" }),
    entry(5_000, true, "2026-10-07", { category: "Salary", account: "Visa" }),
  ];
  const c = cardSummaries([card], entries, "2026-10")[0];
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
    ],
    "2026-10",
    false,
    (e) => e.category,
  ),
  [["Bills", 5_000], ["Food", 3_000]],
);

// the weekly budget. The week runs Saturday to Friday; 2026-10-03 is a Saturday.
{
  const b = budgetFor([], 300_000, "2026-10-03");
  assert.equal(b.daysLeft, 7);
  assert.equal(b.weekLeft, 300_000);
  assert.equal(b.todayLeft, 42_857);
}
{
  const b = budgetFor([entry(10_000, false, "2026-10-03")], 300_000, "2026-10-03");
  assert.equal(b.weekLeft, 290_000);
  assert.equal(b.todayLeft, 42_857 - 10_000);
}
{
  // yesterday's overspend shrinks today's allowance
  const b = budgetFor([entry(120_000, false, "2026-10-03")], 300_000, "2026-10-04");
  assert.equal(b.daysLeft, 6);
  assert.equal(b.todayLeft, 30_000);
}
{
  // friday: one day left; last week and income do not count
  const b = budgetFor(
    [entry(50_000, false, "2026-10-02"), entry(999_999, true, "2026-10-06"), entry(100_000, false, "2026-10-08")],
    300_000,
    "2026-10-09",
  );
  assert.equal(b.daysLeft, 1);
  assert.equal(b.spentWeek, 100_000);
  assert.equal(b.todayLeft, 200_000);
}
{
  // the week turns over on Saturday, not Monday
  const entries = [entry(70_000, false, "2026-10-05")]; // a Monday
  assert.equal(budgetFor(entries, 300_000, "2026-10-09").spentWeek, 70_000); // Friday, same week
  assert.equal(budgetFor(entries, 300_000, "2026-10-05").daysLeft, 5); // Monday: Mon..Fri
  assert.equal(budgetFor(entries, 300_000, "2026-10-10").spentWeek, 0); // next Saturday, a new week
  assert.equal(budgetFor(entries, 300_000, "2026-10-10").daysLeft, 7);
}
{
  // the week report: seven days, spending only, grouped by day
  const entries = [
    entry(28_550, false, "2026-10-03", { category: "Food" }),
    entry(5_000, false, "2026-10-03", { category: "Transport" }),
    entry(94_000, false, "2026-10-05", { category: "Shopping" }),
    entry(999_999, true, "2026-10-04", { category: "Salary" }), // income: left out
    entry(7_000, false, "2026-10-10", { category: "Food" }), // next week: left out
    entry(1_000, false, "2026-10-02", { category: "Food" }), // last week: left out
  ];
  const start = weekStartOf("2026-10-06");
  assert.equal(start, "2026-10-03");
  const days = weekReport(entries, start);
  assert.equal(days.length, 7);
  assert.equal(days[0].date, "2026-10-03");
  assert.equal(days[6].date, "2026-10-09");
  assert.deepEqual(days.map((d) => d.total), [33_550, 0, 94_000, 0, 0, 0, 0]);
  assert.deepEqual(days[0].entries.map((e) => e.category), ["Food", "Transport"]);
  assert.equal(days.reduce((t, d) => t + d.total, 0), budgetFor(entries, 300_000, "2026-10-06").spentWeek);
}
{
  // over budget goes negative instead of stopping at zero
  const b = budgetFor([entry(350_000, false, "2026-10-03")], 300_000, "2026-10-03");
  assert.equal(b.weekLeft, -50_000);
  assert.ok(b.todayLeft < 0);
}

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
  assert.equal(readCard({ clientId: "c", name: "n", cashbackPercent: 101, updatedAt: at }), null);
  assert.ok(readCard({ clientId: "c", name: "n", cashbackPercent: 0, updatedAt: at }));
  assert.equal(readBudget({ weeklyBudgetMinor: 0, updatedAt: at }), null);
}

console.log("money: ok");

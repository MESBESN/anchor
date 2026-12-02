// Guards the TypeScript copy of a habit's goal against the Kotlin one: the
// numbers asserted in GoalMathTest.kt.
import assert from "node:assert/strict";
import { doneDays, goalStatus, nextRunStart, nudge, progressLine, reminder } from "../lib/habitGoal.ts";

const book = { daily: 10, unit: "pages", total: 320, base: 40, startedOn: "2026-12-01", planFrom: "2026-12-01", doneOn: null };
const days = (from, to, amount = 10) => {
  const logs = {};
  for (let d = from; d <= to; d++) logs[`2026-12-${String(d).padStart(2, "0")}`] = amount;
  return logs;
};

{
  const s = goalStatus(book, days(1, 9), "2026-12-10");
  assert.equal(s.progress, 130);
  assert.equal(s.planned, "2026-12-28");
  assert.equal(s.projected, "2026-12-28");
  assert.equal(s.catchUp, null);
  assert.equal(nudge(book, s), null);
  assert.equal(progressLine(book, s), "130 / 320 pages · done ~Dec 28");
  assert.equal(reminder(book, s), "10 pages today · 130 / 320");
}
{
  const s = goalStatus(book, days(1, 7), "2026-12-10");
  assert.equal(s.progress, 110);
  assert.equal(s.catchUp, 30);
  assert.equal(s.projected, "2026-12-30");
  assert.equal(nudge(book, s), "30 pages today keeps you on track for Dec 28");
  const partly = goalStatus(book, { ...days(1, 7), "2026-12-10": 12 }, "2026-12-10");
  assert.equal(nudge(book, partly), "18 more pages today keeps you on track for Dec 28");
  assert.equal(partly.doneToday, true);
}
{
  const s = goalStatus(book, days(1, 1), "2026-12-10");
  assert.equal(s.offPlan, true);
  assert.equal(nudge(book, s), "Behind plan · at 10 a day, done ~Jan 5");
}
{
  const faster = { ...book, daily: 20, planFrom: "2026-12-08" };
  const s = goalStatus(faster, { ...days(1, 7), ...days(8, 9, 20) }, "2026-12-10");
  assert.equal(s.progress, 150);
  assert.equal(s.planned, "2026-12-18");
  assert.equal(s.catchUp, null);
}
{
  const short = { ...book, total: 50 };
  const s = goalStatus(short, days(1, 1), "2026-12-01");
  assert.equal(s.reached, true);
  assert.equal(progressLine(short, s), "50 / 50 pages · finish line reached");
  const finished = { ...short, doneOn: "2026-12-01" };
  const d = goalStatus(finished, days(1, 1), "2026-12-01");
  assert.equal(d.reached, false);
  assert.equal(progressLine(finished, d), "50 / 50 pages · finished Dec 1");
}
{
  const logs = { "2026-12-01": null, "2026-12-02": 4, "2026-12-03": 10 };
  assert.deepEqual(doneDays(logs, 10).sort(), ["2026-12-01", "2026-12-03"]);
  const s = goalStatus(book, { ...logs, "2026-12-04": 4 }, "2026-12-04");
  assert.equal(s.progress, 68);
  assert.equal(s.doneToday, false);
  assert.equal(reminder(book, s), "12 pages today keeps you on track · 68 / 320");
}
{
  const open = { ...book, total: null, base: 0 };
  const s = goalStatus(open, days(1, 3), "2026-12-04");
  assert.equal(progressLine(open, s), "30 pages so far");
  assert.equal(nudge(open, s), null);
}
{
  assert.equal(nextRunStart(true, "2026-12-10"), "2026-12-11");
  assert.equal(nextRunStart(false, "2026-12-10"), "2026-12-10");
  const next = { ...book, base: 0, startedOn: "2026-12-11", planFrom: "2026-12-11" };
  const s = goalStatus(next, days(1, 10), "2026-12-10");
  assert.equal(s.progress, 0);
  assert.equal(s.doneToday, true);
  assert.equal(s.planned, "2027-01-11");
}
console.log("habit goal: ok");

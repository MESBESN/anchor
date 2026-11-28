// Guards the TypeScript copy of the Jar against the Kotlin one: the numbers
// asserted in JarMathTest.kt. 2026-11-06, -13, -20 and -27 are Fridays.
import assert from "node:assert/strict";
import { fastFoodThisWeek, FAST_FOOD, goalPath, jarState, nextGoal, readGoal, shareOf, slotMargin } from "../lib/jar.ts";

const tl = 100;
const limit = 3_000 * tl;
const spend = (lira, local_date, category = "Food") => ({ amount_minor: lira * tl, income: false, category, account: "Cash", local_date, to_account: null });
const income = (lira, local_date) => ({ amount_minor: lira * tl, income: true, category: "Salary", account: "Cash", local_date, to_account: null });
const goal = (slot, lira, { claimed = false, current = null } = {}) => ({
  client_id: `g${slot}`, slot, name: `g${slot}`, price_minor: lira * tl, link: null, photo_url: null,
  current_price_minor: current === null ? null : current * tl, price_checked_at: null,
  claimed_at: claimed ? "2026-11-01T00:00:00Z" : null, claimed_price_minor: claimed ? lira * tl : null, retired_at: null, created_at: "",
});
const state = (entries, start, today, claims = []) => jarState(entries, start, today, claims, () => limit);

assert.deepEqual([1, 2, 3].map(slotMargin), [30_000, 50_000, 100_000]);

{
  const path = goalPath([goal(3, 4_000), goal(1, 2_800), goal(2, 1_000)], 0);
  assert.deepEqual(path.map((p) => p.goal.slot), [1, 2, 3]);
  assert.deepEqual(path.map((p) => p.threshold), [3_100 * tl, 4_600 * tl, 9_600 * tl]);
}
{
  const path = goalPath([goal(1, 2_800, { claimed: true }), goal(2, 1_000), goal(3, 4_000)], 620 * tl);
  assert.equal(path[0].status, "CLAIMED");
  assert.equal(path[1].threshold, 1_800 * tl);
  assert.equal(path[2].threshold, 6_800 * tl);
}
assert.equal(goalPath([goal(1, 2_800)], 3_099 * tl)[0].status, "LOCKED");
assert.equal(goalPath([goal(1, 2_800)], 3_100 * tl)[0].status, "UNLOCKED");
assert.equal(goalPath([goal(1, 2_800)], 3_100 * tl)[0].fraction, 1);
{
  const p = goalPath([goal(1, 2_800, { current: 2_380 })], 2_700 * tl)[0];
  assert.equal(p.threshold, 2_680 * tl);
  assert.equal(p.status, "UNLOCKED");
}
{
  const jar = state([spend(2_380, "2026-11-08"), spend(3_400, "2026-11-15"), spend(1_000, "2026-11-21"), income(50_000, "2026-11-10")], "2026-11-06", "2026-11-27");
  assert.deepEqual(jar.weeks.map((w) => w.delta), [620 * tl, -400 * tl, 2_000 * tl]);
  assert.equal(jar.balance, 2_220 * tl);
  assert.equal(jar.streak, 1);
}
assert.equal(state([spend(3_500, "2026-11-07"), spend(2_380, "2026-11-14")], "2026-11-06", "2026-11-20").balance, 620 * tl);
assert.equal(state([spend(100, "2026-11-27")], "2026-11-27", "2026-11-29").weeks.length, 0);
assert.equal(state([spend(100, "2026-11-27")], "2026-11-27", "2026-12-04").balance, 2_900 * tl);
{
  const jar = state([spend(500, "2026-11-07")], "2026-11-11", "2026-11-13");
  assert.equal(jar.weeks[0].start, "2026-11-06");
  assert.equal(jar.balance, 2_500 * tl);
}
{
  const jar = state([spend(3_500, "2026-11-14")], "2026-11-06", "2026-11-20", [{ day: "2026-11-15", amount: 2_800 * tl }]);
  assert.equal(jar.balance, 0);
  assert.equal(jar.streak, 0);
}
assert.equal(state([spend(3_100, "2026-11-07"), spend(100, "2026-11-14"), spend(3_000, "2026-11-21")], "2026-11-06", "2026-11-27").streak, 2);
{
  const entries = [spend(185, "2026-11-27", FAST_FOOD), spend(300, "2026-11-28", FAST_FOOD), spend(999, "2026-11-28"), spend(400, "2026-11-26", FAST_FOOD)];
  assert.equal(fastFoodThisWeek(entries, "2026-11-29"), 485 * tl);
  const next = nextGoal([goal(1, 2_800, { claimed: true }), goal(2, 1_000)]);
  assert.equal(next.slot, 2);
  assert.equal(shareOf(185 * tl, next), 19);
  assert.equal(shareOf(1, next), 1);
  assert.equal(nextGoal([goal(1, 10, { claimed: true })]), null);
}

// input
const ok = { clientId: "x", slot: 2, name: " Jeans ", priceMinor: 280_000, link: "https://www.zara.com/tr/p1", updatedAt: "2026-11-27T10:00:00Z" };
assert.equal(readGoal(ok).name, "Jeans");
assert.equal(readGoal({ ...ok, slot: 4 }), null);
assert.equal(readGoal({ ...ok, link: "javascript:alert(1)" }), null);
assert.equal(readGoal({ ...ok, link: "file:///etc/passwd" }), null);
assert.equal(readGoal({ ...ok, priceMinor: 0 }), null);
assert.equal(readGoal({ ...ok, claimedAt: "2026-11-27T10:00:00Z" }).claimedPriceMinor, 280_000);

console.log("check-jar: ok");

// the price watcher's reading
{
  const { parsePrice, structuredPrice, isPrivateAddress } = await import("../lib/priceWatch.ts");
  assert.equal(parsePrice("2.799,99 TL"), 279_999);
  assert.equal(parsePrice("2,799.99"), 279_999);
  assert.equal(parsePrice("2.799"), 279_900);
  assert.equal(parsePrice("1,299"), 129_900);
  assert.equal(parsePrice("₺ 449,90"), 44_990);
  assert.equal(parsePrice(1299.5), 129_950);
  assert.equal(parsePrice("free"), null);
  const ld = `<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Jeans","offers":{"@type":"Offer","price":"2799.99","priceCurrency":"TRY"}}</script>`;
  assert.deepEqual(structuredPrice(ld), { price: 279_999, currency: "TRY" });
  const graph = `<script type="application/ld+json">{"@graph":[{"@type":"BreadcrumbList"},{"@type":["Product"],"offers":[{"@type":"AggregateOffer","lowPrice":1500}]}]}</script>`;
  assert.deepEqual(structuredPrice(graph), { price: 150_000, currency: null });
  assert.deepEqual(structuredPrice(`<meta property="product:price:amount" content="3200.00"><meta property="product:price:currency" content="TRY">`), { price: 320_000, currency: "TRY" });
  assert.equal(structuredPrice("<p>no price</p>"), null);
  for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.1.1", "172.20.0.1", "169.254.169.254", "::1", "::ffff:127.0.0.1", "fd00::1"]) assert.ok(isPrivateAddress(ip), ip);
  for (const ip of ["8.8.8.8", "151.101.1.1", "2606:4700::1"]) assert.ok(!isPrivateAddress(ip), ip);
  console.log("check-jar prices: ok");
}

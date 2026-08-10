// Guards the TypeScript copy of the ladder against the Kotlin one. The two
// implementations only stay honest if the numbers are checked, and these are
// the same numbers asserted in ScheduleTest.kt.
import assert from "node:assert/strict";
import { gapAfter, ladder, nextDue, replay } from "../lib/schedule.ts";

assert.deepEqual(
  ladder(),
  [3, 5, 8, 12, 18, 27, 41, 62, 93, 140, 210, 315, 473, 710, 1065, 1598, 2397, 3596, 5394],
  "ladder must match the Kotlin one exactly",
);
assert.equal(gapAfter(1), 3);

// One entry, one rating: counter moves to 1, entry due three reviews later.
{
  const entries = [{ clientId: "a", createdAt: 100 }];
  const reviews = [{ entryClientId: "a", appearanceIndex: 1, rating: 2, ratedAt: 200 }];
  const result = replay(entries, reviews);
  assert.equal(result.globalCount, 1);
  assert.equal(result.entries.get("a").dueAtCount, 4);
  assert.equal(result.lastRatedAt, 200);
}

// An entry written after a review queues behind it, not ahead of it.
{
  const entries = [
    { clientId: "a", createdAt: 100 },
    { clientId: "b", createdAt: 300 },
  ];
  const reviews = [{ entryClientId: "a", appearanceIndex: 1, rating: 1, ratedAt: 200 }];
  const result = replay(entries, reviews);
  assert.equal(result.entries.get("b").dueAtCount, 1);
  assert.equal(nextDue(entries, result).clientId, "b");
}

// The same appearance reported twice counts once.
{
  const entries = [{ clientId: "a", createdAt: 1 }];
  const reviews = [
    { entryClientId: "a", appearanceIndex: 1, rating: 2, ratedAt: 100 },
    { entryClientId: "a", appearanceIndex: 1, rating: 3, ratedAt: 150 },
  ];
  assert.equal(replay(entries, reviews).globalCount, 1);
}

// Twenty ratings retire the entry, and a retired entry is never next.
{
  const entries = [{ clientId: "a", createdAt: 1 }];
  const reviews = Array.from({ length: 20 }, (_, i) => ({
    entryClientId: "a",
    appearanceIndex: i + 1,
    rating: 3,
    ratedAt: 100 + i,
  }));
  const result = replay(entries, reviews);
  assert.equal(result.entries.get("a").retired, true);
  assert.equal(nextDue(entries, result), null);
}

console.log("schedule parity checks passed");

// Guards the TypeScript copy of the ladder against the Kotlin one. The two
// implementations only stay honest if the numbers are checked, and these are
// the same numbers asserted in ScheduleTest.kt.
import assert from "node:assert/strict";
import {
  gapAfter,
  ladder,
  nextDue,
  replay,
  unlocksAt,
  effectiveGap,
  retiredUnfired,
  MIN_INTERVAL_MS,
} from "../lib/schedule.ts";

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

// A batch written in one sitting takes one slot each, so a repeat lands among
// them instead of behind the lot. Mirrors ReplayTest.kt.
{
  const entries = Array.from({ length: 20 }, (_, i) => ({ clientId: `e${i}`, createdAt: i + 1 }));
  const reviews = [{ entryClientId: "e0", appearanceIndex: 1, rating: 3, ratedAt: 1000 }];
  const result = replay(entries, reviews);
  assert.deepEqual(
    entries.slice(1).map((e) => result.entries.get(e.clientId).dueAtCount),
    Array.from({ length: 19 }, (_, i) => i + 1),
    "unseen entries must take one due position each",
  );
  assert.equal(result.entries.get("e0").dueAtCount, 4);
  assert.equal(nextDue(entries, result).clientId, "e1");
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

// The spacing rule, mirroring NextAllowedTest.kt. Both clocks must count, or
// the two surfaces will each release a review the other is holding back.
{
  const none = { globalCount: 0, entries: new Map(), lastRatedAt: null };
  assert.equal(unlocksAt(none, null), null, "nothing rated or shown leaves the queue free");
  assert.equal(unlocksAt({ ...none, lastRatedAt: 1000 }, null), 1000 + MIN_INTERVAL_MS);
  assert.equal(unlocksAt(none, 5000), 5000 + MIN_INTERVAL_MS, "a delivered reminder starts the hour");
  assert.equal(unlocksAt({ ...none, lastRatedAt: 9000 }, 4000), 9000 + MIN_INTERVAL_MS);
  assert.equal(unlocksAt({ ...none, lastRatedAt: 4000 }, 9000), 9000 + MIN_INTERVAL_MS);
}

// ---- borrowed lessons and the evidence gate -------------------------------

// A lived lesson walks the whole ladder on ratings alone, as it always has.
{
  assert.equal(effectiveGap(5, "lived", false), gapAfter(5));
  assert.equal(effectiveGap(12, "lived", false), gapAfter(12));
}

// A borrowed one climbs the first rungs normally, then stops widening.
{
  assert.equal(effectiveGap(1, "learned", false), 3);
  assert.equal(effectiveGap(3, "learned", false), 8);
  assert.equal(effectiveGap(4, "learned", false), 12);
  assert.equal(effectiveGap(9, "witnessed", false), 12, "unfired lessons plateau at rung 4");
  assert.equal(effectiveGap(9, "witnessed", true), gapAfter(9), "evidence releases the hold");
}

// The plateau shows up in the queue, not just in the arithmetic.
{
  const rate = (n) => ({ entryClientId: "a", appearanceIndex: n, rating: 3, ratedAt: 100 + n });
  const five = [1, 2, 3, 4, 5].map(rate);

  const lived = replay([{ clientId: "a", createdAt: 1, source: "lived" }], five);
  assert.equal(lived.entries.get("a").dueAtCount, 5 + gapAfter(5));

  const borrowed = replay([{ clientId: "a", createdAt: 1, source: "learned" }], five);
  assert.equal(borrowed.entries.get("a").dueAtCount, 5 + 12);
  assert.equal(borrowed.entries.get("a").everFired, false);
}

// One firing releases the hold permanently: the reviews after it are spaced by
// the real appearance count, not the clamped one.
{
  const reviews = [1, 2, 3, 4, 5].map((n) => ({
    entryClientId: "a",
    appearanceIndex: n,
    rating: 2,
    ratedAt: 100 + n,
    fired: n === 2,
  }));
  const result = replay([{ clientId: "a", createdAt: 1, source: "learned" }], reviews);
  assert.equal(result.entries.get("a").everFired, true);
  assert.equal(result.entries.get("a").dueAtCount, 5 + gapAfter(5));
}

// Rating warmly is not evidence. Twenty threes with nothing firing retires the
// entry as one that never took.
{
  const reviews = Array.from({ length: 20 }, (_, i) => ({
    entryClientId: "a",
    appearanceIndex: i + 1,
    rating: 3,
    ratedAt: 100 + i,
  }));
  const result = replay([{ clientId: "a", createdAt: 1, source: "learned" }], reviews);
  const state = result.entries.get("a");
  assert.equal(state.retired, true);
  assert.equal(retiredUnfired(state), true, "a borrowed lesson that never fired is not internalised");

  const lived = replay([{ clientId: "a", createdAt: 1, source: "lived" }], reviews);
  assert.equal(retiredUnfired(lived.entries.get("a")), false);
}

// A captured-but-uncommitted candidate is not in the queue at all, and takes
// no due position from the entries that are.
{
  const entries = [
    { clientId: "a", createdAt: 100, committedAt: 100, source: "lived" },
    { clientId: "c", createdAt: 150, committedAt: null, source: "learned" },
    { clientId: "b", createdAt: 200, committedAt: 200, source: "lived" },
  ];
  const result = replay(entries, []);
  assert.equal(result.entries.has("c"), false, "a candidate has no queue state");
  assert.equal(result.entries.get("a").dueAtCount, 0);
  assert.equal(result.entries.get("b").dueAtCount, 1, "the candidate must not consume a slot");
  assert.equal(nextDue(entries, result).clientId, "a");
}

// Committing puts an entry at the back of the line as of the commit, not as of
// the day the quote was first written down.
{
  const entries = [
    { clientId: "old", createdAt: 100, committedAt: 900, source: "learned" },
    { clientId: "new", createdAt: 300, committedAt: 300, source: "lived" },
  ];
  const result = replay(entries, []);
  assert.equal(result.entries.get("new").dueAtCount, 0);
  assert.equal(result.entries.get("old").dueAtCount, 1);
  assert.equal(nextDue(entries, result).clientId, "new");
}

console.log("schedule parity checks passed");

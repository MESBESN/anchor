// Guards the TypeScript copy of the routine rules against the Kotlin one: the
// numbers asserted in RoutineMathTest.kt.
import assert from "node:assert/strict";
import {
  flameTier, isDone, isDue, localClock, isMilestone, leaves, leftLabel, reminderText, routineStreak, stepsLeft, streak, wouldCycle,
} from "../lib/routines.ts";

const step = (id) => ({ id, kind: "step" });
const habit = (id, habitId) => ({ id, kind: "habit", habitId });
const nest = (id, childId) => ({ id, kind: "routine", childId });

const world = {
  routines: {
    m: { id: "m", archived: false, lines: [step("s1"), step("s2"), habit("i1", "h1"), nest("i2", "c"), habit("i3", "h3")] },
    c: { id: "c", archived: false, lines: [step("s3"), habit("i4", "h2"), habit("i5", "h1"), nest("i6", "m")] },
    e: { id: "e", archived: false, lines: [] },
  },
  stepDays: {
    s1: ["2026-12-08", "2026-12-09", "2026-12-10"],
    s2: ["2026-12-09", "2026-12-10"],
    s3: ["2026-12-10"],
  },
  habitDays: { h1: ["2026-12-09", "2026-12-10"], h2: ["2026-12-10"] },
  activeHabits: ["h1", "h2"],
};

// Leaves flatten nesting, once each.
assert.deepEqual(leaves(world, "m").map((l) => l.key), ["s:s1", "s:s2", "h:h1", "s:s3", "h:h2"]);
assert.equal(leaves(world, "c").length, 5);

// Done when every line is done.
assert.equal(isDone(world, "m", "2026-12-10"), true);
assert.equal(stepsLeft(world, "m", "2026-12-10"), 0);
assert.equal(isDone(world, "m", "2026-12-09"), false);
assert.equal(stepsLeft(world, "m", "2026-12-09"), 2);

// Empty is never done.
assert.equal(isDone(world, "e", "2026-12-10"), false);
assert.equal(stepsLeft(world, "e", "2026-12-10"), 0);
assert.equal(leftLabel(0, 0), "Empty");

// Nesting never loops.
const children = { m: ["c"], c: [], x: ["m"] };
assert.equal(wouldCycle(children, "c", "m"), true);
assert.equal(wouldCycle(children, "m", "m"), true);
assert.equal(wouldCycle(children, "x", "c"), false);
assert.equal(wouldCycle(children, "c", "x"), true);

// Streaks.
assert.equal(streak(world.stepDays.s1, "2026-12-10"), 3);
assert.equal(streak(world.stepDays.s2, "2026-12-10"), 2);
assert.equal(streak(world.stepDays.s3, "2026-12-10"), 1);
assert.equal(routineStreak(["2026-12-08", "2026-12-09"], true, "2026-12-10"), 3);
assert.equal(routineStreak(["2026-12-08", "2026-12-09", "2026-12-10"], false, "2026-12-10"), 2);
assert.equal(routineStreak(["2026-12-07"], false, "2026-12-10"), 0);
assert.equal(streak(["2026-08-01", "2026-07-31", "2026-07-30"], "2026-08-01"), 3);

// Milestones and the flame.
assert.deepEqual([6, 7, 30, 100, 150, 200].map(isMilestone), [false, true, true, true, false, true]);
assert.deepEqual([0, 1, 6, 7, 29, 30, 99, 100].map(flameTier), [0, 1, 1, 2, 2, 3, 3, 4]);

// Words.
assert.equal(leftLabel(0, 5), "Done");
assert.equal(leftLabel(1, 5), "1 step left");
assert.equal(leftLabel(3, 5), "3 steps left");
assert.equal(reminderText([]), "All done.");
assert.equal(reminderText(["Water"]), "1 step left · Water");
assert.equal(reminderText(["Water", "Stretch"]), "2 steps left · Water, Stretch");
assert.equal(reminderText(["a", "b", "c", "d", "e"]), "5 steps left · a, b, c +2");

// The website's reminder clock (no Kotlin twin: the phone uses its own alarm).
assert.deepEqual(localClock(new Date("2026-12-10T06:05:00Z"), "Europe/Berlin"), { date: "2026-12-10", time: "07:05" });
assert.deepEqual(localClock(new Date("2026-12-10T23:30:00Z"), "Asia/Tokyo"), { date: "2026-12-11", time: "08:30" });
assert.deepEqual(localClock(new Date("2026-12-10T06:05:00Z"), "Not/AZone"), { date: "2026-12-10", time: "06:05" });
assert.equal(isDue("07:00", "07:05"), true);
assert.equal(isDue("07:00", "06:59"), false);
assert.equal(isDue("07:00", "08:30"), true);
assert.equal(isDue("07:00", "08:31"), false);

console.log("routines: ok");

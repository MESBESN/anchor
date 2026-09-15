// Pins down the ladder and the rules that read it.
//
// Two different things are asserted here and they fail in different ways.
//
// The content checks catch a ladder that has stopped being a ladder: fifty
// steps, seven groups covering every number exactly once, two drills in an
// authored step, and a proof section on every step that has one. The one that
// really matters is the criterion count -- goal_criteria stores a criterion's
// *position*, so inserting one in the middle of an authored proof would
// silently mark the wrong criterion as met on every existing account. There is
// no migration that fixes that after the fact, so the count is recorded here
// and a change to it has to be a deliberate edit of this file.
//
// The rule checks catch the derived state going wrong: groups unlocking early,
// the active cap not holding, a step passing with an unmet criterion.
import assert from "node:assert/strict";
import { GOALS, ACTIVE_LIMIT, authoredSteps, groupOf } from "../../content/goals/catalog.mjs";
import {
  activeSteps,
  blockedReason,
  buildGoalView,
  placementFrontier,
  proofComplete,
  starredForWeek,
} from "../lib/goals.ts";

// ---- the ladder ---------------------------------------------------------

for (const goal of GOALS) {
  const where = goal.slug;

  assert.equal(goal.steps.length, 50, `${where}: a ladder is fifty steps`);

  // Numbered 1..50 with nothing missing and nothing twice. The numbers are
  // how criteria, starred problems and state rows all address a step, so a
  // duplicate is not a cosmetic problem.
  const numbers = goal.steps.map((s) => s.number);
  assert.deepEqual(
    numbers,
    Array.from({ length: 50 }, (_, i) => i + 1),
    `${where}: steps must run 1..50 in order`,
  );

  // Every step falls in exactly one group, and the groups tile the ladder.
  for (const step of goal.steps) {
    assert.ok(groupOf(goal, step.number), `${where} step ${step.number}: no group covers it`);
    assert.ok(step.title, `${where} step ${step.number}: no title`);
  }
  const covered = goal.groups.reduce((n, g) => n + (g.to - g.from + 1), 0);
  assert.equal(covered, 50, `${where}: groups must cover fifty steps between them`);
  for (let i = 1; i < goal.groups.length; i++) {
    assert.equal(
      goal.groups[i].from,
      goal.groups[i - 1].to + 1,
      `${where}: groups must be contiguous`,
    );
  }

  // An authored step is one that can actually be worked, so it must say what
  // it trains, what to read, what to practise, and what would prove it.
  for (const step of authoredSteps(goal)) {
    const at = `${where} step ${step.number}`;
    assert.ok(step.trains.length >= 3, `${at}: 'trains' should explain, not label`);
    assert.ok(step.material?.length >= 2, `${at}: two books, so there is a choice`);
    assert.ok(step.approach?.length >= 3, `${at}: no approach written`);

    // Exactly two, never more. Four active steps is already twelve recurring
    // things once the learner's own drill is counted, and a practice nobody
    // does is worse than no practice at all.
    assert.equal(step.drills?.length, 2, `${at}: a step carries exactly two drills`);
    assert.equal(step.drills[0].cadence, "daily", `${at}: the first drill is daily`);
    assert.equal(step.drills[1].cadence, "weekly", `${at}: the second is weekly`);

    assert.ok(step.proof?.length >= 4, `${at}: a proof needs more than a couple of criteria`);
  }

  // The last line of defence for goal_criteria. If a step's proof changes
  // length, this fails and the number below has to be changed on purpose --
  // at which point whoever changes it has to think about the rows already
  // pointing at the old positions.
  const shape = Object.fromEntries(authoredSteps(goal).map((s) => [s.number, s.proof.length]));
  if (where === "mathematics") {
    assert.deepEqual(shape, {
      14: 5, 15: 5, 16: 5, 17: 5, 18: 5,
      19: 5, 20: 5, 21: 5, 22: 5, 23: 5,
    }, "mathematics: a proof changed length — see the note above");
  }
}

// ---- the rules ----------------------------------------------------------

const maths = GOALS.find((g) => g.slug === "mathematics");
const view = (steps = [], criteria = []) =>
  buildGoalView({ spec: maths, steps, criteria });

const step = (number, over = {}) => ({
  id: number,
  seq: number,
  user_id: 1,
  goal_slug: "mathematics",
  step_number: number,
  started_at: over.started ?? null,
  passed_at: over.passed ?? null,
  placed: over.placed ?? false,
  created_at: "2026-09-01T00:00:00Z",
  updated_at: "2026-09-01T00:00:00Z",
});

{
  // The Base ships done, so The Build is open from the first day and nothing
  // beyond it is. A locked group is not a punishment — it is the difference
  // between order that is real and order that is an accident of timetabling.
  const groups = view();
  assert.equal(groups[0].passed, 13, "The Base is behind you");
  assert.equal(groups[0].open, true);
  assert.equal(groups[1].open, true, "The Build opens once The Base is done");
  assert.equal(groups[2].open, false, "The Reach waits for The Build");
  assert.equal(groups[1].steps.every((s) => s.state === "open"), true);
  assert.equal(groups[2].steps.every((s) => s.state === "locked"), true);
}

{
  // Any step in the open group, in any order: 22 can be started while 14 is
  // untouched, because which semester a course falls in is not an argument
  // about what has to come first.
  const groups = view([step(22, { started: "2026-09-08T00:00:00Z" })]);
  const build = groups[1];
  assert.equal(build.steps.find((s) => s.number === 22).state, "active");
  assert.equal(build.steps.find((s) => s.number === 14).state, "open");
  assert.equal(activeSteps(groups).length, 1);
}

{
  // Four at once, and the fifth is refused. The cap is about the drills the
  // active steps put in your week, not about difficulty.
  const rows = [14, 15, 16, 17].map((n) => step(n, { started: "2026-09-08T00:00:00Z" }));
  const groups = view(rows);
  assert.equal(activeSteps(groups).length, ACTIVE_LIMIT);
  const fifth = groups[1].steps.find((s) => s.number === 18);
  assert.match(blockedReason(groups, fifth) ?? "", /limit/);

  // With one passed, the slot frees.
  const freed = view([
    ...rows.slice(1),
    step(14, { started: "2026-09-08T00:00:00Z", passed: "2026-10-01T00:00:00Z" }),
  ]);
  assert.equal(activeSteps(freed).length, 3);
  assert.equal(blockedReason(freed, freed[1].steps.find((s) => s.number === 18)), null);
}

{
  // A step passes only when every criterion is met. There is no override
  // anywhere: an escape hatch would turn the criteria into a suggestion, and
  // the criteria are the definition of the step.
  const criteria = (n, indices) =>
    indices.map((i) => ({
      id: i,
      seq: i,
      user_id: 1,
      goal_slug: "mathematics",
      step_number: n,
      criterion_index: i,
      met_at: "2026-10-01T00:00:00Z",
      created_at: "2026-10-01T00:00:00Z",
    }));

  const partial = view([step(14, { started: "2026-09-08T00:00:00Z" })], criteria(14, [0, 1, 2, 3]));
  assert.equal(proofComplete(partial[1].steps.find((s) => s.number === 14)), false);

  const full = view(
    [step(14, { started: "2026-09-08T00:00:00Z" })],
    criteria(14, [0, 1, 2, 3, 4]),
  );
  assert.equal(proofComplete(full[1].steps.find((s) => s.number === 14)), true);
}

{
  // Placement: the first step not already true is where you stand. With the
  // Base done and nothing else claimed, that is 14.
  assert.equal(placementFrontier(view()).number, 14);
  assert.equal(
    placementFrontier(view([step(14, { placed: true }), step(15, { placed: true })])).number,
    16,
  );
}

// ---- the starred set ----------------------------------------------------

{
  const star = (clientId, over = {}) => ({
    id: 0,
    seq: over.seq ?? 0,
    user_id: 1,
    client_id: clientId,
    goal_slug: "mathematics",
    step_number: 14,
    label: clientId,
    attempts: over.attempts ?? 0,
    last_tried_on: over.lastTriedOn ?? null,
    cleared_at: over.clearedAt ?? null,
    deleted_at: null,
    created_at: "2026-09-01T00:00:00Z",
    updated_at: "2026-09-01T00:00:00Z",
  });

  // Cleared problems are gone; the rest come back oldest-tried first, and one
  // never tried outranks one tried last week.
  const set = starredForWeek([
    star("cleared", { clearedAt: "2026-09-05T00:00:00Z" }),
    star("tried", { seq: 2, lastTriedOn: "2026-09-05" }),
    star("never", { seq: 3 }),
  ]);
  assert.deepEqual(set.map((s) => s.client_id), ["never", "tried"]);
}

console.log("goals: all checks passed");

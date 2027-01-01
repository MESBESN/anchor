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

// ---- themes: the Goals tab ------------------------------------------------

{
  const { readFileSync } = await import("node:fs");
  const { buildRoadmapViews } = await import("../lib/roadmap.ts");
  const themes = await import("../lib/themes.ts");
  const ideas = await import("../lib/ideas.ts");
  const { rowsOf } = await import("./fixtures/roadmap-rows.mjs");
  const { checkRoadmapDoc, planQuestions, answerIndex, MAX_ACTIVE_THEMES } = await import("./roadmap-doc.mjs");

  assert.equal(themes.MAX_ACTIVE_THEMES, 3);
  assert.equal(MAX_ACTIVE_THEMES, themes.MAX_ACTIVE_THEMES, "the plan check and the app agree on the limit");

  // the engine on a short bank: all of it, up to ten, and eight in ten rounded up
  assert.deepEqual([1, 3, 5, 10, 30].map(ideas.testSize), [1, 3, 5, 10, 10]);
  assert.deepEqual([1, 3, 5, 9, 10].map(ideas.passScoreFor), [1, 3, 4, 8, 8]);

  // the themes block the seed and the site apply is the one in schema.sql
  const { THEME_DDL } = await import("../lib/themesDb.ts").catch(() => ({ THEME_DDL: null }));
  const schema = readFileSync(new URL("../lib/schema.sql", import.meta.url), "utf8");
  const start = schema.indexOf("-- ---- themes (the Goals tab)");
  const block = schema.slice(start, schema.indexOf("-- ---- end of themes", start));
  const statements = block.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").split(";")
    .map((x) => x.trim().replace(/\n\s*/g, " ")).filter(Boolean);
  assert.ok(statements.length >= 10);
  assert.ok(statements.every((x) => /^(CREATE (UNIQUE )?(TABLE|INDEX) IF NOT EXISTS|ALTER TABLE \w+ ADD COLUMN IF NOT EXISTS)/.test(x)), "additive only");
  if (THEME_DDL) assert.deepEqual(THEME_DDL, statements, "lib/themesDb.ts THEME_DDL matches schema.sql");

  // the limit
  const row = (id, status, at) => ({ client_id: id, theme_status: status, created_at: at });
  const rows = [row("a", null, "1"), row("b", "active", "2"), row("c", "active", "3"), row("d", "retired", "4")];
  assert.equal(themes.activeCount(rows), 3);
  assert.equal(themes.activateProblem(rows, "d"), themes.FULL_MESSAGE);
  assert.equal(themes.activateProblem(rows, "a"), null, "an active one is already fine");
  assert.equal(themes.activateProblem(rows.slice(1), "d"), null);

  // the view, from the public example
  const doc = JSON.parse(readFileSync(new URL("../../content/roadmaps/example-theme.json", import.meta.url), "utf8"));
  checkRoadmapDoc(doc);
  const today = "2027-01-20";
  const roadmaps = buildRoadmapViews(rowsOf([doc], { "sketch-contour": { done: "2027-01-10T10:00:00Z" } }), today);
  const items = [];
  doc.books.forEach((b) => {
    items.push({ ...b, kind: "book", parent: null });
    b.chapters.forEach((c) => items.push({ ...c, kind: "chapter", parent: b.id }));
  });
  doc.videos.forEach((v) => items.push({ ...v, kind: "video", parent: null }));
  const itemRows = items.map((i, position) => ({
    client_id: i.id, roadmap_client_id: doc.id, kind: i.kind, parent_client_id: i.parent, title: i.title,
    author: i.author ?? null, url: i.url ?? null, minutes: i.minutes ?? null, week: i.week ?? null,
    level_id: i.level ?? null, step_client_id: i.step ?? null, position,
    done_at: i.id === "sketch-book-seeing-1" ? "2027-01-05T00:00:00Z" : null,
    done_on: i.id === "sketch-book-seeing-1" ? "2027-01-05" : null, deleted_at: null,
  }));
  const questionRows = planQuestions(doc).map((q) => ({
    client_id: q.id, roadmap_client_id: doc.id, target_kind: q.kind, target_client_id: q.target,
    position: q.position, stem: q.stem, options: q.options, answer_index: answerIndex(q), why: q.why ?? null, deleted_at: null,
  }));
  const now = Date.parse("2027-01-20T12:00:00Z");
  const tests = [{
    client_id: "t1", target_kind: "chapter", target_client_id: "sketch-book-seeing-1", test_index: 1,
    score: 2, question_count: 2, completed_at: "2027-01-19T12:00:00Z",
  }];
  const [view] = themes.buildThemeViews({
    rows: [{ client_id: doc.id, theme_status: null, theme_color: "#4f7cac", created_at: "2027-01-01" }],
    roadmaps, items: itemRows, questions: questionRows, tests, today, now,
  });
  assert.equal(view.status, "active");
  assert.equal(view.color, "#4f7cac");
  assert.equal(view.blockTitle, "Block 1: Lines");
  assert.equal(view.books.length, 1);
  assert.equal(view.books[0].chapters.length, 2);
  assert.equal(view.books[0].chaptersDone, 1);
  assert.equal(view.videos[0].weekStarts, "2027-03-08", "week 10 starts nine weeks after the start");
  // steps 1 of 2, chapters 1 of 2, video 0 of 1
  assert.equal(view.progress, 2 / 5);
  assert.ok(view.stepTests["sketch-contour"]);
  const chapterTest = view.books[0].chapters[0].test;
  assert.equal(chapterTest.state, "waiting", "passed yesterday, so it comes back on the gap");
  assert.equal(chapterTest.rung, 2);
  assert.equal(chapterTest.passScore, 2, "two questions: both to pass");
  assert.equal(view.books[0].chapters[1].test, null, "no questions, no test");
  assert.equal(view.videos[0].test.state, "ready");

  // the fourth active theme waits for a place
  const many = ["w", "x", "y", "z"].map((id, i) => ({ client_id: id, theme_status: "active", created_at: String(i) }));
  const manyViews = themes.buildThemeViews({
    rows: many, roadmaps: many.map((r) => ({ ...roadmaps[0], clientId: r.client_id })),
    items: [], questions: [], tests: [], today, now,
  });
  assert.deepEqual(manyViews.map((v) => v.waiting), [false, false, false, true]);

  // the next sitting: never-seen questions first, then the most overdue
  const picked = themes.pickQuestions(questionRows.filter((q) => q.target_client_id === "sketch-book-seeing-1"), [], 0);
  assert.equal(picked.length, 2);
}

console.log("goals: all checks passed");

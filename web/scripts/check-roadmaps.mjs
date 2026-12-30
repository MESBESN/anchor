// Reads every plan in content/roadmaps the way the seed would, and pins down
// the rules the map is drawn by.
//
// A mistake in a plan file throws: a missing prerequisite or a cycle would
// leave steps locked forever. Deadlines that ask for more hours than the week
// has only warn, because whether to work categories side by side or one after
// another is a choice and not a mistake.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { buildRoadmapViews, categoryMembers, stepEstimate } from "../lib/roadmap.ts";
import { firstOpenBranches, layoutMap, mapWidths, SIDES_MIN_WIDTH, stepBoxId } from "../lib/roadmapMap.ts";
import { currentLevel, levelState, shiftLevels } from "../lib/roadmapLevels.ts";
import { addDays } from "../lib/work.ts";
import { checkIdsAcross, checkRoadmapDoc, planWarnings, weeklyLoad } from "./roadmap-doc.mjs";
import { rowsOf } from "./fixtures/roadmap-rows.mjs";

const read = (url) => JSON.parse(readFileSync(url, "utf8"));

// ---- the plans ----------------------------------------------------------

const folder = new URL("../../content/roadmaps/", import.meta.url);
const files = readdirSync(folder).filter((f) => f.endsWith(".json")).sort();
const docs = files.map((file) => {
  const doc = read(new URL(file, folder));
  try {
    checkRoadmapDoc(doc);
  } catch (e) {
    throw new Error(`${file}: ${e.message}`);
  }
  assert.ok(!doc.sample, `${file}: a sample belongs in scripts/fixtures, not among the real plans`);
  const warnings = planWarnings(doc);
  const levels = doc.levels ? `${doc.levels.length} levels, ` : "";
  console.log(`${file}: ${levels}${doc.categories.length} categories, ${doc.nodes.length} steps${warnings.length ? "" : ", fits its week"}`);
  for (const warning of warnings) console.warn(`  WARNING  ${file}: ${warning}`);
  return doc;
});
checkIdsAcross(docs);

// ---- the document check -------------------------------------------------

const sample = read(new URL("./fixtures/sample-plan.json", import.meta.url));
checkRoadmapDoc(sample);
assert.equal(sample.sample, true, "the sample must say it is one, which is what stops the seed");
checkIdsAcross([...docs, sample]);

const broken = (change, message) => {
  const doc = structuredClone(sample);
  change(doc);
  assert.throws(() => checkRoadmapDoc(doc), message);
};
broken((d) => (d.layout = "tree"), /layout must be/);
broken((d) => (d.startDate = "2030-02-30"), /startDate/);
broken((d) => (d.categories[0].deadline = d.startDate), /must come after startDate/);
broken((d) => (d.nodes[0].donewhen = "typo"), /unknown key "donewhen"/);
broken((d) => (d.nodes[0].detail = 3), /detail must be text/);
broken((d) => (d.nodes[0].doneWhen = " "), /doneWhen must be text/);
broken((d) => (d.nodes[0].sourceUrl = "javascript:alert(1)"), /sourceUrl/);
broken((d) => delete d.nodes[0].position, /position/);
broken((d) => (d.nodes[1].id = d.nodes[0].id), /duplicate id/);
broken((d) => (d.nodes[0].prereqs = ["nowhere"]), /unknown prerequisite/);
broken((d) => (d.nodes[0].prereqs = [d.nodes[2].id]), /prerequisite cycle/);
broken((d) => (d.levels[1].startDate = d.levels[0].endDate), /level envelopes: starts before level crumbs is over/);
broken((d) => (d.levels[0].endDate = "2029-12-31"), /ends before it starts/);
broken((d) => (d.levels[0].startDate = "2029-12-31"), /starts before the roadmap/);
broken((d) => delete d.levels[2].endDate, /only the last level may have no endDate/);
broken((d) => delete d.levels[0].weeklyHours, /weeklyHours must be positive/);
broken((d) => (d.levels[1].id = "crumbs"), /duplicate id/);
broken((d) => (d.categories[0].level = "nowhere"), /unknown level nowhere/);
broken((d) => (d.categories[0].level = "horizon"), /holds no steps/);
broken((d) => (d.categories[0].deadline = "2030-03-11"), /falls outside level crumbs/);
broken((d) => delete d.levels, /unknown level/);
assert.throws(() => checkIdsAcross([sample, { ...sample, id: "other" }]), /used by both/);

// ten hours over two weeks beside ten over four is 7.5 a week
{
  const plan = {
    startDate: "2030-01-01",
    weeklyHours: 7.5,
    speedFactor: 2,
    categories: [{ id: "a", deadline: "2030-01-15" }, { id: "b", deadline: "2030-01-29" }],
    nodes: [
      { category: "a", alsoCategories: ["b"], baseHours: 10, hardship: 2 },
      { category: "b", baseHours: 20, hardship: 1 },
    ],
  };
  assert.equal(weeklyLoad(plan), 7.5);
  assert.deepEqual(planWarnings(plan), []);
  assert.match(planWarnings({ ...plan, weeklyHours: 7 })[0], /7\.5 h a week/);
}

// each level is weighed from its own first day against its own hours
{
  assert.deepEqual(planWarnings(sample), []);
  const heavy = structuredClone(sample);
  heavy.levels[1].weeklyHours = 1;
  assert.equal(planWarnings(heavy).length, 1);
  assert.match(planWarnings(heavy)[0], /^Level 2: Envelopes: .* the plan has 1\.$/);
  const waiting = structuredClone(sample);
  waiting.nodes[0].prereqs = ["sample-cloud-1"];
  assert.match(planWarnings(waiting)[0], /sample-biscuit-1: waits on sample-cloud-1, which is in a later level/);
  const empty = structuredClone(sample);
  empty.nodes = empty.nodes.filter((n) => n.category === "sample-biscuit" && !n.alsoCategories);
  empty.nodes.forEach((n) => (n.prereqs = []));
  assert.equal(planWarnings(empty).filter((w) => /no steps yet/.test(w)).length, 2);
}

// ---- the view -----------------------------------------------------------

const today = "2030-01-20";
const at = "2030-01-10T10:00:00.000Z";
const viewOf = (progress) => buildRoadmapViews(rowsOf([sample], progress), today)[0];
const fresh = viewOf({});
{
  assert.equal(fresh.layout, "map");
  assert.equal(fresh.nodes[0].doneWhen, "The dragon has answered in writing.");
  assert.equal(fresh.nodes[2].detail, null);
  assert.equal(stepEstimate(fresh.nodes[0], 1), "3h00");
  assert.equal(stepEstimate({ normalHours: 4, youHours: 1 }, 4), "normally 4h00 → you 1h00");

  // rows read before init-db has added the columns
  const rows = rowsOf([sample]);
  for (const r of rows.roadmaps) {
    delete r.layout;
    delete r.levels;
  }
  for (const c of rows.categories) delete c.level_id;
  for (const n of rows.nodes) {
    delete n.detail;
    delete n.done_when;
  }
  const [old] = buildRoadmapViews(rows, today);
  assert.equal(old.layout, "list");
  assert.ok(old.nodes.every((n) => n.detail === null && n.doneWhen === null));
  assert.deepEqual(old.levels, []);
  assert.ok(old.categories.every((c) => c.levelId === null && c.startDate === "2030-01-01" && !c.upcoming));
}

// ---- levels -------------------------------------------------------------

const levelsOn = (day, progress = {}) => buildRoadmapViews(rowsOf([sample], progress), day)[0];
const doneAll = (...prefixes) =>
  Object.fromEntries(
    sample.nodes.filter((n) => prefixes.some((p) => n.id.startsWith(`sample-${p}`))).map((n) => [n.id, { done: at }]),
  );
const statesOn = (day, progress) => levelsOn(day, progress).levels.map((l) => l.state);
{
  // crumbs runs 1 January to 10 March, and envelopes begins on the 11th
  assert.deepEqual(statesOn("2029-12-31"), ["upcoming", "upcoming", "upcoming", "direction"]);
  assert.deepEqual(statesOn("2030-01-01"), ["current", "upcoming", "upcoming", "direction"]);
  assert.deepEqual(statesOn("2030-03-10"), ["current", "upcoming", "upcoming", "direction"], "the last day still counts");
  assert.deepEqual(statesOn("2030-03-11"), ["open", "current", "upcoming", "direction"]);
  assert.equal(statesOn("2030-03-10", doneAll("biscuit"))[0], "content-done", "in content, not yet in time");
  assert.equal(statesOn("2030-03-11", doneAll("biscuit"))[0], "complete", "in both");
  assert.equal(statesOn("2030-02-01", doneAll("moon", "sock"))[1], "content-done", "a level done before it began");
  assert.equal(statesOn("2032-01-01", doneAll("biscuit", "moon", "sock"))[3], "direction");

  // undoing one step takes a finished level back
  const undone = doneAll("biscuit");
  delete undone["sample-biscuit-3"];
  assert.equal(statesOn("2030-03-11", undone)[0], "open");

  // no steps is nothing to finish, however the dates stand
  const none = { startDate: "2030-01-01", endDate: "2030-01-31", nodeCount: 0, doneCount: 0 };
  assert.equal(levelState({ ...none, today: "2030-01-31" }), "current");
  assert.equal(levelState({ ...none, today: "2030-02-01" }), "over");
}

// a step shared by two of a level's branches is one step
{
  const doc = structuredClone(sample);
  doc.nodes[0].alsoCategories = ["sample-moon", "sample-sock"];
  const envelopes = buildRoadmapViews(rowsOf([doc]), today)[0].levels[1];
  assert.equal(envelopes.nodeCount, 7);
}

// pace runs from the level's first day, and an upcoming level is never behind
{
  const early = levelsOn("2030-03-10");
  assert.ok(early.categories.slice(1).every((c) => c.upcoming && c.behindHours === 0));
  const moon = levelsOn("2030-03-31").categories[1];
  assert.equal(moon.startDate, "2030-03-11");
  assert.ok(Math.abs(moon.expectedYouHours - 15 * (20 / 51)) < 1e-9, "20 of its 51 days, not 89 of 120");
  assert.equal(levelsOn("2030-03-11").categories[1].upcoming, false);
}

// which level the page opens on
{
  const on = (day) => currentLevel(levelsOn(day).levels, day)?.id;
  assert.equal(on("2029-06-01"), "crumbs");
  assert.equal(on("2030-03-10"), "crumbs");
  assert.equal(on("2030-03-11"), "envelopes");
  assert.equal(on("2035-01-01"), "horizon");
  assert.equal(currentLevel([], today), null);
}

// shifting: what has happened stays, the rest moves together
{
  const dates = (r) => r.levels.map((l) => [l.startDate, l.endDate ?? null]);
  const from = (day, days) => shiftLevels(sample.levels, days, day);
  assert.deepEqual(dates(from("2030-02-01", 7)), [
    ["2030-01-01", "2030-03-17"],
    ["2030-03-18", "2030-09-07"],
    ["2030-09-08", "2031-01-07"],
    ["2031-01-08", null],
  ]);
  assert.deepEqual(dates(from("2030-03-11", 7)).slice(0, 2), [
    ["2030-01-01", "2030-03-10"],
    ["2030-03-11", "2030-09-07"],
  ]);
  // every day of the plan: no two levels meet, and no deadline leaves its level
  for (let day = "2029-12-25"; day < "2031-01-10"; day = addDays(day, 1)) {
    const r = from(day, 30);
    assert.ok(r.ok, day);
    for (const [i, l] of r.levels.entries()) if (i) assert.ok(l.startDate > r.levels[i - 1].endDate, day);
    for (const c of sample.categories) {
      const level = r.levels.find((l) => l.id === c.level);
      const deadline = c.deadline >= day ? addDays(c.deadline, 30) : c.deadline;
      assert.ok(deadline >= level.startDate && deadline <= level.endDate, `${day}: ${c.id}`);
    }
  }
  assert.match(from("2030-03-11", -200).error, /before it starts/);
}

// ---- which branches start open ------------------------------------------

// without levels first, where there is one answer for the whole plan
const plainSample = structuredClone(sample);
delete plainSample.levels;
plainSample.categories.forEach((c) => delete c.level);
const plainOf = (progress) => buildRoadmapViews(rowsOf([plainSample], progress), today)[0];
const NEAREST = ["sample-biscuit", "sample-moon", "sample-cloud"];
assert.deepEqual(firstOpenBranches(fresh), NEAREST, "the nearest deadline of each level");
assert.deepEqual(firstOpenBranches(viewOf({ "sample-sock-1": { started: at } })), ["sample-biscuit", "sample-sock", "sample-cloud"]);
assert.deepEqual(firstOpenBranches(plainOf({})), ["sample-biscuit"], "the nearest deadline");
assert.deepEqual(firstOpenBranches(plainOf({ "sample-cloud-1": { started: at } })), ["sample-cloud"], "where the work is");
{
  const biscuits = Object.fromEntries(["1", "2", "3"].map((n) => [`sample-biscuit-${n}`, { done: at }]));
  assert.deepEqual(firstOpenBranches(plainOf(biscuits)), ["sample-moon"], "a finished branch is not next");
  const all = Object.fromEntries(sample.nodes.map((n) => [n.id, { done: at }]));
  assert.deepEqual(firstOpenBranches(plainOf(all)), []);
}

// ---- the layout ---------------------------------------------------------

const lay = (view, open, width) =>
  layoutMap({
    width,
    branches: view.categories.map((c) => ({
      id: c.clientId,
      stepIds: open.includes(c.clientId)
        ? categoryMembers(view, c.clientId).map((n) => stepBoxId(c.clientId, n.clientId))
        : [],
    })),
    // uneven on purpose: titles wrap to different heights
    heightOf: (id) => (id === "root" ? 90 : 42 + (id.length % 4) * 20),
  });

const views = [fresh, ...buildRoadmapViews(rowsOf(docs), today)];
for (const view of views) {
  const everyBranch = view.categories.map((c) => c.clientId);
  for (const width of [280, 343, 700, SIDES_MIN_WIDTH - 1, SIDES_MIN_WIDTH, 984, 1152]) {
    for (const open of [[], everyBranch.slice(0, 1), everyBranch.slice(-1), everyBranch]) {
      const where = `${view.title} at ${width}, ${open.length} open`;
      const map = lay(view, open, width);
      const boxes = [map.root, ...map.branches, ...map.steps];

      assert.equal(map.mode, width < SIDES_MIN_WIDTH ? "tree" : "sides", where);
      assert.equal(map.branches.length, everyBranch.length, where);
      const shown = open.reduce((n, id) => n + categoryMembers(view, id).length, 0);
      assert.equal(map.steps.length, shown, `${where}: a closed branch shows no steps`);
      assert.equal(map.edges.length, map.branches.length + map.steps.length, `${where}: one line to each box`);

      for (const b of boxes) {
        assert.ok(b.width > 0 && b.x >= 0 && b.x + b.width <= width, `${where}: ${b.id} runs off the side`);
        assert.ok(b.y >= 0 && b.y + b.height <= map.height, `${where}: ${b.id} runs off the end`);
      }
      boxes.forEach((a, i) => {
        for (const b of boxes.slice(i + 1)) {
          const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
          assert.ok(apart, `${where}: ${a.id} overlaps ${b.id}`);
        }
      });
      for (const e of map.edges) assert.doesNotMatch(e.path, /NaN|undefined/, where);
    }
  }
}

// opening a branch never sends another across the page
{
  const sideOf = (map) => map.branches.map((b) => b.x);
  assert.deepEqual(sideOf(lay(fresh, [], 1152)), sideOf(lay(fresh, ["sample-moon", "sample-gnome"], 1152)));
  const xs = new Set(sideOf(lay(fresh, [], 1152)));
  assert.equal(xs.size, 2, "branches on both sides");
}

// narrow: each level steps in, and everything reads downwards
{
  const map = lay(fresh, ["sample-biscuit"], 343);
  assert.ok(map.root.x < map.branches[0].x && map.branches[0].x < map.steps[0].x);
  assert.ok(map.branches[0].y < map.steps[0].y && map.steps.at(-1).y < map.branches[1].y);
  assert.equal(mapWidths(343).mode, "tree");
}

console.log("roadmaps: ok");

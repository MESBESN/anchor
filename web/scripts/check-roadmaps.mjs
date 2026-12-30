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
import { checkIdsAcross, checkRoadmapDoc, overloadWarning, weeklyLoad } from "./roadmap-doc.mjs";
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
  const warning = overloadWarning(doc);
  console.log(`${file}: ${doc.categories.length} categories, ${doc.nodes.length} steps${warning ? "" : ", fits its week"}`);
  if (warning) console.warn(`  WARNING  ${file}: ${warning}`);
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
  assert.equal(overloadWarning(plan), null);
  assert.match(overloadWarning({ ...plan, weeklyHours: 7 }), /7\.5 h a week/);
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
  for (const r of rows.roadmaps) delete r.layout;
  for (const n of rows.nodes) {
    delete n.detail;
    delete n.done_when;
  }
  const [old] = buildRoadmapViews(rows, today);
  assert.equal(old.layout, "list");
  assert.ok(old.nodes.every((n) => n.detail === null && n.doneWhen === null));
}

// ---- which branches start open ------------------------------------------

assert.deepEqual(firstOpenBranches(fresh), ["sample-biscuit"], "the nearest deadline");
assert.deepEqual(firstOpenBranches(viewOf({ "sample-cloud-1": { started: at } })), ["sample-cloud"], "where the work is");
{
  const biscuits = Object.fromEntries(["1", "2", "3"].map((n) => [`sample-biscuit-${n}`, { done: at }]));
  assert.deepEqual(firstOpenBranches(viewOf(biscuits)), ["sample-moon"], "a finished branch is not next");
  const all = Object.fromEntries(sample.nodes.map((n) => [n.id, { done: at }]));
  assert.deepEqual(firstOpenBranches(viewOf(all)), []);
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

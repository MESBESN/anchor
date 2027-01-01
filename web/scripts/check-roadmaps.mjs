// Reads every plan in content/roadmaps, and in its private folder where there
// is one, the way the seed would, and pins down
// the rules the map is drawn by.
//
// A mistake in a plan file throws: a missing prerequisite or a cycle would
// leave steps locked forever. Deadlines that ask for more hours than the week
// has only warn, because whether to work categories side by side or one after
// another is a choice and not a mistake.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { buildRoadmapViews, categoryMembers, doneLogLine, dueNext, progressOf, stepEstimate } from "../lib/roadmap.ts";
import { firstOpenBranches, layoutMap, mapWidths, SIDES_MIN_WIDTH, stepBoxId } from "../lib/roadmapMap.ts";
import { currentLevel, levelState, shiftLevels } from "../lib/roadmapLevels.ts";
import { addDays } from "../lib/work.ts";
import {
  checkIdsAcross,
  answerIndex,
  checkRoadmapDoc,
  findRoadmapFile,
  MAX_ACTIVE_THEMES,
  planQuestions,
  placeLevels,
  planWarnings,
  readRoadmapFile,
  roadmapFiles,
  weeklyLoad,
} from "./roadmap-doc.mjs";
import { rowsOf } from "./fixtures/roadmap-rows.mjs";

const read = (url) => JSON.parse(readFileSync(url, "utf8"));

// ---- the plans ----------------------------------------------------------

const docs = roadmapFiles().map((path) => {
  const file = basename(path);
  const doc = readRoadmapFile(path);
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
{
  const active = docs.filter((d) => d.theme && (d.theme.status ?? "active") === "active");
  if (active.length > MAX_ACTIVE_THEMES) {
    console.warn(`  WARNING  ${active.length} theme files say "active"; only ${MAX_ACTIVE_THEMES} can be at once, so the seed refuses the rest.`);
  }
}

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
broken((d) => delete d.levels[0].motto, /mottoText needs a motto/);
broken((d) => (d.nodes[0].bonus = "yes"), /bonus must be true or false/);
broken((d) => (d.categories[0].extraTime = 1), /extraTime must be true or false/);
broken((d) => (d.nodes[0].links = [{ url: "https://example.com" }]), /needs a label and a url/);
broken((d) => (d.nodes[0].links = [{ label: "x", url: "javascript:alert(1)" }]), /must start with http/);
broken((d) => (d.nodes[0].due = "2030-03-02"), /due 2030-03-02 falls outside/);
broken((d) => (d.nodes[3].due = "2030-03-10"), /falls outside 2030-03-11/);
broken((d) => (d.nodes[0].due = "2030-02-30"), /due must be a date/);
broken((d) => (d.nodes[2].prereqs = ["sample-icing"]), /is a bonus step/);
broken((d) => (d.nodes[0].prereqs = ["sample-cloud-1"]), /sample-biscuit-1: waits on sample-cloud-1, which is in a later level/);
// and through a step that belongs to no level
broken((d) => {
  d.categories.push({ id: "loose", title: "Loose", deadline: "2030-12-01", position: 9 });
  d.nodes.push({ id: "loose-1", category: "loose", title: "x", baseHours: 1, hardship: 1, prereqs: ["sample-cloud-1"], position: 20 });
  d.nodes[0].prereqs = ["loose-1"];
}, /sample-biscuit-1: waits on sample-cloud-1/);
assert.throws(() => checkIdsAcross([sample, { ...sample, id: "other" }]), /used by both/);

// ---- themes: books, videos and tests ----------------------------------------

{
  const theme = read(new URL("../../content/roadmaps/example-theme.json", import.meta.url));
  checkRoadmapDoc(theme);
  const qs = planQuestions(theme);
  assert.deepEqual(qs.map((q) => q.kind), ["step", "chapter", "chapter", "video"]);
  assert.equal(answerIndex(qs[0]), 1);
  const bad = (change, message) => {
    const doc = structuredClone(theme);
    change(doc);
    assert.throws(() => checkRoadmapDoc(doc), message);
  };
  bad((d) => (d.theme.colour = "#000000"), /theme: unknown key "colour"/);
  bad((d) => (d.theme.color = "blue"), /color must look like/);
  bad((d) => (d.theme.status = "paused"), /status must be/);
  bad((d) => delete d.theme, /books and videos belong to a theme/);
  bad((d) => (d.books[0].step = "nowhere"), /unknown step nowhere/);
  bad((d) => (d.books[0].level = "nowhere"), /unknown level nowhere/);
  bad((d) => (d.books[0].chapters[1].id = d.books[0].id), /duplicate id/);
  bad((d) => (d.books[0].chapters[0].week = 0), /week must be a whole number/);
  bad((d) => delete d.videos[0].week, /week must be a whole number/);
  bad((d) => (d.videos[0].minutes = 0), /minutes must be positive/);
  bad((d) => (d.videos[0].url = "ftp://x"), /url must start with http/);
  bad((d) => (d.videos[0].questions[0].answer = "E"), /answer must be a letter from A to D/);
  bad((d) => (d.videos[0].questions[0].answer = 1), /answer must be a letter/);
  bad((d) => (d.videos[0].questions[0].options = ["only"]), /2 to 6/);
  bad((d) => (d.videos[0].questions[0].options = ["a", "a", "b"]), /two options are the same/);
  bad((d) => (d.nodes[0].questions[0].prompt = "x"), /unknown key "prompt"/);
  bad((d) => (d.nodes[0].questions = []), /questions must be a list/);
  const twin = structuredClone(theme);
  twin.id = "twin";
  twin.categories = [];
  twin.nodes = [];
  twin.books = [];
  twin.levels = undefined;
  assert.throws(() => checkIdsAcross([theme, twin]), /books and videos: sketch-video-values is used by both/);
}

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
  const empty = structuredClone(sample);
  empty.nodes = empty.nodes.filter((n) => n.id === "sample-biscuit-1" || n.id === "sample-icing");
  empty.nodes.forEach((n) => (n.prereqs = []));
  assert.equal(planWarnings(empty).filter((w) => /no must steps/.test(w)).length, 2);

  // bonus steps and extra time are outside the week, however long they are
  const more = structuredClone(sample);
  more.nodes.find((n) => n.id === "sample-icing").baseHours = 500;
  more.nodes.find((n) => n.id === "sample-biscuit-theory").baseHours = 500;
  assert.deepEqual(planWarnings(more), []);
  more.categories.at(-1).extraTime = false;
  assert.equal(planWarnings(more).length, 1);
}

// finding a file: by path, by name, and a clear word when there is none
{
  const path = join(mkdtempSync(join(tmpdir(), "roadmap-")), "plan.json");
  writeFileSync(path, "{ not json");
  assert.equal(findRoadmapFile(path), path);
  assert.match(findRoadmapFile("math-2026.json"), /content.roadmaps.math-2026\.json$/);
  assert.throws(() => findRoadmapFile("nowhere.json"), /No roadmap file "nowhere\.json"[^]*private.nowhere\.json/);
  assert.throws(() => readRoadmapFile(path), /could not be read as JSON/);
}

// seeding a plan a level at a time
{
  const dates = (r) => r.levels.map((l) => `${l.id} ${l.startDate} ${l.endDate}`);
  const [one, two, , last] = sample.levels;
  const first = [one, { ...last, startDate: two.startDate }];
  const seeded = placeLevels(first, null).levels;
  const file = [one, two, { ...last, startDate: "2030-09-01" }];
  assert.deepEqual(dates(placeLevels(file, seeded)), [
    "crumbs 2030-01-01 2030-03-10",
    "envelopes 2030-03-11 2030-08-31",
    "horizon 2030-09-01 null",
  ]);

  // shifted while the first level was being walked: the new one starts after it
  const shifted = shiftLevels(seeded, 7, "2030-02-01").levels;
  const late = placeLevels(file, shifted);
  assert.deepEqual(dates(late), [
    "crumbs 2030-01-01 2030-03-17",
    "envelopes 2030-03-18 2030-09-07",
    "horizon 2030-09-08 null",
  ]);
  assert.equal(late.delays.get("envelopes"), 7);
  assert.equal(late.levels[1].originalStartDate, "2030-03-11");
  assert.deepEqual(placeLevels(file, late.levels).levels, late.levels, "seeding again changes nothing");

  // shifted once the first was over: only the direction had moved
  const after = shiftLevels(seeded, 7, "2030-03-10").levels.map((l) => (l.id === "crumbs" ? seeded[0] : l));
  assert.deepEqual(dates(placeLevels(file, after)).slice(1), ["envelopes 2030-03-11 2030-08-31", "horizon 2030-09-08 null"]);

  // the direction itself becomes the next level
  const grown = placeLevels([one, { ...first[1], endDate: "2030-08-31", weeklyHours: 4 }], shifted);
  assert.equal(dates(grown)[1], "horizon 2030-03-18 2030-09-07");

  // no room: a level already there keeps its dates, so this is refused
  assert.throws(() => placeLevels([{ ...one, id: "new", endDate: "2030-01-05" }, one], seeded), /already runs from 2030-01-01/);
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
  for (const c of rows.categories) {
    delete c.level_id;
    delete c.extra_time;
  }
  for (const n of rows.nodes) {
    delete n.detail;
    delete n.done_when;
    delete n.bonus;
    delete n.links;
    delete n.due_date;
    delete n.original_due_date;
  }
  const [old] = buildRoadmapViews(rows, today);
  assert.equal(old.layout, "list");
  assert.ok(old.nodes.every((n) => n.detail === null && n.doneWhen === null));
  assert.ok(old.nodes.every((n) => !n.bonus && n.links.length === 0 && n.due === null && n.opensWith === null));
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
  const before = ["closed", "closed", "direction"];
  assert.deepEqual(statesOn("2029-12-31"), ["upcoming", ...before]);
  assert.deepEqual(statesOn("2030-01-01"), ["current", ...before]);
  assert.deepEqual(statesOn("2030-03-10"), ["current", ...before], "the last day still counts");
  assert.deepEqual(statesOn("2030-03-11"), ["open", ...before], "and the next stays closed");
  assert.deepEqual(statesOn("2030-03-10", doneAll("biscuit")), ["content-done", ...before], "in content, not in time");
  assert.deepEqual(statesOn("2030-03-11", doneAll("biscuit")), ["complete", "current", "closed", "direction"], "in both");
  assert.deepEqual(statesOn("2030-10-01", doneAll("biscuit")), ["complete", "open", "closed", "direction"], "opened late");
  assert.equal(statesOn("2032-01-01", doneAll("biscuit", "moon", "sock"))[3], "direction");

  // undoing one step takes a finished level back, and closes the next
  const undone = doneAll("biscuit");
  delete undone["sample-biscuit-3"];
  assert.deepEqual(statesOn("2030-03-11", undone).slice(0, 2), ["open", "closed"]);
  assert.deepEqual(levelsOn("2030-03-11", undone).levels[0].left, ["sample-biscuit-3"]);
  assert.deepEqual(levelsOn("2030-03-11", undone).levels[2].waitingOn, ["crumbs", "envelopes"]);

  // the icing is a bonus: not done above, never left, and counted by itself
  const crumbs = levelsOn("2030-03-11", doneAll("biscuit")).levels[0];
  assert.deepEqual([crumbs.nodeCount, crumbs.doneCount, crumbs.bonusCount, crumbs.bonusDoneCount], [5, 5, 1, 0]);
  assert.deepEqual([crumbs.youHours, crumbs.extraHours], [11, 2], "the licence is extra time");
  assert.equal(crumbs.motto, sample.levels[0].motto);
  assert.equal(crumbs.mottoText, sample.levels[0].mottoText);

  // a level of bonus steps alone holds nothing up
  const doc = structuredClone(sample);
  for (const n of doc.nodes) if (["sample-biscuit", "sample-licence"].includes(n.category)) n.bonus = true;
  assert.deepEqual(
    buildRoadmapViews(rowsOf([doc]), "2030-03-11")[0].levels.map((l) => l.state).slice(0, 2),
    ["complete", "current"],
  );

  // in a gap between two levels the next is open before its first day
  const gap = structuredClone(sample);
  gap.levels[0].endDate = "2030-03-07";
  const between = buildRoadmapViews(rowsOf([gap], doneAll("biscuit")), "2030-03-08")[0];
  assert.equal(between.levels[1].state, "upcoming");
  assert.equal(between.nodes.find((n) => n.clientId === "sample-moon-1").state, "available");

  // no steps is nothing to finish, however the dates stand
  const none = { startDate: "2030-01-01", endDate: "2030-01-31", nodeCount: 0, doneCount: 0 };
  assert.equal(levelState({ ...none, today: "2030-01-31" }), "current");
  assert.equal(levelState({ ...none, today: "2030-02-01" }), "over");
}

// a closed level's steps are locked, and say what they open with
{
  const step = (day, progress, id) => levelsOn(day, progress).nodes.find((n) => n.clientId === id);
  const moon = step("2030-03-11", {}, "sample-moon-1");
  assert.deepEqual([moon.state, moon.opensWith, moon.waitingOn], ["locked", "Level 2: Envelopes", []]);
  assert.equal(step("2030-03-11", doneAll("biscuit"), "sample-moon-1").state, "available");
  assert.equal(step("2030-03-10", doneAll("biscuit"), "sample-moon-1").state, "locked");
  assert.equal(step("2030-01-20", { "sample-moon-1": { done: at } }, "sample-moon-1").state, "done", "what is done stays done");
  // listed under gnomes in the third level too, but it is the first level's step
  assert.equal(step("2030-01-20", { "sample-biscuit-1": { done: at } }, "sample-biscuit-2").state, "available");
}

// a step without hours still counts, and is still missed
{
  const licence = (day, progress) => levelsOn(day, progress).categories.find((c) => c.clientId === "sample-licence");
  const read = { "sample-biscuit-theory": { done: at } };
  assert.equal(licence("2030-01-20", read).progress, 0.5);
  assert.equal(licence("2030-03-06", read).passed, true, "every hour done, and the exam not sat");
  assert.equal(licence("2030-03-06", doneAll("biscuit")).passed, false);
  assert.equal(progressOf([{ state: "done", youHours: 1 }, { state: "available", youHours: 3 }]), 0.25);
  assert.equal(progressOf([]), 0);
  const line = { categoryTitle: "A", nodeTitle: "B", normalHours: 0, youHours: 0 };
  assert.equal(doneLogLine({ ...line, realHours: 0 }), "✓ A → B");
  assert.equal(doneLogLine({ ...line, realHours: 1.5 }), "✓ A → B · 1h30");
}

// the nearest due date first, and none for what is done
assert.deepEqual(
  dueNext(fresh.nodes).map((n) => n.clientId),
  ["sample-biscuit-1", "sample-biscuit-exam", "sample-moon-1"],
);
{
  const doc = structuredClone(sample);
  doc.nodes.find((n) => n.id === "sample-icing").due = "2030-01-02";
  assert.deepEqual(
    dueNext(buildRoadmapViews(rowsOf([doc]), today)[0].nodes).map((n) => n.clientId),
    ["sample-biscuit-1", "sample-biscuit-exam", "sample-moon-1", "sample-icing"],
    "a bonus step never goes before one that has to be done",
  );
}
assert.equal(dueNext(viewOf({ "sample-biscuit-1": { done: at } }).nodes)[0].clientId, "sample-biscuit-exam");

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
  assert.ok(early.categories.slice(1, 5).every((c) => c.upcoming && c.behindHours === 0));
  const moon = levelsOn("2030-03-31").categories[1];
  assert.equal(moon.startDate, "2030-03-11");
  assert.ok(moon.closed, "crumbs is not finished, so this is not behind either");
  assert.ok(Math.abs(moon.expectedYouHours - 15 * (20 / 51)) < 1e-9, "20 of its 51 days, not 89 of 120");
  assert.equal(levelsOn("2030-03-11").categories[1].upcoming, false);
}

// which level the page opens on
{
  const on = (day, progress) => currentLevel(levelsOn(day, progress).levels)?.id;
  assert.equal(on("2029-06-01"), "crumbs");
  assert.equal(on("2030-03-10", doneAll("biscuit")), "crumbs");
  assert.equal(on("2030-03-11", doneAll("biscuit")), "envelopes");
  assert.equal(on("2030-06-01"), "crumbs", "still the one being walked");
  assert.equal(on("2035-01-01", doneAll("biscuit", "moon", "sock", "cloud", "gnome")), "horizon");
  assert.equal(currentLevel([]), null);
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
plainSample.categories.pop();
plainSample.nodes = plainSample.nodes.filter((n) => n.category !== "sample-licence");
const plainOf = (progress) => buildRoadmapViews(rowsOf([plainSample], progress), today)[0];
const NEAREST = ["sample-biscuit", "sample-moon", "sample-cloud"];
assert.deepEqual(firstOpenBranches(fresh), NEAREST, "the nearest deadline of each level");
assert.deepEqual(
  firstOpenBranches(levelsOn("2030-03-11", { ...doneAll("biscuit"), "sample-sock-1": { started: at } })),
  ["sample-sock", "sample-cloud"],
  "the one being worked in, and nothing in a finished level",
);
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

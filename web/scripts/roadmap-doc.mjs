// The shape of a file in content/roadmaps, shared by the seed that writes one
// to the database and the check that reads them all. The format is described in
// the README under Goals.
//
// Unknown keys are refused rather than ignored. A plan is written by hand, and
// "donewhen" for "doneWhen" would otherwise seed without a word and simply
// never appear on the page.

const ROADMAP_KEYS = [
  "id", "title", "note", "startDate", "weeklyHours", "speedFactor", "layout", "sample", "levels", "categories",
  "nodes",
];
const LEVEL_KEYS = ["id", "title", "theme", "direction", "startDate", "endDate", "weeklyHours"];
const CATEGORY_KEYS = ["id", "level", "title", "sourceUrl", "deadline", "position"];
const NODE_KEYS = [
  "id", "category", "alsoCategories", "title", "detail", "doneWhen", "sourceUrl", "videoCount", "baseHours",
  "hardship", "estimated", "prereqs", "position",
];

/** A real calendar day, not only something shaped like one. */
function isDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

const isText = (value) => typeof value === "string" && value.trim() !== "";

function checkKeys(where, object, known) {
  for (const key of Object.keys(object)) {
    if (!known.includes(key)) throw new Error(`${where}: unknown key "${key}"`);
  }
}

/** Text that may be left out, but not be empty or something else. */
function checkOptionalText(where, object, key) {
  if (object[key] != null && !isText(object[key])) throw new Error(`${where}: ${key} must be text, or left out`);
}

function checkLink(where, url) {
  if (url != null && !/^https?:\/\//.test(url)) throw new Error(`${where}: sourceUrl must start with http:// or https://`);
}

/** Levels follow one another; only the last may be left without an end. */
function checkLevels(doc) {
  const levels = new Map();
  if (doc.levels == null) return levels;
  if (!Array.isArray(doc.levels) || doc.levels.length === 0) throw new Error("roadmap: levels must be a list, or left out");
  let before = null;
  for (const l of doc.levels) {
    const where = `level ${l.id}`;
    checkKeys(where, l, LEVEL_KEYS);
    if (!isText(l.id) || !isText(l.title) || !isDate(l.startDate)) throw new Error(`${where}: id, title and startDate are required`);
    if (levels.has(l.id)) throw new Error(`${where}: duplicate id`);
    checkOptionalText(where, l, "theme");
    checkOptionalText(where, l, "direction");
    if (l.endDate != null && !isDate(l.endDate)) throw new Error(`${where}: endDate must be a date, or left out`);
    if (l.endDate != null && l.endDate < l.startDate) throw new Error(`${where}: ends before it starts`);
    if (l.endDate != null || l.weeklyHours != null) {
      if (!(l.weeklyHours > 0)) throw new Error(`${where}: weeklyHours must be positive`);
    }
    if (!before && l.startDate < doc.startDate) throw new Error(`${where}: starts before the roadmap does`);
    if (before && before.endDate == null) throw new Error(`level ${before.id}: only the last level may have no endDate`);
    if (before && l.startDate <= before.endDate) throw new Error(`${where}: starts before level ${before.id} is over`);
    levels.set(l.id, l);
    before = l;
  }
  return levels;
}

/** Throws on the first thing wrong with a roadmap file, naming where it is. */
export function checkRoadmapDoc(doc) {
  checkKeys("roadmap", doc, ROADMAP_KEYS);
  if (!isText(doc.id) || !isText(doc.title) || !isDate(doc.startDate)) {
    throw new Error("roadmap: id, title and startDate are required");
  }
  if (!(doc.weeklyHours > 0) || !(doc.speedFactor > 0)) throw new Error("roadmap: weeklyHours and speedFactor must be positive");
  if (doc.layout != null && doc.layout !== "list" && doc.layout !== "map") {
    throw new Error(`roadmap: layout must be "list" or "map", not ${JSON.stringify(doc.layout)}`);
  }
  checkOptionalText("roadmap", doc, "note");
  if (!Array.isArray(doc.categories) || !Array.isArray(doc.nodes)) throw new Error("roadmap: categories and nodes must be lists");

  const levels = checkLevels(doc);
  const categories = new Set();
  for (const c of doc.categories) {
    checkKeys(`category ${c.id}`, c, CATEGORY_KEYS);
    if (!isText(c.id) || !isText(c.title) || !isDate(c.deadline)) {
      throw new Error(`category ${c.id}: id, title and deadline are required`);
    }
    if (categories.has(c.id)) throw new Error(`category ${c.id}: duplicate id`);
    if (c.deadline <= doc.startDate) throw new Error(`category ${c.id}: the deadline must come after startDate`);
    if (!Number.isInteger(c.position)) throw new Error(`category ${c.id}: position must be a whole number`);
    if (c.level != null) {
      const level = levels.get(c.level);
      if (!level) throw new Error(`category ${c.id}: unknown level ${c.level}`);
      if (level.endDate == null) throw new Error(`category ${c.id}: level ${c.level} is a direction without an endDate, so it holds no steps`);
      if (c.deadline < level.startDate || c.deadline > level.endDate) {
        throw new Error(`category ${c.id}: the deadline falls outside level ${c.level}`);
      }
    }
    checkLink(`category ${c.id}`, c.sourceUrl);
    categories.add(c.id);
  }

  const nodes = new Map(doc.nodes.map((n) => [n.id, n]));
  if (nodes.size !== doc.nodes.length) throw new Error("nodes: duplicate id");
  for (const n of doc.nodes) {
    const where = `node ${n.id}`;
    checkKeys(where, n, NODE_KEYS);
    if (!isText(n.id)) throw new Error(`node "${n.title}": missing id`);
    if (!isText(n.title)) throw new Error(`${where}: missing title`);
    if (!categories.has(n.category)) throw new Error(`${where}: unknown category ${n.category}`);
    for (const c of n.alsoCategories ?? []) {
      if (!categories.has(c)) throw new Error(`${where}: unknown also-category ${c}`);
    }
    if (!(n.baseHours >= 0) || !(n.hardship > 0)) throw new Error(`${where}: bad hours or hardship`);
    if (!Number.isInteger(n.position)) throw new Error(`${where}: position must be a whole number`);
    checkOptionalText(where, n, "detail");
    checkOptionalText(where, n, "doneWhen");
    checkLink(where, n.sourceUrl);
    for (const p of n.prereqs ?? []) {
      if (!nodes.has(p)) throw new Error(`${where}: unknown prerequisite ${p}`);
    }
  }

  // A cycle would leave every step on it locked forever.
  const state = new Map();
  const visit = (id, path) => {
    if (state.get(id) === "done") return;
    if (state.get(id) === "open") throw new Error(`prerequisite cycle: ${[...path, id].join(" -> ")}`);
    state.set(id, "open");
    for (const p of nodes.get(id).prereqs ?? []) visit(p, [...path, id]);
    state.set(id, "done");
  };
  for (const id of nodes.keys()) visit(id, []);
}

/**
 * Throws when two files use the same id. Rows are keyed by account and id, not
 * by roadmap, so seeding the second file would take the step from the first.
 */
export function checkIdsAcross(docs) {
  for (const list of ["roadmap", "categories", "nodes"]) {
    const owner = new Map();
    for (const doc of docs) {
      for (const { id } of list === "roadmap" ? [doc] : doc[list]) {
        if (owner.has(id)) throw new Error(`${list}: ${id} is used by both ${owner.get(id)} and ${doc.title}`);
        owner.set(id, doc.title);
      }
    }
  }
}

/** What a step should take you, the same sum as lib/roadmap.ts. */
export function stepHours(doc, node) {
  return (node.baseHours * node.hardship) / doc.speedFactor;
}

/**
 * The hours a week the deadlines ask for if these categories are all worked
 * from the same start, side by side. A step two categories share is done once,
 * so it counts only where it belongs.
 */
export function weeklyLoad(doc, categories = doc.categories, startDate = doc.startDate) {
  return categories.reduce((sum, c) => {
    const hours = doc.nodes.filter((n) => n.category === c.id).reduce((s, n) => s + stepHours(doc, n), 0);
    const days = Math.max(1, (Date.parse(c.deadline) - Date.parse(startDate)) / 86_400_000);
    return sum + hours / (days / 7);
  }, 0);
}

/**
 * What is allowed but worth a second look, as sentences: deadlines that ask for
 * more hours than the week has (each level against its own), a level with no
 * steps yet, and a step that waits on a later level.
 */
export function planWarnings(doc) {
  const levels = doc.levels ?? [];
  const warnings = [];
  const weigh = (name, categories, startDate, weeklyHours) => {
    const load = weeklyLoad(doc, categories, startDate);
    if (load <= weeklyHours + 1e-9) return;
    warnings.push(
      `${name}the deadlines ask for ${load.toFixed(1)} h a week with every category worked side by side, and the plan has ${weeklyHours}.`,
    );
  };

  weigh("", doc.categories.filter((c) => c.level == null), doc.startDate, doc.weeklyHours);
  for (const level of levels.filter((l) => l.endDate != null)) {
    const own = doc.categories.filter((c) => c.level === level.id);
    weigh(`${level.title}: `, own, level.startDate, level.weeklyHours);
    if (!doc.nodes.some((n) => own.some((c) => c.id === n.category))) {
      warnings.push(`${level.title}: no steps yet, so it cannot be completed.`);
    }
  }

  const levelOf = new Map(doc.categories.map((c) => [c.id, levels.findIndex((l) => l.id === c.level)]));
  const nodes = new Map(doc.nodes.map((n) => [n.id, n]));
  for (const n of doc.nodes) {
    const own = levelOf.get(n.category);
    for (const p of n.prereqs ?? []) {
      if (own >= 0 && levelOf.get(nodes.get(p).category) > own) {
        warnings.push(`node ${n.id}: waits on ${p}, which is in a later level.`);
      }
    }
  }
  return warnings;
}

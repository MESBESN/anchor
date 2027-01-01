import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// The shape of a file in content/roadmaps, shared by the seed that writes one
// to the database and the check that reads them all. The format is described in
// the README under Goals.
//
// Unknown keys are refused rather than ignored. A plan is written by hand, and
// "donewhen" for "doneWhen" would otherwise seed without a word and simply
// never appear on the page.

const ROADMAP_KEYS = [
  "id", "title", "note", "startDate", "weeklyHours", "speedFactor", "layout", "sample", "levels", "categories",
  "nodes", "theme", "books", "videos",
];
const LEVEL_KEYS = [
  "id", "title", "theme", "motto", "mottoText", "direction", "startDate", "endDate", "weeklyHours",
];
const CATEGORY_KEYS = ["id", "level", "title", "sourceUrl", "deadline", "extraTime", "position"];
const NODE_KEYS = [
  "id", "category", "alsoCategories", "title", "detail", "doneWhen", "bonus", "due", "sourceUrl", "links", "videoCount",
  "baseHours", "hardship", "estimated", "prereqs", "position", "questions",
];
// A theme is a roadmap with a colour, a status, and the books and videos it
// is walked with. Each of those, and any step, may carry multiple-choice
// questions, which is the test that goes with it (the idea-test engine).
const THEME_KEYS = ["color", "status"];
const BOOK_KEYS = ["id", "title", "author", "url", "level", "step", "chapters", "questions"];
const CHAPTER_KEYS = ["id", "title", "week", "questions"];
const VIDEO_KEYS = ["id", "title", "url", "minutes", "week", "level", "step", "questions"];
const QUESTION_KEYS = ["id", "stem", "options", "answer", "why"];
export const THEME_STATUSES = ["active", "retired"];
/** At most this many themes are active at once; the rest wait or are retired. */
export const MAX_ACTIVE_THEMES = 3;

const ROADMAPS = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "content", "roadmaps");
/** Ignored by git: the repository is public, and a personal plan is not. */
const PRIVATE = join(ROADMAPS, "private");

/** Every roadmap file there is, the private ones too when there are any. */
export function roadmapFiles() {
  const jsonIn = (dir) => readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => join(dir, f));
  return [...jsonIn(ROADMAPS), ...(existsSync(PRIVATE) ? jsonIn(PRIVATE) : [])];
}

/**
 * Where a file named on the command line is: a path from where the command was
 * typed (npm runs it from web/ and keeps the place in INIT_CWD), or a name in
 * content/roadmaps or its private folder.
 */
export function findRoadmapFile(name) {
  const tried = isAbsolute(name)
    ? [name]
    : [resolve(process.env.INIT_CWD ?? process.cwd(), name), join(ROADMAPS, name), join(PRIVATE, name)];
  const found = tried.find((path) => existsSync(path));
  if (!found) throw new Error(`No roadmap file "${name}". Looked for:\n${tried.map((p) => `  ${p}`).join("\n")}`);
  return found;
}

export function readRoadmapFile(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`${path} could not be read as JSON: ${error.message}`);
  }
}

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

/** true or false, or left out. "yes" would otherwise count as true. */
function checkOptionalFlag(where, object, key) {
  if (object[key] != null && typeof object[key] !== "boolean") throw new Error(`${where}: ${key} must be true or false`);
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
    checkOptionalText(where, l, "motto");
    checkOptionalText(where, l, "mottoText");
    if (l.mottoText != null && l.motto == null) throw new Error(`${where}: mottoText needs a motto`);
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
  const categories = new Map();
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
    checkOptionalFlag(`category ${c.id}`, c, "extraTime");
    categories.set(c.id, c);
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
    if (n.links != null && !Array.isArray(n.links)) throw new Error(`${where}: links must be a list, or left out`);
    for (const link of n.links ?? []) {
      checkKeys(`${where}: link`, link, ["label", "url"]);
      if (!isText(link.label) || !isText(link.url)) throw new Error(`${where}: every link needs a label and a url`);
      checkLink(`${where}: link "${link.label}"`, link.url);
    }
    checkOptionalFlag(where, n, "bonus");
    if (n.due != null) {
      const home = categories.get(n.category);
      const from = levels.get(home.level)?.startDate ?? doc.startDate;
      if (!isDate(n.due)) throw new Error(`${where}: due must be a date, or left out`);
      if (n.due < from || n.due > home.deadline) {
        throw new Error(`${where}: due ${n.due} falls outside ${from} to ${home.deadline}, the time its category has`);
      }
    }
    for (const p of n.prereqs ?? []) {
      if (!nodes.has(p)) throw new Error(`${where}: unknown prerequisite ${p}`);
      if (!n.bonus && nodes.get(p).bonus) {
        throw new Error(`${where}: waits on ${p}, which is a bonus step, so it would not be optional`);
      }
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
  checkLevelOrder(doc, categories, nodes);
  for (const n of doc.nodes) checkQuestions(`node ${n.id}`, n.questions);
  checkTheme(doc, levels, nodes);
}

/** Multiple-choice questions: 2 to 6 options, the answer a letter. */
function checkQuestions(where, questions) {
  if (questions == null) return;
  if (!Array.isArray(questions) || questions.length === 0) throw new Error(`${where}: questions must be a list, or left out`);
  const seen = new Set();
  for (const q of questions) {
    const at = `${where}: question ${q?.id}`;
    checkKeys(at, q, QUESTION_KEYS);
    if (!isText(q.id) || !isText(q.stem)) throw new Error(`${at}: id and stem are required`);
    if (seen.has(q.id)) throw new Error(`${at}: duplicate id`);
    seen.add(q.id);
    if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 6 || !q.options.every(isText)) {
      throw new Error(`${at}: options must be 2 to 6 pieces of text`);
    }
    if (new Set(q.options.map((o) => o.trim())).size !== q.options.length) throw new Error(`${at}: two options are the same`);
    if (answerIndex(q) < 0) {
      throw new Error(`${at}: answer must be a letter from A to ${String.fromCharCode(64 + q.options.length)}`);
    }
    checkOptionalText(at, q, "why");
  }
}

/** The answer letter as a position in options, or -1. */
export function answerIndex(q) {
  if (typeof q.answer !== "string" || !/^[A-F]$/.test(q.answer)) return -1;
  const i = q.answer.charCodeAt(0) - 65;
  return i < q.options.length ? i : -1;
}

/** Weeks count from the roadmap's startDate: week 1 is its first seven days. */
function checkWeek(where, value, required) {
  if (value == null && !required) return;
  if (!Number.isInteger(value) || value < 1) throw new Error(`${where}: week must be a whole number from 1`);
}

function checkTheme(doc, levels, nodes) {
  if (doc.theme != null) {
    if (typeof doc.theme !== "object" || Array.isArray(doc.theme)) throw new Error("roadmap: theme must be an object");
    checkKeys("theme", doc.theme, THEME_KEYS);
    if (doc.theme.color != null && !/^#[0-9a-fA-F]{6}$/.test(doc.theme.color)) {
      throw new Error("theme: color must look like #4f7cac");
    }
    if (doc.theme.status != null && !THEME_STATUSES.includes(doc.theme.status)) {
      throw new Error(`theme: status must be "active" or "retired"`);
    }
  }
  if ((doc.books != null || doc.videos != null) && doc.theme == null) {
    throw new Error("roadmap: books and videos belong to a theme; add \"theme\": {}");
  }
  const belongs = (where, item) => {
    if (item.level != null && !levels.has(item.level)) throw new Error(`${where}: unknown level ${item.level}`);
    if (item.step != null && !nodes.has(item.step)) throw new Error(`${where}: unknown step ${item.step}`);
  };
  if (doc.books != null && !Array.isArray(doc.books)) throw new Error("roadmap: books must be a list, or left out");
  const ids = new Set();
  const own = (where, id) => {
    if (ids.has(id)) throw new Error(`${where}: duplicate id`);
    ids.add(id);
  };
  for (const b of doc.books ?? []) {
    const where = `book ${b.id}`;
    checkKeys(where, b, BOOK_KEYS);
    if (!isText(b.id) || !isText(b.title)) throw new Error(`${where}: id and title are required`);
    own(where, b.id);
    checkOptionalText(where, b, "author");
    checkLink(where, b.url);
    belongs(where, b);
    checkQuestions(where, b.questions);
    if (b.chapters != null && (!Array.isArray(b.chapters) || b.chapters.length === 0)) {
      throw new Error(`${where}: chapters must be a list, or left out`);
    }
    for (const c of b.chapters ?? []) {
      const at = `${where}: chapter ${c.id}`;
      checkKeys(at, c, CHAPTER_KEYS);
      if (!isText(c.id) || !isText(c.title)) throw new Error(`${at}: id and title are required`);
      own(at, c.id);
      checkWeek(at, c.week, false);
      checkQuestions(at, c.questions);
    }
  }
  if (doc.videos != null && !Array.isArray(doc.videos)) throw new Error("roadmap: videos must be a list, or left out");
  for (const v of doc.videos ?? []) {
    const where = `video ${v.id}`;
    checkKeys(where, v, VIDEO_KEYS);
    if (!isText(v.id) || !isText(v.title) || !isText(v.url)) throw new Error(`${where}: id, title and url are required`);
    own(where, v.id);
    if (!/^https?:\/\//.test(v.url)) throw new Error(`${where}: url must start with http:// or https://`);
    if (!(typeof v.minutes === "number" && v.minutes > 0)) throw new Error(`${where}: minutes must be positive`);
    checkWeek(where, v.week, true);
    belongs(where, v);
    checkQuestions(where, v.questions);
  }
}

/** Every question in a plan, with what it tests: a step, a book, a chapter or a video. */
export function planQuestions(doc) {
  const out = [];
  const add = (kind, id, qs) => (qs ?? []).forEach((q, i) => out.push({ kind, target: id, position: i, ...q }));
  for (const n of doc.nodes) add("step", n.id, n.questions);
  for (const b of doc.books ?? []) {
    add("book", b.id, b.questions);
    for (const c of b.chapters ?? []) add("chapter", c.id, c.questions);
  }
  for (const v of doc.videos ?? []) add("video", v.id, v.questions);
  return out;
}

/**
 * A level opens once the one before it is complete, so a step that waits on a
 * later level, directly or through others, could never be done, and neither
 * could its level.
 */
function checkLevelOrder(doc, categories, nodes) {
  const place = new Map((doc.levels ?? []).map((l, i) => [l.id, i]));
  const own = (n) => [n.category, ...(n.alsoCategories ?? [])].map((c) => place.get(categories.get(c).level) ?? -1);
  const opens = new Map();
  /** The level a step can first be done in, and the step that decides it. */
  const opensAt = (id) => {
    if (opens.has(id)) return opens.get(id);
    const n = nodes.get(id);
    let latest = { level: Math.min(...own(n)), id };
    for (const p of n.prereqs ?? []) if (opensAt(p).level > latest.level) latest = opensAt(p);
    opens.set(id, latest);
    return latest;
  };
  for (const n of doc.nodes) {
    const first = Math.min(...own(n).filter((l) => l >= 0));
    const at = opensAt(n.id);
    if (at.level > first) throw new Error(`node ${n.id}: waits on ${at.id}, which is in a later level`);
  }
}

/**
 * Throws when two files use the same id. Rows are keyed by account and id, not
 * by roadmap, so seeding the second file would take the step from the first.
 */
export function checkIdsAcross(docs) {
  const items = {
    roadmap: (doc) => [doc],
    categories: (doc) => doc.categories,
    nodes: (doc) => doc.nodes,
    "books and videos": (doc) => [
      ...(doc.books ?? []),
      ...(doc.books ?? []).flatMap((b) => b.chapters ?? []),
      ...(doc.videos ?? []),
    ],
    questions: (doc) => planQuestions(doc),
  };
  for (const list of Object.keys(items)) {
    const owner = new Map();
    for (const doc of docs) {
      for (const { id } of items[list](doc)) {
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
 * so it counts only where it belongs. Bonus steps and extra-time categories are
 * outside the week by definition.
 */
export function weeklyLoad(doc, categories = doc.categories, startDate = doc.startDate) {
  return categories.filter((c) => !c.extraTime).reduce((sum, c) => {
    const hours = doc.nodes.filter((n) => n.category === c.id && !n.bonus).reduce((s, n) => s + stepHours(doc, n), 0);
    const days = Math.max(1, (Date.parse(c.deadline) - Date.parse(startDate)) / 86_400_000);
    return sum + hours / (days / 7);
  }, 0);
}

/**
 * What is allowed but worth a second look, as sentences: deadlines that ask for
 * more hours than the week has (each level against its own), and a level with
 * no must step, which its last day alone would complete.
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
    const inLevel = (n) => own.some((c) => c.id === n.category || (n.alsoCategories ?? []).includes(c.id));
    if (!doc.nodes.some((n) => !n.bonus && inLevel(n))) {
      warnings.push(`${level.title}: no must steps, so only its last day ends it.`);
    }
  }
  return warnings;
}

const dayNumber = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
export const plusDays = (iso, days) => new Date((dayNumber(iso) + days) * 86_400_000).toISOString().slice(0, 10);

/**
 * The levels to write, given the ones already there. A plan can be seeded in
 * stages, a level at a time, while the ones before it are being walked:
 *
 *   A level with an end keeps the dates it has, so a shift stands.
 *   A direction was never dated, so it follows the file, which may have put a
 *   level in front of it since, or given it an end.
 *   A new level takes the file's dates.
 *
 * The last two are moved by the delay the plan has picked up by then, or they
 * would begin inside a level that was shifted. delays says how much that is for
 * each level, for the deadlines that come with it. Throws rather than write
 * two levels that overlap.
 */
export function placeLevels(fileLevels, keptLevels) {
  const kept = new Map((keptLevels ?? []).map((l) => [l.id, l]));
  const delays = new Map();
  const levels = [];
  let delay = 0;
  for (const level of fileLevels ?? []) {
    const before = levels.at(-1);
    const old = kept.get(level.id);
    const original = { originalStartDate: level.startDate, originalEndDate: level.endDate ?? null };
    let placed;
    if (old?.endDate) {
      delay = dayNumber(old.endDate) - dayNumber(old.originalEndDate ?? old.endDate);
      placed = {
        ...level,
        startDate: old.startDate,
        endDate: old.endDate,
        originalStartDate: old.originalStartDate ?? old.startDate,
        originalEndDate: old.originalEndDate ?? old.endDate,
      };
    } else {
      if (old) delay = dayNumber(old.startDate) - dayNumber(old.originalStartDate ?? old.startDate);
      // Never into the level before, whatever each of them was shifted by.
      const start = plusDays(level.startDate, delay);
      if (before && start <= before.endDate) delay += dayNumber(before.endDate) + 1 - dayNumber(start);
      placed = {
        ...level,
        ...original,
        startDate: plusDays(level.startDate, delay),
        endDate: level.endDate ? plusDays(level.endDate, delay) : null,
      };
    }
    if (before && placed.startDate <= before.endDate) {
      throw new Error(
        `level ${level.id}: it already runs from ${placed.startDate}, and level ${before.id} would only end on ` +
          `${before.endDate}. A level that is already there keeps its dates.`,
      );
    }
    delays.set(level.id, delay);
    levels.push(placed);
  }
  return { levels: levels.length > 0 ? levels : null, delays };
}

// Reads every bank in content/ideas and holds it to AUTHORING_SPEC.md.
//
// This exists because judgment does not scale to twelve hundred questions. A
// person can tell whether a question is worth asking; only a script can tell
// whether the answer is the longest option in all forty files. So everything
// here is a rule that has a right answer -- shape, length, the twenty-then-ten
// mix, the spread of answer letters -- and reading is spent on the rest.
//
// Run: npm run check-banks

import fs from "node:fs";
import path from "node:path";

const DIR = path.join(process.cwd(), "..", "content", "ideas");
const BANK = /^\d\d-.+\.md$/;

const PLAIN_COUNT = 20;
const TOTAL = 30;
const PLAIN_STEM_WORDS = 15;
const APPLIED_STEM_WORDS = 35;
const APPLIED_STEM_SENTENCES = 2;
const OPTION_WORDS = 8;
const WHY_WORDS = 25;
const LETTER_MIN = 5;
const LETTER_MAX = 10;
const RUN_MAX = 3;
/** Words the answer may stand above the longest distractor before it is a tell. */
const LENGTH_TELL = 3;

const words = (s) => s.trim().split(/\s+/).filter(Boolean).length;
// Abbreviations aside, a full stop that is followed by a space or ends the
// line is a sentence boundary. Good enough to catch a paragraph pretending to
// be a scenario, which is the only thing this is guarding against.
const sentences = (s) => s.split(/[.?!]+(?:\s|$)/).filter((p) => p.trim()).length;
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** One question, or null with a reason if the block is not shaped like one. */
function parseQuestion(block) {
  const number = Number(block.split("\n", 1)[0].trim());
  const stem = block.match(/\*\*Stem:\*\*\s*(.+)/)?.[1]?.trim() ?? null;
  const options = [...block.matchAll(/^- ([A-D])\)\s*(.+)$/gm)].map((m) => ({
    letter: m[1],
    text: m[2].trim(),
  }));
  const answer = block.match(/\*\*Answer:\*\*\s*([A-D])\b/)?.[1] ?? null;
  const why = block.match(/\*\*Why:\*\*\s*(.+)/)?.[1]?.trim() ?? null;
  return { number, stem, options, answer, why };
}

function checkBank(file, raw, seenAcrossFiles) {
  const problems = [];
  const fail = (m) => problems.push(m);

  const front = raw.match(/^---\n([\s\S]*?)\n---\n/);
  if (!front) fail("no front matter");
  const id = front?.[1].match(/^id:\s*(.+)$/m)?.[1]?.trim();
  if (id && id !== file.replace(/\.md$/, "")) fail(`id "${id}" does not match filename`);
  if (front && !/^playlist_url:\s*http/m.test(front[1])) fail("no playlist_url");

  const blocks = raw.split(/^## Q/m).slice(1);
  if (blocks.length !== TOTAL) fail(`${blocks.length} questions, expected ${TOTAL}`);

  const letters = [];
  const stems = new Map();

  blocks.forEach((block, index) => {
    const n = index + 1;
    const q = parseQuestion(block);
    const at = `Q${n}`;

    if (q.number !== n) return fail(`${at}: numbered ${q.number}, out of order`);
    if (!q.stem) return fail(`${at}: no stem`);
    if (q.options.length !== 4) return fail(`${at}: ${q.options.length} options`);
    if (q.options.map((o) => o.letter).join("") !== "ABCD") fail(`${at}: options not A-D in order`);
    if (!q.answer) return fail(`${at}: no answer`);
    if (!q.why) fail(`${at}: no why`);

    letters.push(q.answer);

    const applied = n > PLAIN_COUNT;
    if (applied) {
      if (words(q.stem) > APPLIED_STEM_WORDS) fail(`${at}: applied stem ${words(q.stem)} words`);
      if (sentences(q.stem) > APPLIED_STEM_SENTENCES)
        fail(`${at}: applied stem ${sentences(q.stem)} sentences`);
      // The scenario is meant to be the reader's own evening, not a case
      // study about a stranger. Second person is what makes it theirs.
      if (!/\b(you|your|you're|you've)\b/i.test(q.stem))
        fail(`${at}: applied stem is not in the second person`);
    } else {
      if (words(q.stem) > PLAIN_STEM_WORDS) fail(`${at}: plain stem ${words(q.stem)} words`);
      if (sentences(q.stem) > 1) fail(`${at}: plain stem carries a scenario`);
    }

    for (const option of q.options) {
      if (words(option.text) > OPTION_WORDS)
        fail(`${at}${option.letter}: option ${words(option.text)} words`);
    }

    // A correct answer conspicuously longer than every distractor can be
    // picked without knowing anything. Merely being the longest is not the
    // tell -- with four options of natural length that happens about a
    // quarter of the time by chance, and flagging it would be flagging
    // nothing. Standing a clear margin above the rest is the tell.
    const lengths = q.options.map((o) => words(o.text));
    const answerLength = lengths["ABCD".indexOf(q.answer)];
    const longestDistractor = Math.max(
      ...lengths.filter((_, i) => i !== "ABCD".indexOf(q.answer)),
    );
    if (answerLength - longestDistractor >= LENGTH_TELL)
      fail(`${at}: answer is ${answerLength - longestDistractor} words longer than any distractor`);

    if (q.why) {
      if (words(q.why) > WHY_WORDS) fail(`${at}: why ${words(q.why)} words`);
      if (sentences(q.why) > 1) fail(`${at}: why is ${sentences(q.why)} sentences`);
    }

    const key = norm(q.stem);
    if (stems.has(key)) fail(`${at}: repeats ${stems.get(key)}`);
    stems.set(key, at);
    const elsewhere = seenAcrossFiles.get(key);
    if (elsewhere) fail(`${at}: repeats ${elsewhere}`);
    else seenAcrossFiles.set(key, `${file} ${at}`);
  });

  const counts = { A: 0, B: 0, C: 0, D: 0 };
  for (const letter of letters) counts[letter] += 1;
  for (const [letter, count] of Object.entries(counts)) {
    if (count < LETTER_MIN || count > LETTER_MAX)
      fail(`answer ${letter} used ${count} times, wanted ${LETTER_MIN}-${LETTER_MAX}`);
  }
  for (let i = RUN_MAX; i < letters.length; i++) {
    const run = letters.slice(i - RUN_MAX, i + 1);
    if (run.every((l) => l === letters[i])) fail(`${RUN_MAX + 1} answers of ${letters[i]} in a row at Q${i + 1}`);
  }

  return problems;
}

const files = fs.readdirSync(DIR).filter((f) => BANK.test(f)).sort();
if (files.length === 0) {
  console.error(`no banks found in ${DIR}`);
  process.exit(1);
}

const seenAcrossFiles = new Map();
let failed = 0;
for (const file of files) {
  const problems = checkBank(file, fs.readFileSync(path.join(DIR, file), "utf8"), seenAcrossFiles);
  if (problems.length === 0) continue;
  failed += 1;
  console.error(`\n${file}`);
  for (const problem of problems) console.error(`  ${problem}`);
}

if (failed > 0) {
  console.error(`\n${failed} of ${files.length} banks need work`);
  process.exit(1);
}
console.log(`banks: ${files.length} files, ${files.length * TOTAL} questions, all checks passed`);

#!/usr/bin/env node
/**
 * Checks the question banks against the authoring spec.
 *
 * A bank is content, not code, and content does not fail loudly on its own --
 * a question with three options, or an answer letter pointing at nothing, will
 * sit in a file looking perfectly reasonable until it reaches a review and
 * cannot be graded. Twelve hundred questions is well past what a person can
 * hold in their head, so the mechanical rules are checked here and the reading
 * is saved for the things only a reader can judge.
 *
 * Usage: node scripts/validate-question-banks.mjs [dir]
 * Exits non-zero if any error is found. Warnings do not fail the run.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] ?? "content/ideas";
const QUESTIONS_PER_BANK = 30;
const OPTIONS_PER_QUESTION = 4;
const LETTERS = ["A", "B", "C", "D"];
/** Answers longer than this usually mean the question is too broad. */
const LONG_ANSWER_WORDS = 12;

const errors = [];
const warnings = [];
const err = (f, m) => errors.push(`${f}: ${m}`);
const warn = (f, m) => warnings.push(`${f}: ${m}`);

/** Strips emphasis and punctuation so wording can be compared. */
const normalise = (s) =>
  s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

function parseBank(file, text) {
  const fm = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!fm) {
    err(file, "no frontmatter block");
    return null;
  }
  const meta = Object.fromEntries(
    fm[1].split("\n").filter(Boolean).map((l) => {
      const i = l.indexOf(":");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    }),
  );

  const blocks = text.split(/^## Q/m).slice(1);
  const questions = blocks.map((block, i) => {
    const number = parseInt(block, 10);
    const stem = (block.match(/\*\*Stem:\*\*\s*(.+)/) ?? [])[1] ?? null;
    const options = [...block.matchAll(/^- ([A-D])\)\s*(.+)$/gm)].map((m) => ({
      letter: m[1],
      text: m[2].trim(),
    }));
    const answer = (block.match(/\*\*Answer:\*\*\s*([A-D])\b/) ?? [])[1] ?? null;
    const why = (block.match(/\*\*Why:\*\*\s*(.+)/) ?? [])[1] ?? null;
    return { index: i + 1, number, stem, options, answer, why };
  });

  return { meta, questions };
}

function checkBank(file, bank) {
  const { meta, questions } = bank;

  for (const key of ["id", "title", "playlist_url"]) {
    if (!meta[key]) err(file, `frontmatter missing "${key}"`);
  }
  if (
    meta.playlist_url &&
    !/^https:\/\/www\.youtube\.com\/playlist\?list=[\w-]+$/.test(meta.playlist_url)
  ) {
    err(file, `playlist_url is not a youtube playlist url: ${meta.playlist_url}`);
  }
  if (meta.id && meta.id !== file.replace(/\.md$/, "")) {
    err(file, `frontmatter id "${meta.id}" does not match the filename`);
  }

  if (questions.length !== QUESTIONS_PER_BANK) {
    err(file, `${questions.length} questions, expected ${QUESTIONS_PER_BANK}`);
  }

  const answerCounts = Object.fromEntries(LETTERS.map((l) => [l, 0]));
  const seenStems = new Map();
  const seenAnswers = new Map();

  for (const q of questions) {
    const at = `Q${q.number ?? q.index}`;

    if (q.number !== q.index) {
      err(file, `${at} is out of order -- expected Q${q.index}`);
    }
    if (!q.stem) {
      err(file, `${at} has no **Stem:**`);
      continue;
    }
    if (!q.why) warn(file, `${at} has no **Why:** line`);

    if (q.options.length !== OPTIONS_PER_QUESTION) {
      err(file, `${at} has ${q.options.length} options, expected ${OPTIONS_PER_QUESTION}`);
    }
    const letters = q.options.map((o) => o.letter).join("");
    if (q.options.length === OPTIONS_PER_QUESTION && letters !== "ABCD") {
      err(file, `${at} option letters are "${letters}", expected ABCD`);
    }
    if (!q.answer) {
      err(file, `${at} has no valid **Answer:** letter`);
      continue;
    }
    answerCounts[q.answer] += 1;

    const correct = q.options.find((o) => o.letter === q.answer);
    if (!correct) {
      err(file, `${at} answer is ${q.answer} but there is no option ${q.answer}`);
      continue;
    }

    // Rule 5: short answers. A long one usually means the question is too broad.
    const words = correct.text.split(/\s+/).length;
    if (words > LONG_ANSWER_WORDS) {
      warn(file, `${at} answer is ${words} words -- likely too broad`);
    }

    // Rule 4: the answer must not be sitting in the stem.
    const stemN = normalise(q.stem);
    const answerN = normalise(correct.text);
    if (answerN.length > 12 && stemN.includes(answerN)) {
      err(file, `${at} answer text appears in the stem`);
    }

    // Rule 7: no yes/no questions, no all/none of the above.
    if (q.options.every((o) => /^(yes|no)\b/i.test(o.text))) {
      err(file, `${at} is a yes/no question`);
    }
    if (q.options.some((o) => /^(all|none) of the above/i.test(o.text))) {
      err(file, `${at} uses "all/none of the above"`);
    }

    // Two options saying the same thing means one cannot be judged wrong.
    const optionSet = new Set(q.options.map((o) => normalise(o.text)));
    if (optionSet.size !== q.options.length) {
      err(file, `${at} has two options with the same text`);
    }

    // Length tell: the answer should not be conspicuously the longest.
    const lengths = q.options.map((o) => o.text.length);
    const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
    if (correct.text.length === Math.max(...lengths) && correct.text.length > 1.6 * mean) {
      warn(file, `${at} the correct option is much the longest -- a pattern tell`);
    }

    // Rule 9: no repeated stems, and dedupe by answer.
    const prevStem = seenStems.get(stemN);
    if (prevStem) err(file, `${at} repeats the stem of Q${prevStem}`);
    else seenStems.set(stemN, q.number);

    const prevAnswer = seenAnswers.get(answerN);
    if (prevAnswer) {
      warn(file, `${at} has the same answer as Q${prevAnswer} -- check they are not one question`);
    } else seenAnswers.set(answerN, q.number);
  }

  // A heavily skewed letter spread is guessable.
  const counts = LETTERS.map((l) => answerCounts[l]);
  if (Math.max(...counts) - Math.min(...counts) > 8) {
    warn(file, `answer spread is uneven: ${LETTERS.map((l) => `${l}=${answerCounts[l]}`).join(" ")}`);
  }

  return answerCounts;
}

const files = readdirSync(dir).filter((f) => /^\d\d-.*\.md$/.test(f)).sort();
if (files.length === 0) {
  console.error(`No bank files found in ${dir}`);
  process.exit(1);
}

const totals = Object.fromEntries(LETTERS.map((l) => [l, 0]));
const playlists = new Map();
let questionCount = 0;

for (const file of files) {
  const text = readFileSync(join(dir, file), "utf8");
  const bank = parseBank(file, text);
  if (!bank) continue;
  questionCount += bank.questions.length;

  const url = bank.meta.playlist_url;
  if (url) {
    if (playlists.has(url)) err(file, `shares its playlist_url with ${playlists.get(url)}`);
    else playlists.set(url, file);
  }

  const counts = checkBank(file, bank);
  if (counts) for (const l of LETTERS) totals[l] += counts[l];
}

console.log(`${files.length} banks, ${questionCount} questions`);
console.log(`answers: ${LETTERS.map((l) => `${l}=${totals[l]}`).join("  ")}`);
console.log("");

for (const w of warnings) console.log(`  warn   ${w}`);
for (const e of errors) console.log(`  ERROR  ${e}`);

console.log(`\n${errors.length} errors, ${warnings.length} warnings`);
process.exit(errors.length > 0 ? 1 : 0);

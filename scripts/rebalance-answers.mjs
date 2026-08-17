#!/usr/bin/env node
/**
 * Evens out which letter is correct, without touching a single word.
 *
 * Written banks drift toward B. Nobody decides this; it falls out of writing
 * the plausible-but-wrong option first and the real answer second, thirty
 * times in a row. Across the first thirty-two banks the answer was B in 317
 * questions and D in 167, which is a pattern a reader can learn instead of
 * the material -- exactly the failure the banks exist to prevent.
 *
 * The fix is a permutation, not a rewrite: the four options keep their text
 * and simply change places, so the correct one lands on a letter the bank is
 * short of. Wording, meaning and difficulty are untouched, which is why this
 * can run over content that has already been read and approved.
 *
 * Only tracked, unmodified files are touched -- a bank still being written
 * elsewhere must not be rewritten underneath its author.
 *
 * Usage: node scripts/rebalance-answers.mjs [dir] [--dry]
 */

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const args = process.argv.slice(2);
const dry = args.includes("--dry");
const dir = args.find((a) => !a.startsWith("--")) ?? "content/ideas";
const LETTERS = ["A", "B", "C", "D"];

/** Target counts for a 30-question bank: 8, 8, 7, 7 in some order. */
function targetCounts(n) {
  const base = Math.floor(n / 4);
  const extra = n % 4;
  return LETTERS.map((_, i) => base + (i < extra ? 1 : 0));
}

/** Files git knows about and that have no uncommitted changes. */
function safeFiles(dir, files) {
  let tracked = new Set();
  let dirty = new Set();
  try {
    tracked = new Set(
      execFileSync("git", ["ls-files", dir], { encoding: "utf8" })
        .split("\n").filter(Boolean).map((p) => p.split("/").pop()),
    );
    dirty = new Set(
      execFileSync("git", ["status", "--porcelain", dir], { encoding: "utf8" })
        .split("\n").filter(Boolean).map((l) => l.slice(3).trim().split("/").pop()),
    );
  } catch {
    console.error("not a git repository -- refusing to rewrite files");
    process.exit(1);
  }
  return files.filter((f) => tracked.has(f) && !dirty.has(f));
}

function rebalance(text) {
  const blocks = text.split(/^(?=## Q)/m);
  const head = blocks[0];
  const questions = blocks.slice(1);

  // Which letter each question currently answers to.
  const current = questions.map((b) => (b.match(/\*\*Answer:\*\*\s*([A-D])\b/) ?? [])[1]);
  const targets = targetCounts(questions.length);
  const remaining = Object.fromEntries(LETTERS.map((l, i) => [l, targets[i]]));

  // Keep a question where it is when that letter still has room. Doing this
  // first means the rewrite touches as few questions as it can.
  const assigned = new Array(questions.length).fill(null);
  current.forEach((letter, i) => {
    if (letter && remaining[letter] > 0) {
      assigned[i] = letter;
      remaining[letter] -= 1;
    }
  });
  // Everything left goes to whichever letter is still owed the most, walked in
  // a fixed order so the same input always produces the same output.
  const pool = [];
  for (const l of LETTERS) for (let i = 0; i < remaining[l]; i++) pool.push(l);
  let p = 0;
  assigned.forEach((a, i) => {
    if (a === null && current[i]) assigned[i] = pool[p++];
  });

  let moved = 0;
  const rewritten = questions.map((block, i) => {
    const from = current[i];
    const to = assigned[i];
    if (!from || !to || from === to) return block;

    const options = [...block.matchAll(/^- ([A-D])\)\s*(.+)$/gm)];
    if (options.length !== 4) return block;

    // Swap the correct option with whatever sits on the target letter.
    const texts = Object.fromEntries(options.map((m) => [m[1], m[2]]));
    [texts[from], texts[to]] = [texts[to], texts[from]];

    moved += 1;
    return block
      .replace(/^- ([A-D])\)\s*.+$/gm, (_, letter) => `- ${letter}) ${texts[letter]}`)
      .replace(/(\*\*Answer:\*\*\s*)[A-D]\b/, `$1${to}`);
  });

  const counts = Object.fromEntries(LETTERS.map((l) => [l, 0]));
  for (const a of assigned) if (a) counts[a] += 1;
  return { text: head + rewritten.join(""), moved, counts };
}

const all = readdirSync(dir).filter((f) => /^\d\d-.*\.md$/.test(f)).sort();
const files = safeFiles(dir, all);
const skipped = all.filter((f) => !files.includes(f));
if (skipped.length) console.log(`skipping (untracked or modified): ${skipped.join(", ")}\n`);

const totals = Object.fromEntries(LETTERS.map((l) => [l, 0]));
let totalMoved = 0;

for (const file of files) {
  const path = join(dir, file);
  const { text, moved, counts } = rebalance(readFileSync(path, "utf8"));
  for (const l of LETTERS) totals[l] += counts[l];
  totalMoved += moved;
  if (moved && !dry) writeFileSync(path, text);
  console.log(
    `${moved.toString().padStart(2)} moved  ${LETTERS.map((l) => `${l}=${counts[l]}`).join(" ")}  ${file}`,
  );
}

console.log(`\n${totalMoved} questions repositioned across ${files.length} banks`);
console.log(`answers now: ${LETTERS.map((l) => `${l}=${totals[l]}`).join("  ")}`);
if (dry) console.log("(dry run -- nothing written)");

// Loads the forty ideas from the files that hold them into the database.
//
// The content lives in the repo rather than behind an authoring screen: it is
// version-controlled, diffable, and reviewable in an editor, and building a
// CMS to type it in once would be the wrong shape of work. This is the step
// that carries it across.
//
// Seeding is idempotent. Ideas and videos are upserted, and questions are
// inserted only if their id is new -- a question is immutable once seeded,
// because idea_answers point at it and rewording one in place would leave the
// history describing a question that no longer exists. To fix a question,
// give it a new id and tombstone the old one.
//
// A rewrite of the questions is therefore a new revision rather than an edit:
// bump QUESTION_REVISION, and the seed inserts the new bank alongside the old
// one and tombstones everything that does not belong to the current revision.
// The answer history stays truthful -- it still describes the questions that
// were actually asked -- and simply stops being consulted, because the
// selection only ever looks at live rows.
//
// Usage: npm run seed-ideas [-- --dry]

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..");
const ideasDir = join(repoRoot, "content", "ideas");
const planFile = join(repoRoot, "20_IDEAS_CONTENT_PLAN.md");

const dry = process.argv.includes("--dry");

// Revision 1 was the first set of banks: long applied-reasoning questions that
// were sat six times and never once passed. Revision 2 asks for recall.
const QUESTION_REVISION = 2;

// ---- parsing -------------------------------------------------------------

const normaliseTitle = (s) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** The scope and practical outcome the plan gives each theme, as its notes. */
function readPlanNotes() {
  const text = readFileSync(planFile, "utf8");
  const notes = new Map();
  const sections = text.split(/^### /m).slice(1);
  for (const section of sections) {
    const title = (section.split("\n")[0] ?? "").replace(/^\d+\.\s*/, "").trim();
    if (!title) continue;
    const body = section.split("\n").slice(1).join("\n");
    const scope = (body.match(/^([^\n*#][^\n]*)$/m) ?? [])[1]?.trim() ?? "";
    const outcome = (body.match(/\*\*Practical outcome:\*\*\s*(.+)/) ?? [])[1]?.trim() ?? "";
    const parts = [scope, outcome && `**What it is for:** ${outcome}`].filter(Boolean);
    if (parts.length) notes.set(normaliseTitle(title), parts.join("\n\n"));
  }
  return notes;
}

/** Every playlist's videos, from the list read off YouTube. */
function readVideos() {
  const text = readFileSync(join(ideasDir, "VIDEOS.md"), "utf8");
  const byNumber = new Map();
  // Only the per-playlist sections; the problems write-up below them uses
  // tables and prose rather than "## NN Title — PLxxxx".
  const sections = text.split(/^## /m).slice(1);
  for (const section of sections) {
    const header = section.split("\n")[0];
    const match = header.match(/^(\d\d)\s+(.+?)\s+—\s+(\S+)\s*$/);
    if (!match) continue;
    const videos = [...section.matchAll(/^- `([\w-]+)` \| ([^|]+) \| (.+?)(?:\s+—\s+\*\*.*)?$/gm)].map(
      (m, i) => ({ videoId: m[1], channel: m[2].trim(), title: m[3].trim(), position: i }),
    );
    byNumber.set(Number(match[1]), { playlistId: match[3], videos });
  }
  return byNumber;
}

/** Revision 1 ids have no marker, so they stay `id#q1` for ever. */
const questionClientId = (ideaId, position) =>
  QUESTION_REVISION === 1 ? `${ideaId}#q${position}` : `${ideaId}#r${QUESTION_REVISION}q${position}`;

/** One bank file: frontmatter plus thirty questions. */
function readBank(file) {
  const text = readFileSync(join(ideasDir, file), "utf8");
  const fm = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!fm) throw new Error(`${file}: no frontmatter`);
  // A title containing a colon has to be quoted to stay valid YAML, so the
  // quotes are part of the file and not part of the name. Nine of the forty
  // are like that, and leaving them in put `"Amor Fati: Love Your Fate"` on
  // screen, quote marks and all.
  const unquote = (value) =>
    /^".*"$/.test(value) || /^'.*'$/.test(value) ? value.slice(1, -1) : value;

  const meta = Object.fromEntries(
    fm[1].split("\n").filter(Boolean).map((l) => {
      const i = l.indexOf(":");
      return [l.slice(0, i).trim(), unquote(l.slice(i + 1).trim())];
    }),
  );

  const questions = text.split(/^## Q/m).slice(1).map((block) => {
    const position = parseInt(block, 10);
    const stem = (block.match(/\*\*Stem:\*\*\s*(.+)/) ?? [])[1];
    const options = [...block.matchAll(/^- ([A-D])\)\s*(.+)$/gm)].map((m) => m[2].trim());
    const letter = (block.match(/\*\*Answer:\*\*\s*([A-D])\b/) ?? [])[1];
    const why = (block.match(/\*\*Why:\*\*\s*(.+)/) ?? [])[1] ?? "";
    if (!stem || options.length !== 4 || !letter) {
      throw new Error(`${file}: Q${position} is malformed`);
    }
    return {
      clientId: questionClientId(meta.id, position),
      position,
      stem,
      options,
      answerIndex: "ABCD".indexOf(letter),
      why,
    };
  });

  return { meta, questions, number: Number(file.slice(0, 2)) };
}

// ---- seeding -------------------------------------------------------------

const planNotes = readPlanNotes();
const videosByNumber = readVideos();
const files = readdirSync(ideasDir).filter((f) => /^\d\d-.*\.md$/.test(f)).sort();
const banks = files.map(readBank);

const missingVideos = banks.filter((b) => !videosByNumber.has(b.number)).map((b) => b.number);
const missingNotes = banks.filter((b) => !planNotes.has(normaliseTitle(b.meta.title)));

console.log(`${banks.length} banks, ${banks.reduce((n, b) => n + b.questions.length, 0)} questions`);
if (missingVideos.length) console.log(`  no video list for: ${missingVideos.join(", ")}`);
if (missingNotes.length) {
  console.log(`  no plan notes for: ${missingNotes.map((b) => b.meta.title).join("; ")}`);
}

if (dry) {
  for (const bank of banks) {
    const videos = videosByNumber.get(bank.number);
    console.log(
      `  ${bank.meta.id}  q=${bank.questions.length}  v=${videos?.videos.length ?? 0}  ` +
        `notes=${planNotes.has(normaliseTitle(bank.meta.title)) ? "yes" : "no"}`,
    );
  }
  console.log("\n(dry run — nothing written)");
  process.exit(0);
}

const sql = neon(process.env.DATABASE_URL, { fetchOptions: { cache: "no-store" } });

const email = process.env.SEED_EMAIL;
const users = email
  ? await sql`SELECT id, email FROM users WHERE email = ${email.trim().toLowerCase()}`
  : await sql`SELECT id, email FROM users ORDER BY id ASC LIMIT 2`;

if (users.length === 0) throw new Error("no user to seed for");
if (users.length > 1) {
  throw new Error(
    `more than one user — set SEED_EMAIL to choose (${users.map((u) => u.email).join(", ")})`,
  );
}
const userId = users[0].id;
console.log(`seeding for ${users[0].email}\n`);

let insertedQuestions = 0;
let insertedVideos = 0;

for (const bank of banks) {
  const clientId = bank.meta.id;
  const notes = planNotes.get(normaliseTitle(bank.meta.title)) ?? "";

  // The idea itself: safe to re-run, and notes you have edited in the app are
  // not clobbered by a reseed -- only an empty notes field is filled in.
  await sql`
    INSERT INTO ideas (user_id, client_id, title, position, playlist_url, notes)
    VALUES (${userId}, ${clientId}, ${bank.meta.title}, ${bank.number},
            ${bank.meta.playlist_url}, ${notes})
    ON CONFLICT (user_id, client_id) DO UPDATE SET
      title = EXCLUDED.title,
      position = EXCLUDED.position,
      playlist_url = EXCLUDED.playlist_url,
      notes = CASE WHEN ideas.notes = '' THEN EXCLUDED.notes ELSE ideas.notes END,
      updated_at = now()
  `;

  for (const video of videosByNumber.get(bank.number)?.videos ?? []) {
    const before = await sql`
      INSERT INTO idea_videos (user_id, idea_client_id, video_id, title, channel, position)
      VALUES (${userId}, ${clientId}, ${video.videoId}, ${video.title},
              ${video.channel}, ${video.position})
      ON CONFLICT (user_id, idea_client_id, video_id) DO UPDATE SET
        title = EXCLUDED.title, channel = EXCLUDED.channel, position = EXCLUDED.position
      RETURNING (xmax = 0) AS inserted
    `;
    if (before[0]?.inserted) insertedVideos += 1;
  }

  for (const question of bank.questions) {
    const rows = await sql`
      INSERT INTO idea_questions
        (user_id, idea_client_id, client_id, position, stem, options, answer_index, why)
      VALUES (${userId}, ${clientId}, ${question.clientId}, ${question.position},
              ${question.stem}, ${JSON.stringify(question.options)},
              ${question.answerIndex}, ${question.why})
      ON CONFLICT (user_id, client_id) DO NOTHING
      RETURNING id
    `;
    if (rows.length) insertedQuestions += 1;
  }
}

// Anything live that this revision did not just write belongs to an earlier
// one. Tombstoned rather than deleted, because idea_answers point at these
// rows and a deletion would leave the history describing questions that never
// existed.
let retired = 0;
for (const bank of banks) {
  const live = bank.questions.map((q) => q.clientId);
  const rows = await sql`
    UPDATE idea_questions SET deleted_at = now()
    WHERE user_id = ${userId} AND idea_client_id = ${bank.meta.id}
      AND deleted_at IS NULL AND client_id <> ALL(${live})
    RETURNING id
  `;
  retired += rows.length;
}

console.log(`${banks.length} ideas upserted`);
console.log(`${insertedVideos} videos added, ${insertedQuestions} questions added`);
console.log(`${retired} questions from earlier revisions retired`);

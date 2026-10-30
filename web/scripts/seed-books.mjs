// Loads the twenty-book curriculum from content/books into the database.
//
// Same reasoning as seed-ideas: the content lives in the repo rather than
// behind an authoring screen, because it is version-controlled, diffable, and
// reviewable in an editor. This is the step that carries it across.
//
// Seeding is idempotent, and the two halves are deliberately treated
// differently:
//
//   Books and sections are upserted. They are reference material -- a title, a
//   blurb, a page range -- and correcting a wrong chapter title should just fix
//   it. Reading state (status, dates, notes) is never touched by a re-seed.
//
//   Questions are inserted only if their client_id is new. A question is
//   immutable once seeded, because book_answers point at it and rewording one
//   in place would leave the record describing a question that no longer
//   exists. To fix one, give it a new id and tombstone the old.
//
// Questions are authored a book at a time rather than all at once: 236
// readable sections would be some seven hundred items, and distractors written
// before the book has been read are the transparent kind that measure nothing.
// A section with no questions yet still runs its workout and skips the check.
// Drop a file in content/books/questions/<slug>.json when a book is started.
//
// Usage: npm run seed-books [-- --dry] [-- --user <email>] [-- --force]

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";

import { BOOKS } from "../../content/books/catalog.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const questionsDir = join(here, "..", "..", "content", "books", "questions");
const examsDir = join(here, "..", "..", "content", "books", "exams");

const argv = process.argv.slice(2);
const dry = argv.includes("--dry");
const emailAt = argv.indexOf("--user");
const onlyEmail = emailAt >= 0 ? argv[emailAt + 1] : null;

const connectionString =
  process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? process.env.DATABASE_URL_UNPOOLED;
if (!connectionString) {
  console.error("DATABASE_URL (or POSTGRES_URL) is not set. Run `vercel env pull .env.local` first.");
  process.exit(1);
}
const sql = neon(connectionString);

// ---- questions -----------------------------------------------------------

/**
 * One file per book, keyed by section ordinal:
 *
 *   { "3": [ { "id": "chatter-3-a", "stem": "...", "options": ["...","...","..."],
 *              "answer": 0, "rationales": ["...","...","..."] } ] }
 *
 * Ids are stable and must never be reused for a different question.
 */
function readQuestions() {
  const bySlug = new Map();
  if (existsSync(questionsDir)) {
    for (const file of readdirSync(questionsDir)) {
      if (!file.endsWith(".json")) continue;
      const slug = file.replace(/\.json$/, "");
      const parsed = JSON.parse(readFileSync(join(questionsDir, file), "utf8"));
      bySlug.set(slug, parsed);
    }
  }
  // A book's exam bank joins its questions as section 0: the book as a whole.
  if (existsSync(examsDir)) {
    for (const file of readdirSync(examsDir)) {
      if (!file.endsWith(".md") || file === "AUTHORING_SPEC.md") continue;
      const { slug, questions } = readExamBank(file);
      bySlug.set(slug, { ...(bySlug.get(slug) ?? {}), 0: questions });
    }
  }
  return bySlug;
}

/** The exam needs this many to run once (lib/ideas.ts QUESTIONS_PER_TEST). */
const EXAM_SIZE = 10;

/**
 * content/books/exams/<slug>.md, in the Ideas bank format (see
 * content/books/exams/AUTHORING_SPEC.md). A question's id is the slug and its
 * number, so questions are immutable once seeded: a fix is a new number.
 */
function readExamBank(file) {
  const text = readFileSync(join(examsDir, file), "utf8");
  const fm = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!fm) throw new Error(`exams/${file}: no frontmatter`);
  const meta = Object.fromEntries(
    fm[1].split("\n").filter(Boolean).map((l) => {
      const i = l.indexOf(":");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
    }),
  );
  const slug = file.replace(/\.md$/, "");
  if (meta.id !== slug) throw new Error(`exams/${file}: id "${meta.id}" does not match the filename`);
  if (!BOOKS.some((b) => b.slug === slug)) throw new Error(`exams/${file}: no book "${slug}" in the catalog`);

  const questions = text.split(/^## Q/m).slice(1).map((block, i) => {
    const number = parseInt(block, 10);
    if (number !== i + 1) throw new Error(`exams/${file}: Q${number} out of order, expected Q${i + 1}`);
    const stem = (block.match(/\*\*Stem:\*\*\s*(.+)/) ?? [])[1];
    const options = [...block.matchAll(/^- ([A-D])\)\s*(.+)$/gm)].map((m) => m[2].trim());
    const letter = (block.match(/\*\*Answer:\*\*\s*([A-D])\b/) ?? [])[1];
    const why = (block.match(/\*\*Why:\*\*\s*(.+)/) ?? [])[1] ?? "";
    if (!stem || options.length !== 4 || !letter) throw new Error(`exams/${file}: Q${number} is malformed`);
    return { id: `${slug}#exam-q${number}`, stem, options, answer: "ABCD".indexOf(letter), rationales: why ? [why] : [] };
  });
  if (questions.length < EXAM_SIZE) {
    console.warn(`  ! exams/${file}: ${questions.length} questions, the exam needs ${EXAM_SIZE} before it opens`);
  }
  return { slug, questions };
}

function checkQuestion(slug, ordinal, q, index) {
  const where = `${slug} section ${ordinal} question ${index + 1}`;
  if (!q.id) throw new Error(`${where}: missing id`);
  if (!q.stem) throw new Error(`${where}: missing stem`);
  if (!Array.isArray(q.options) || q.options.length < 2) {
    throw new Error(`${where}: needs at least two options`);
  }
  if (typeof q.answer !== "number" || q.answer < 0 || q.answer >= q.options.length) {
    throw new Error(`${where}: answer ${q.answer} is not one of the options`);
  }
  const rationales = q.rationales ?? [];
  // An exam question carries one "why"; a chapter question one per option.
  if (ordinal !== 0 && rationales.length && rationales.length !== q.options.length) {
    throw new Error(`${where}: ${rationales.length} rationales for ${q.options.length} options`);
  }
  // Length is the giveaway an option list leaks first: if the key is much the
  // longest, it is answerable without the book. Warn rather than refuse --
  // sometimes the true answer really is the one that needs a clause.
  const lengths = q.options.map((o) => o.length);
  const longest = Math.max(...lengths);
  if (lengths[q.answer] === longest && longest > Math.min(...lengths) * 1.8) {
    console.warn(`  ! ${where}: the key is much the longest option`);
  }
}

// ---- writing -------------------------------------------------------------

async function seedForUser(userId, email, questionsBySlug) {
  let booksWritten = 0;
  let sectionsWritten = 0;
  let questionsWritten = 0;

  for (const book of BOOKS) {
    if (!dry) {
      await sql`
        INSERT INTO books (
          user_id, client_id, number, title, subtitle, author, translator, topic,
          level, mode, unit, pages, isbn, edition, note, pending_contents
        )
        VALUES (
          ${userId}, ${book.slug}, ${book.number}, ${book.title},
          ${book.subtitle ?? null}, ${book.author}, ${book.translator ?? null},
          ${book.topic}, ${book.level}, ${book.mode}, ${book.unit},
          ${book.pages ?? null}, ${book.isbn ?? null}, ${book.edition ?? null},
          ${book.note ?? null}, ${book.pendingContents ?? null}
        )
        ON CONFLICT (user_id, client_id) DO UPDATE SET
          number = EXCLUDED.number,
          title = EXCLUDED.title,
          subtitle = EXCLUDED.subtitle,
          author = EXCLUDED.author,
          translator = EXCLUDED.translator,
          topic = EXCLUDED.topic,
          level = EXCLUDED.level,
          mode = EXCLUDED.mode,
          unit = EXCLUDED.unit,
          pages = EXCLUDED.pages,
          isbn = EXCLUDED.isbn,
          edition = EXCLUDED.edition,
          note = EXCLUDED.note,
          pending_contents = EXCLUDED.pending_contents,
          updated_at = now()
      `;
    }
    booksWritten += 1;

    // Ordinal is the position in the catalog, group headings included, and
    // book_sessions point at these numbers -- so a section inserted or split
    // mid-book would move every later one under its saved work. The check
    // before any writing (workBesideOtherTitles) refuses a catalog that does.
    for (const [index, section] of book.sections.entries()) {
      const ordinal = index + 1;
      const [pageStart, pageEnd] = section.pages ?? [null, null];
      if (!dry) {
        await sql`
          INSERT INTO book_sections (
            user_id, book_client_id, ordinal, kind, label, title, blurb,
            page_start, page_end, mode
          )
          VALUES (
            ${userId}, ${book.slug}, ${ordinal}, ${section.kind ?? "section"},
            ${section.label ?? ""}, ${section.title}, ${section.blurb ?? ""},
            ${pageStart}, ${pageEnd}, ${section.mode ?? null}
          )
          ON CONFLICT (user_id, book_client_id, ordinal) DO UPDATE SET
            kind = EXCLUDED.kind,
            label = EXCLUDED.label,
            title = EXCLUDED.title,
            blurb = EXCLUDED.blurb,
            page_start = EXCLUDED.page_start,
            page_end = EXCLUDED.page_end,
            mode = EXCLUDED.mode,
            deleted_at = NULL
        `;
      }
      sectionsWritten += 1;
    }
    // Sections dropped off the end of a book are hidden, not left live.
    if (!dry) {
      await sql`
        UPDATE book_sections SET deleted_at = now()
        WHERE user_id = ${userId} AND book_client_id = ${book.slug}
          AND ordinal > ${book.sections.length} AND deleted_at IS NULL
      `;
    }

    const bank = questionsBySlug.get(book.slug);
    if (!bank) continue;
    for (const [ordinalKey, questions] of Object.entries(bank)) {
      const ordinal = Number(ordinalKey);
      questions.forEach((q, i) => checkQuestion(book.slug, ordinal, q, i));
      for (const [position, q] of questions.entries()) {
        if (!dry) {
          await sql`
            INSERT INTO book_questions (
              user_id, client_id, book_client_id, section_ordinal, position,
              stem, options, answer_index, rationales
            )
            VALUES (
              ${userId}, ${q.id}, ${book.slug}, ${ordinal}, ${position},
              ${q.stem}, ${q.options}, ${q.answer}, ${q.rationales ?? []}
            )
            ON CONFLICT (user_id, client_id) DO NOTHING
          `;
        }
        questionsWritten += 1;
      }
    }
  }

  console.log(
    `${dry ? "[dry] " : ""}${email}: ${booksWritten} books, ${sectionsWritten} sections, ` +
      `${questionsWritten} questions`,
  );
}

// ---- run -----------------------------------------------------------------

const questionsBySlug = readQuestions();

const readable = BOOKS.reduce(
  (n, b) => n + b.sections.filter((s) => (s.kind ?? "section") === "section").length,
  0,
);
console.log(`Catalog: ${BOOKS.length} books, ${readable} readable sections.`);
const withoutContents = BOOKS.filter((b) => b.pendingContents);
for (const b of withoutContents) {
  console.log(`  - ${b.title} ships without sections: contents not yet verified.`);
}

// A dry run checks the content and never opens a connection, so it stays
// useful on a machine with no database attached -- which is where a bad
// question file is most likely to be noticed.
if (dry) {
  for (const book of BOOKS) {
    const bank = questionsBySlug.get(book.slug);
    if (!bank) continue;
    for (const [ordinal, questions] of Object.entries(bank)) {
      questions.forEach((q, i) => checkQuestion(book.slug, Number(ordinal), q, i));
    }
  }
  const banked = [...questionsBySlug.keys()];
  console.log(
    banked.length
      ? `[dry] question banks present for: ${banked.join(", ")}`
      : "[dry] no question banks yet. Sections will run their workout and skip the check.",
  );
  process.exit(0);
}

const users = onlyEmail
  ? await sql`SELECT id, email FROM users WHERE email = ${onlyEmail.trim().toLowerCase()}`
  : await sql`SELECT id, email FROM users ORDER BY id ASC`;

if (users.length === 0) {
  console.error(onlyEmail ? `No user with email ${onlyEmail}.` : "No users yet.");
  process.exit(1);
}

/**
 * Saved work whose section the catalog would now put a different title on.
 * Sessions are keyed by ordinal, so writing such a catalog silently moves a
 * reader's notes, answers and commitment onto another chapter.
 */
async function workBesideOtherTitles(userIds) {
  const rows = await sql`
    SELECT s.user_id, s.book_client_id, s.section_ordinal, bs.title
    FROM book_sessions s
    JOIN book_sections bs
      ON bs.user_id = s.user_id AND bs.book_client_id = s.book_client_id AND bs.ordinal = s.section_ordinal
    WHERE s.user_id = ANY(${userIds})
  `;
  const bySlug = new Map(BOOKS.map((b) => [b.slug, b]));
  return rows.filter((r) => bySlug.get(r.book_client_id)?.sections[r.section_ordinal - 1]?.title !== r.title);
}

const moved = await workBesideOtherTitles(users.map((u) => u.id));
if (moved.length > 0 && !process.argv.includes("--force")) {
  console.error("Refusing to seed: these sections have saved work, and the catalog now puts a different title at their position.");
  for (const r of moved) {
    const now = BOOKS.find((b) => b.slug === r.book_client_id)?.sections[r.section_ordinal - 1]?.title ?? "(nothing)";
    console.error(`  ${r.book_client_id} #${r.section_ordinal}: was "${r.title}", catalog has "${now}"`);
  }
  console.error("Add new sections at the end of a book instead, or pass --force if the work should move.");
  process.exit(1);
}

for (const user of users) {
  await seedForUser(user.id, user.email, questionsBySlug);
}

# Book Exam Bank — Authoring Spec

A finished book gets an exam that comes back on a widening gap, the same way
an idea's test does: ten questions a sitting, eight right to pass, then 3, 5,
8, 12, 18, 27 and 41 days (41 forever). A book shows "Exam coming" until its
bank is written and seeded.

## Format

One file per book: `content/books/exams/<slug>.md`, where `<slug>` is the
book's slug in `content/books/catalog.mjs`.

```
---
id: chatter
title: Chatter
---

## Q1
**Stem:** <question text>
- A) <option>
- B) <option>
- C) <option>
- D) <option>
**Answer:** B
**Why:** <one sentence: why the answer is right. Shown after answering, never before.>
```

- `id` must equal the filename's slug.
- Numbering runs Q1, Q2, … contiguous, at least **Q1..Q10** (one sitting).
  Aim for **30**: three sittings before a question comes back, the same as an
  idea's bank.
- `id` + question number is the question's identity, and **questions are
  immutable once seeded.** A fix is a new question with a new number. Never
  renumber or reword a seeded question.

## What to ask

The same rules as `content/ideas/AUTHORING_SPEC.md`:

- **Recall over reasoning.** Ask what the book said, argued or showed, the
  things a reader who finished it should be able to produce. Not trivia
  (page numbers, names of minor characters), not opinion.
- **Cover the whole book**, roughly evenly across its chapters.
- **Four options, one right.** Wrong options are plausible to someone who
  skimmed. The key is not the longest option.
- **One sentence of why**, in plain words.

## Checking and seeding

```
cd web
npm run seed-books -- --dry   # parses every bank, warns under ten questions
npm run seed-books            # writes them (questions are insert-only)
```

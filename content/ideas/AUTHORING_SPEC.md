# Ideas Question Bank — Authoring Spec

Every question bank in `content/ideas/` obeys this. Agents writing banks must
follow it exactly; deviations are rework, not style.

## Format

One file per idea: `content/ideas/NN-slug.md`, NN from the recommended sequence
in `20_IDEAS_CONTENT_PLAN.md` (01 = Learning How to Learn ... 20 = Ethics).

```
---
id: 01-learning-how-to-learn
title: Learning How to Learn
playlist_url: TBD
---

## Q1
**Stem:** <question text>
- A) <option>
- B) <option>
- C) <option>
- D) <option>
**Answer:** B
**Why:** <one sentence, why the answer is right — used for review, not shown before answering>
```

Numbering runs Q1..Q30, contiguous. `id` + question number is the stable
question identity: **questions are immutable once seeded.** A fix is a new
question with a new number and the old one tombstoned. Never renumber.

## The rules (from Anchor's active-recall doctrine)

1. **One retrieval per question.** Exactly one thing the reader should produce
   from memory. If the answer is a list of four things, that is four questions.
2. **Stems stand alone.** The stem must be answerable cold, months later, with
   the options covered. Options are a grading affordance, not part of the
   question. This is what keeps the format swappable to free recall later.
   Test every stem by covering the options and asking whether it still has one
   right answer.
3. **Minimum context.** Enough to disambiguate, no more. Extra prose is a
   recognition crutch. "FSRS — default desired retention?" not a paragraph.
4. **Answer not contained in the stem.** No giveaways, no matching phrasing.
5. **Answers are short.** Noun phrase, number, or one clause. Reject anything
   over ~8 tokens — if it needs more, the question is too broad.
6. **Prefer why/when over what.** Definitions get recognized; mechanisms must
   be reconstructed. "Why does X cause Y?" beats "What is X?"
7. **No yes/no questions.** 50% guess rate, no retrieval.
8. **No "list all X"** questions. One question per item instead.
9. **Dedupe by answer.** Two questions with the same answer and overlapping
   cues are one question. Vary what is asked, not just how it is worded.
10. **No pronouns without a subject.** "What does it do?" is ambiguous in six
    months. Name the subject.

## Distractor rules

- All four options plausible to someone who half-knows the material. A distractor
  nobody would pick reduces the question to three options.
- Distractors are common misconceptions where possible — that is where the
  teaching value is.
- Uniform length and grammar. The longest, most-qualified option must not be
  the answer by pattern.
- No "all of the above" / "none of the above".
- Spread correct answers roughly evenly across A/B/C/D across the 30.

## Coverage

The 30 should span the idea's stated scope and practical outcome in
`20_IDEAS_CONTENT_PLAN.md`, weighted toward:

- Mechanisms and causal relationships (the bulk).
- Distinctions the idea exists to draw (e.g. self-compassion vs self-esteem,
  resilience vs toughness, what neuroplasticity does *not* mean).
- Common misconceptions the theme explicitly warns about.
- Practical application — what to actually do, and when.

Avoid: trivia (dates, names, study sample sizes) unless the fact carries real
weight; pop-science claims the theme description warns against; anything a
credible educator would dispute.

## Honesty

Where a subject contains genuine disagreement, write the question about the
disagreement, not about one side of it. Do not manufacture false precision.
If a popular claim is shaky (dopamine myths, simple forgetting-curve models),
the question should test knowing that it is shaky.

## The mix (overrides anything softer above)

A bank is **twenty plain recall questions, then ten applied ones**, in that
order — Q1..Q20 plain, Q21..Q30 applied. This is not a suggestion about
balance; it is the shape of the file, and the checker enforces it.

**Plain (Q1–Q20).** One sentence, no situation, aimed straight at a mechanism,
a distinction, a boundary, or a cause. "Why does spacing work?" — not a puzzle
to solve, a thing to remember. These are the bulk of the bank and they should
read plainly.

**Applied (Q21–Q30).** An ordinary moment from the reader's own life, then
what the idea says about it. Written in the second person: *you* missed the
fourth session, *you* are three hours into a feed. Not a named third party
with a case history, and not a study-design puzzle — a person recognises their
own Tuesday evening faster than they recognise Sarah's.

## Length

Checked mechanically. Over the limit is rework, not style.

| | limit |
|---|---|
| Plain stem | 15 words |
| Applied stem | 2 sentences, 35 words |
| Any option | 8 words |
| Why | 1 sentence, 25 words |

## Why this replaced the difficulty bar

An earlier version of this file asked for the opposite: scenario-first,
second-order, hard, at least two-thirds applied. The banks written to it were
sat six times and scored 5, 4, 4, 6, 4 and 2 out of ten against a pass mark
that was then nine. Nothing ever passed, so the review interval never widened
and the feature stalled at its first rung.

The failure was not difficulty. It was that a question requiring you to reason
your way to the answer is no longer testing whether you remember the idea —
and remembering is the entire purpose of the bank. Difficulty that displaces
retrieval is not rigour, it is a different exercise wearing its clothes.

So: ask for the idea. If someone who never watched the material can answer
from general reasoning the question is too easy, but if the person who *did*
watch it has to reason rather than recall, the question is wrong.

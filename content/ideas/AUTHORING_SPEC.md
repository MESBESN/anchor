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

## Difficulty bar (overrides anything softer above)

These questions are for someone who has watched the material and wants to know
whether they can **use** it. They are not a comprehension check.

**Target: hard, core, applied.** A question that a reasonably informed person
could answer without ever watching the videos has failed. So has a question
that only tests whether a definition was memorised.

Write for the moment of use, not the moment of reading:

- **Scenario-first.** Most questions should present a concrete, ordinary
  situation and ask what the idea implies about it. "You have just missed the
  fourth session in a row and feel like starting over on Monday — what does
  the research on habit formation say the actual cost of the missed sessions
  is?" beats "What is a habit loop?"
- **Test the discriminating judgment.** The valuable question is the one where
  two options both look like the idea, and only one actually is. Distractors
  should be the plausible-but-wrong application — what someone who half-learned
  the idea would do.
- **Test the boundary.** When does this idea *not* apply, or backfire? Where
  does the popular version of it get it wrong? That is where understanding
  lives.
- **Test the mechanism, not the label.** Not "what is this called" but "why
  does it work", "what breaks it", "what happens if you change this one thing".
- **Second-order over first-order.** Prefer questions whose answer requires
  combining two facts from the material over questions answerable from one.

Reject a question if:

- Someone who has never studied the subject could get it right by general
  reasoning or common sense.
- It asks only for a definition, a name, a date, or a term.
- The right answer is obvious because the distractors are weak.
- It tests recognition of vocabulary rather than the ability to act.

Roughly: aim for at least two-thirds of each bank to be applied or scenario
questions, with the remainder testing mechanism and boundary conditions. Purely
declarative questions should be rare and should carry real weight when used.

Keep stems short even when they carry a scenario — a scenario is two sentences,
not a paragraph. The stand-alone rule still holds.

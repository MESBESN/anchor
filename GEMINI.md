# Brief for Gemini — Rewrite Anchor's Ideas question banks

You are rewriting the multiple-choice question banks for a feature called
**Ideas** inside an app called Anchor. This document is the whole brief. Read
it fully before writing anything.

---

## 1. What Anchor's Ideas feature is

The owner of the app watches a small, deliberately curated YouTube playlist on
one subject — three videos per subject, forty subjects. After watching, he
takes a **10-question multiple-choice test**. The test comes back at widening
intervals (1, 3, 5, 7, 9 days and onward), and each return draws 10 questions
from a hidden bank of **30 questions per subject**, weighted toward the ones he
has previously answered wrong.

The purpose of the questions is **retrieval practice**. They exist to pull an
idea back out of memory so it settles, and to make him notice when it has not
settled. They are not an exam. Nobody is being graded, filtered, or ranked.

---

## 2. Why the existing banks are being thrown out

Forty banks of thirty questions already exist. They were written to a spec that
demanded "scenario-first", "second-order", "hard, core, applied", and at least
two-thirds applied questions. The result is a bank of long, dense reasoning
puzzles that drift away from the idea they are supposed to be reinforcing.

The evidence is in the app's database. Six tests have been completed. The
scores, out of ten:

> **5, 4, 4, 6, 4, 2**

The passing score is 8. Not one test has passed, and the most recent score was
the lowest. A test that is never passed teaches nothing and — because the
review schedule only widens on a pass — freezes the whole feature in place.

So the mix is being inverted, and the questions shortened.

Here is a real question from the current banks, and what it should have been.

**Before (rejected — long, academic, tests reasoning rather than memory):**

> **Stem:** A beginner cannot yet execute any of three problem types alone. Why is interleaving them premature?
> - A) Retrieval attempts will fail before the method is learned
> - B) Mixing types raises cognitive load beyond comfort
> - C) Beginners cannot tell the types apart by sight
> - D) Blocked practice encodes procedures more deeply

**After (accepted — direct, short, aims straight at the idea):**

> **Stem:** What must a learner already be able to do before interleaving helps?
> - A) Run each method on its own
> - B) Name the difference between the methods
> - C) Solve problems at speed
> - D) Recall the underlying theory

Same idea, half the words, and it asks for something retrievable rather than
something deducible.

---

## 3. The rules

### 3.1 The mix — this is the change that matters most

Every bank of 30 must be:

- **20 plain recall questions.** One sentence. No scenario. They ask directly
  for a mechanism, a distinction, a boundary, or a cause that the videos
  taught. This is the bulk of the bank and it should read plainly.
- **10 applied questions.** A short, ordinary life situation, then what the
  idea implies about it. Everyday life — missed workouts, a hard conversation,
  a night of doomscrolling, a setback at work. Not laboratory scenarios, not
  study-design puzzles, not "a researcher wants to test whether…".

Do not exceed 10 applied questions. Do not drop below 20 plain ones.

### 3.2 Length

- **Plain stem:** at most **15 words**. Aim for 10.
- **Applied stem:** at most **2 sentences**, at most **35 words** total.
- **Every option:** at most **8 words**. Aim for 4–6.
- **Why line:** one sentence, at most 25 words.

Length limits are checked mechanically. A file that breaks them is returned.

### 3.3 Question quality

1. **One retrieval per question.** Exactly one thing to produce from memory. If
   the answer is a list of four things, that is four questions.
2. **The stem stands alone.** Cover the four options; the stem must still have
   one right answer. Options are a grading affordance, not part of the question.
3. **The answer is not inside the stem.** No giveaway phrasing, no matching
   wording between stem and correct option.
4. **Answers are short.** A noun phrase, a number, or one clause.
5. **Prefer why/when over what.** "Why does spacing work?" beats "What is
   spacing?" Definitions get recognised; mechanisms must be reconstructed.
6. **No yes/no questions.** No "all of the above" or "none of the above".
7. **No "list all X" questions.** One question per item instead.
8. **Name the subject.** No bare pronouns — "What does it do?" is meaningless
   six months later.
9. **Deduplicate by answer.** Two questions with the same answer and
   overlapping cues are one question. Vary what is asked, not the wording.
10. **No trivia.** No dates, no researcher names, no study sample sizes, unless
    the fact itself carries real weight.

### 3.4 Distractors

- All four options must be plausible to someone who half-knows the material.
  An option nobody would ever pick turns a 4-option question into a 3-option one.
- Prefer distractors that are **common misconceptions** — that is where the
  teaching lives.
- Uniform length and grammar across the four. The longest, most-hedged option
  must not be the correct one by pattern.
- Spread the correct answers **roughly evenly across A, B, C and D** within
  each bank of 30 — between 5 and 10 of each letter. Never more than three of
  the same letter in a row.

### 3.5 Coverage and honesty

The 30 questions should span the subject's stated scope, weighted toward:

- Mechanisms and causes (the bulk).
- The distinctions the idea exists to draw — self-compassion vs self-esteem,
  resilience vs toughness, what neuroplasticity does *not* mean.
- The misconceptions the subject explicitly warns about.
- What to actually do, and when.

Where the field genuinely disagrees, write the question **about the
disagreement** rather than picking a side. Where a popular claim is shaky
(dopamine detoxes, the tidy exponential forgetting curve, "manifesting"), the
right question tests knowing that it is shaky. Do not manufacture false
precision.

---

## 4. The exact file format

One file per subject, at `content/ideas/NN-slug.md`. **The files already
exist** — keep each file's `id`, `title` and `playlist_url` front-matter
exactly as it is, and replace only the questions beneath it.

```
---
id: 01-learning-how-to-learn
title: Learning How to Learn
playlist_url: https://www.youtube.com/playlist?list=PLGed4xdc8oo4
---

## Q1
**Stem:** What must a learner already be able to do before interleaving helps?
- A) Run each method on its own
- B) Name the difference between the methods
- C) Solve problems at speed
- D) Recall the underlying theory
**Answer:** A
**Why:** Interleaving trains choosing among methods you can already execute, so there is nothing to choose between yet.

## Q2
...
```

Rules on the format itself:

- Questions run **Q1 to Q30**, contiguous, no gaps, no renumbering.
- Exactly four options, labelled `A)` `B)` `C)` `D)`, in that order.
- `**Answer:**` is a single letter.
- `**Why:**` is one sentence explaining why the answer is right. **The reader
  now sees this the moment they answer**, so write it as a teaching line, not
  as a note to the author.
- Markdown only, no HTML, no code fences inside the file.

---

## 5. What material the questions must come from

Two files in the same directory tell you exactly what was watched:

- **`content/ideas/VIDEOS.md`** — every playlist's three videos, with channel
  and title. This is the actual material. Questions must be answerable from it.
- **`content/ideas/PLAYLISTS.md`** — the playlist ids and video counts.
- **`20_IDEAS_CONTENT_PLAN.md`** (repository root) — each subject's stated
  scope and its intended "practical outcome". The 30 questions should serve
  that outcome.

Where a video's content is not recoverable from its title, write to the
mainstream, well-supported understanding of the subject rather than inventing
specifics you cannot check. Never attribute a claim to a specific video.

---

## 6. The forty subjects

`content/ideas/` holds 43 files. Numbers 01–40 are the live subjects; the
remaining three are extra and should be rewritten to the same standard.

01 Learning How to Learn · 02 Memory and the Forgetting Curve · 03 Attention,
Distraction, and Deep Work · 04 Habit Formation and Behavior Change ·
05 Motivation, Dopamine, and Reward · 06 Mindfulness and Metacognition ·
07 Emotional Regulation · 08 Self-Compassion Without Complacency ·
09 Resilience and Psychological Flexibility · 10 Cognitive Biases and Clear
Thinking · 11 Decision-Making Under Uncertainty · 12 Systems Thinking ·
13 Social Influence and Group Psychology · 14 Communication, Listening, and
Difficult Conversations · 15 Neuroplasticity · 16 Stoicism: Controlling What
You Can · 17 Existentialism · 18 Absurdism · 19 Meaning and Purpose ·
20 Ethics and the Good Life · 21 One Must Imagine Sisyphus Happy · 22 How to Be
Delusional · 23 The Power of Self-Belief · 24 Romanticize Your Life · 25 The
Art of Reinvention · 26 Main Character Energy · 27 Quiet Confidence ·
28 Discipline Is Self-Respect · 29 Solitude as a Superpower · 30 The Courage to
Be Disliked · 31 The Art of Detachment · 32 Stop Caring What Others Think ·
33 Act As If · 34 Becoming Your Future Self · 35 The Art of Doing Nothing ·
36 Memento Mori · 37 Amor Fati · 38 Lucky Girl Syndrome · 39 The Beauty of
Imperfection · 40 Life Is Short

Subjects 21–40 are aesthetic and motivational rather than scientific. Do not
inflate them into pseudo-science, and do not write them as slogans either. Ask
about the actual philosophical claim, its limits, and what distinguishes it
from the shallow version of itself.

---

## 7. How to work

1. Rewrite **one file at a time**, completely, all 30 questions.
2. Keep the front-matter untouched.
3. Before moving on, self-check the file against this list:
   - [ ] Exactly 30 questions, Q1–Q30, contiguous
   - [ ] Exactly 20 plain and 10 applied
   - [ ] Every plain stem ≤ 15 words
   - [ ] Every applied stem ≤ 2 sentences and ≤ 35 words
   - [ ] Every option ≤ 8 words
   - [ ] Four options each, A–D
   - [ ] Correct answers spread 5–10 per letter, never 4 of a letter in a row
   - [ ] No two questions sharing an answer and a cue
   - [ ] Every `Why` a single teaching sentence
4. A validator (`web/scripts/check-ideas.mjs`) runs over the finished files and
   will reject anything that breaks the mechanical rules. Rejections come back
   for a fix; they are rework, not feedback.

---

## 8. Two things you must not do

- **Do not renumber or reorder questions across files**, and do not change any
  file's `id`. Question identity is `id` + question number, and the app's
  answer history is keyed to it.
- **Do not touch anything outside `content/ideas/`.** No code, no schema, no
  scripts, no other markdown.

---

## 9. The single sentence to hold on to

If someone who has never watched the videos could answer it by general
reasoning, it is too easy — but if the person who *has* watched them has to
reason rather than remember, it is the wrong question entirely.

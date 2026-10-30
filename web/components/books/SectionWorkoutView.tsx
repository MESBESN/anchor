"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { SectionWorkout } from "@/lib/bookState";
import { currentStep, localDateOrToday, type SessionShape, type Step } from "@/lib/books";
import { Button } from "@/components/Button";
import { ArrowLeftIcon } from "@/components/icons";

/**
 * One section, one pass.
 *
 * The order is the design. Prime before reading, so the prior belief is
 * recorded before the book overwrites it; recall before the questions, because
 * once three options have been seen you can only find out whether you
 * recognise the answer, not whether you could produce it; and the commitment
 * last, because it is the only step that reaches past the page.
 */

type Draft = Record<string, string>;

const shapeOf = (w: SectionWorkout): SessionShape => ({
  expectation: w.session?.expectation ?? "",
  priorBelief: w.session?.priorBelief ?? "",
  readAt: w.session?.readAt ? new Date(w.session.readAt).getTime() : null,
  centralClaim: w.session?.centralClaim ?? "",
  ideaOne: w.session?.ideaOne ?? "",
  ideaTwo: w.session?.ideaTwo ?? "",
  ideaThree: w.session?.ideaThree ?? "",
  strongestPassage: w.session?.strongestPassage ?? "",
  disagreement: w.session?.disagreement ?? "",
  connection: w.session?.connection ?? "",
  practicalApplication: w.session?.practicalApplication ?? "",
  carriedQuestion: w.session?.carriedQuestion ?? "",
  entryClientId: w.session?.entryClientId ?? null,
  answeredCount: w.questions.filter((q) => q.answeredIndex !== null).length,
  questionCount: w.questions.length,
  hasCommit: w.commit !== null,
  completedAt: w.session?.completedAt ? new Date(w.session.completedAt).getTime() : null,
});

function Field({
  label,
  hint,
  value,
  onChange,
  rows = 3,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {hint && <span className="field-hint">{hint}</span>}
      <textarea
        className="book-input"
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

export function SectionWorkoutView({ initial }: { initial: SectionWorkout }) {
  const router = useRouter();
  const [workout, setWorkout] = useState(initial);
  const [draft, setDraft] = useState<Draft>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<Record<string, { correctIndex: number; rationales: string[] }>>({});

  const { book, section } = workout;
  const shape = shapeOf(workout);
  const step: Step = shape.completedAt ? "commit" : currentStep(shape);
  const base = `/api/books/${book.slug}/sections/${section.ordinal}`;

  const value = (key: keyof SessionShape & string) =>
    draft[key] ?? ((shape[key] as string) || "");
  const set = (key: string) => (v: string) => setDraft((d) => ({ ...d, [key]: v }));

  async function save(extra: Record<string, unknown> = {}) {
    setBusy(true);
    setError(null);
    const res = await fetch(`${base}/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ localDate: localDateOrToday(), ...draft, ...extra }),
    });
    setBusy(false);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setError(body?.error ?? "That did not save.");
      return false;
    }
    const body = await res.json();
    setWorkout(body.workout);
    setDraft({});
    return true;
  }

  async function answer(questionClientId: string, chosenIndex: number) {
    setBusy(true);
    setError(null);
    const res = await fetch(`${base}/answer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ questionClientId, chosenIndex }),
    });
    setBusy(false);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setError(body?.error ?? "That did not save.");
      return;
    }
    const body = await res.json();
    setRevealed((r) => ({
      ...r,
      [questionClientId]: { correctIndex: body.correctIndex, rationales: body.rationales ?? [] },
    }));
    setWorkout((w) => ({
      ...w,
      questions: w.questions.map((q) =>
        q.clientId === questionClientId
          ? { ...q, answeredIndex: chosenIndex, correctIndex: body.correctIndex, rationales: body.rationales }
          : q,
      ),
    }));
  }

  async function post(path: string, payload: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    const res = await fetch(`${base}/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      setBusy(false);
      const body = await res.json().catch(() => null);
      setError(body?.error ?? "That did not save.");
      return false;
    }
    // Held busy until the fresh workout is in, so the button that was just
    // pressed cannot be pressed again before the step has moved on.
    router.refresh();
    const fresh = await fetch(`${base}/session`, { method: "GET" });
    if (fresh.ok) setWorkout((await fresh.json()).workout);
    setBusy(false);
    return true;
  }

  const act = section.commitKind === "act";

  return (
    <div className="book-workout">
      <Link href={`/books/${book.slug}`} className="page-back">
        <ArrowLeftIcon />
        {book.title}
      </Link>

      <header className="book-workout-head">
        <p className="text-label">
          {section.label ? `${book.unit} ${section.label}` : book.unit}
          {section.pageStart !== null && ` · p.${section.pageStart}`}
          {section.pageEnd !== null && `–${section.pageEnd}`}
        </p>
        <h1 className="text-page-title">{section.title}</h1>
        <p className="text-description">{section.blurb}</p>
      </header>

      {error && <p className="field-error">{error}</p>}

      {/* 1. Before reading. Asked now because a prior belief recorded after
          the chapter has already been overwritten by it. */}
      {step === "prime" && (
        <section className="book-step">
          <h2 className="text-section-heading">Before you read</h2>
          <p className="text-description">
            Two questions, thirty seconds. The second one matters more than it looks: it is
            the only chance to catch what you thought before the book told you.
          </p>
          <Field
            label="What do I expect this to answer?"
            value={value("expectation")}
            onChange={set("expectation")}
          />
          <Field
            label="What do I already believe about the subject?"
            hint="Where do you currently do the opposite of what this book is likely to say?"
            value={value("priorBelief")}
            onChange={set("priorBelief")}
          />
          <Button variant="primary" onClick={() => save()} disabled={busy}>
            Save and start reading
          </Button>
        </section>
      )}

      {/* 2. Reading. Anchor does not hold the text. */}
      {step === "read" && (
        <section className="book-step">
          <h2 className="text-section-heading">Read it</h2>
          <p className="text-description">
            Close this when you are done. Everything after here is closed book, so do not
            come back with the pages open.
          </p>
          <div className="book-metrics">
            <label className="field">
              <span className="field-label">Pages read</span>
              <input
                className="book-number"
                type="number"
                min={0}
                value={draft.completedPages ?? ""}
                onChange={(e) => set("completedPages")(e.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Minutes</span>
              <input
                className="book-number"
                type="number"
                min={0}
                value={draft.readingMinutes ?? ""}
                onChange={(e) => set("readingMinutes")(e.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Difficulty 1–5</span>
              <input
                className="book-number"
                type="number"
                min={1}
                max={5}
                value={draft.difficulty ?? ""}
                onChange={(e) => set("difficulty")(e.target.value)}
              />
            </label>
          </div>
          <Button
            variant="primary"
            disabled={busy}
            onClick={() =>
              save({
                markRead: true,
                completedPages: draft.completedPages ? Number(draft.completedPages) : undefined,
                readingMinutes: draft.readingMinutes ? Number(draft.readingMinutes) : undefined,
                difficulty: draft.difficulty ? Number(draft.difficulty) : undefined,
              })
            }
          >
            I have read it
          </Button>
        </section>
      )}

      {/* 3. Recall, closed book and before the options exist. */}
      {step === "recall" && (
        <section className="book-step">
          <h2 className="text-section-heading">From memory</h2>
          <p className="text-description">
            Book closed. Only the first two are required — a section that gave you one real
            idea should not be held up while you invent two more.
          </p>
          <Field
            label="Central claim, in one sentence"
            value={value("centralClaim")}
            onChange={set("centralClaim")}
            rows={2}
          />
          <Field label="Important idea" value={value("ideaOne")} onChange={set("ideaOne")} rows={2} />
          <Field label="Another" value={value("ideaTwo")} onChange={set("ideaTwo")} rows={2} />
          <Field label="And another" value={value("ideaThree")} onChange={set("ideaThree")} rows={2} />
          <Field
            label="Strongest example or passage, in my own words"
            value={value("strongestPassage")}
            onChange={set("strongestPassage")}
          />
          <Field
            label="What I question or disagree with"
            hint="The field that keeps you from becoming a fan of every book you finish."
            value={value("disagreement")}
            onChange={set("disagreement")}
          />
          <Field
            label="Connection to another book or experience"
            value={value("connection")}
            onChange={set("connection")}
          />
          <Field
            label="One question to carry into the next section"
            value={value("carriedQuestion")}
            onChange={set("carriedQuestion")}
            rows={2}
          />
          <Button variant="primary" onClick={() => save()} disabled={busy}>
            Save
          </Button>
        </section>
      )}

      {/* 4. The check. Recognition, and only after recall. */}
      {step === "check" && (
        <section className="book-step">
          <h2 className="text-section-heading">Check</h2>
          <p className="text-description">
            Recorded, not graded. A miss here is the useful kind of information.
          </p>
          {workout.questions.map((q) => {
            const shown = revealed[q.clientId];
            const answered = q.answeredIndex !== null;
            return (
              <div key={q.clientId} className="book-question">
                <p className="idea-stem">{q.stem}</p>
                <ul className="idea-options">
                  {q.options.map((option, i) => {
                    const chosen = q.answeredIndex === i;
                    const isKey = (shown?.correctIndex ?? q.correctIndex) === i;
                    return (
                      <li key={i}>
                        <button
                          type="button"
                          className={[
                            "idea-option",
                            answered && isKey ? "book-option-key" : "",
                            chosen && !isKey ? "book-option-wrong" : "",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          disabled={answered || busy}
                          onClick={() => answer(q.clientId, i)}
                        >
                          {option}
                          {answered && (shown?.rationales ?? q.rationales)?.[i] && (
                            <span className="book-option-why">
                              {(shown?.rationales ?? q.rationales)![i]}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </section>
      )}

      {/* 5. The lesson becomes an entry: a candidate until it is committed. */}
      {step === "extract" && (
        <section className="book-step">
          <h2 className="text-section-heading">The lesson</h2>
          <p className="text-description">
            One lesson, and the quote that carries it. The quote is the cue you will be
            recalling the lesson from later, so pick the words that bring it back.
          </p>
          <Field label="The lesson" value={draft.lesson ?? ""} onChange={set("lesson")} />
          <Field label="The quote" value={draft.quote ?? ""} onChange={set("quote")} />
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => post("extract", { lesson: draft.lesson, quote: draft.quote })}
          >
            Save the lesson
          </Button>
        </section>
      )}

      {/* 6. The commitment. Its kind follows the section, not the reader. */}
      {step === "commit" && !workout.commit && (
        <section className="book-step">
          <h2 className="text-section-heading">{act ? "What you will do" : "What you will notice"}</h2>
          <p className="text-description">
            {act
              ? "When X happens, I do Y. Make the cue something that actually happens — a time, a place, the action just before — and make the action small enough to be embarrassing."
              : "When X happens, I see it as Y. This section changes what you notice rather than what you do, so give the reframe a trigger it can fire on."}
          </p>
          <Field
            label="When…"
            hint="Observable. Not a mood you might be in all day."
            value={draft.cue ?? ""}
            onChange={set("cue")}
            rows={2}
          />
          <Field
            label={act ? "…I do" : "…I see it as"}
            value={draft.response ?? ""}
            onChange={set("response")}
            rows={2}
          />
          <Field
            label="Riding on which existing habit?"
            hint="Optional. A new habit needs a slot, and slots are scarce."
            value={draft.anchor ?? ""}
            onChange={set("anchor")}
            rows={2}
          />
          <Field
            label="A time this nearly happened to you"
            hint="A read lesson has no episode behind it. This is what it uses instead — and it is what puts it into the review queue."
            value={draft.precedent ?? ""}
            onChange={set("precedent")}
          />
          <Button
            variant="primary"
            disabled={busy}
            onClick={() =>
              post("commit", {
                cue: draft.cue,
                response: draft.response,
                anchor: draft.anchor,
                precedent: draft.precedent,
              })
            }
          >
            Commit
          </Button>
        </section>
      )}

      {workout.commit && (
        <section className="book-step book-done">
          <h2 className="text-section-heading">Done</h2>
          <p className="book-commit-text">
            When {workout.commit.cue.replace(/^when\s+/i, "")},{" "}
            {workout.commit.kind === "act" ? "I " : "I see it as "}
            {workout.commit.response}
          </p>
          <p className="text-meta">
            It is a habit now, and the lesson has joined the review queue. It will circle
            close until a review says the situation came up and it met it.
          </p>
          {workout.nextOrdinal !== null ? (
            <Link
              href={`/books/${book.slug}/${workout.nextOrdinal}`}
              className="btn btn-primary btn-block"
            >
              Next {book.unit}
            </Link>
          ) : (
            <Link href={`/books/${book.slug}`} className="btn btn-primary btn-block">
              Back to the book
            </Link>
          )}
        </section>
      )}
    </div>
  );
}

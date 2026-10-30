"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { SectionWorkout } from "@/lib/bookState";
import { currentStep, localDateOrToday, STEPS } from "@/lib/books";
import { Button } from "@/components/Button";
import { useBanner } from "@/components/Banner";
import { ArrowLeftIcon } from "@/components/icons";

const STEP_LABEL = { read: "Read", lesson: "Lesson", done: "Done" } as const;

/**
 * One chapter: read it, write the lesson it left from memory, done. The
 * lesson goes into the review queue; turning it into a habit is an offer on
 * the done screen, not a step. Rules in lib/books.ts.
 */
export function SectionWorkoutView({ initial }: { initial: SectionWorkout }) {
  const router = useRouter();
  const say = useBanner();
  const [workout, setWorkout] = useState(initial);
  const [lesson, setLesson] = useState("");
  const [quote, setQuote] = useState("");
  const [cue, setCue] = useState("");
  const [response, setResponse] = useState("");
  const [habitOpen, setHabitOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { book, section } = workout;
  const base = `/api/books/${book.slug}/sections/${section.ordinal}`;
  const open = book.status === "reading";
  const step = currentStep({
    readAt: workout.session?.readAt ? Date.parse(workout.session.readAt) : null,
    entryClientId: workout.session?.entryClientId ?? null,
    hasCommit: workout.commit !== null,
    completedAt: workout.session?.completedAt ? Date.parse(workout.session.completedAt) : null,
  });
  const act = section.commitKind === "act";

  /** Sends one write, then reloads the chapter. Held busy throughout, so a press cannot land twice. */
  async function send(method: string, url: string, body: unknown, line: string): Promise<boolean> {
    setBusy(true);
    setError(null);
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) {
      setBusy(false);
      setError((await res.json().catch(() => null))?.error ?? "That did not save.");
      return false;
    }
    const fresh = await fetch(`${base}/session`, { cache: "no-store" });
    if (fresh.ok) setWorkout((await fresh.json()).workout);
    router.refresh();
    setBusy(false);
    say(line);
    return true;
  }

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
        <ol className="book-steps" aria-label="Progress">
          {STEPS.map((s, i) => (
            <li key={s} className={step === s ? "is-current" : i < STEPS.indexOf(step) ? "is-done" : undefined}>
              {STEP_LABEL[s]}
            </li>
          ))}
        </ol>
      </header>

      {error && <p className="field-error">{error}</p>}

      {!open && step !== "done" && (
        <section className="book-step">
          <p className="text-body">
            {book.status === "finished"
              ? "This book is finished."
              : "Only the book you are reading takes notes. Open this one to work on it."}
          </p>
          {book.status !== "finished" && (
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void send("PUT", `/api/books/${book.slug}/status`, { status: "reading" }, `Reading ${book.title}`)}
            >
              Read this book
            </Button>
          )}
        </section>
      )}

      {open && step === "read" && (
        <section className="book-step">
          <h2 className="text-section-heading">Read it</h2>
          <p className="text-meta">Anchor does not hold the text. Read the {book.unit} in your copy, then come back.</p>
          <Button
            variant="primary"
            block
            disabled={busy}
            onClick={() => void send("POST", `${base}/session`, { localDate: localDateOrToday(), markRead: true }, "Marked read")}
          >
            I have read it
          </Button>
        </section>
      )}

      {open && step === "lesson" && (
        <section className="book-step">
          <h2 className="text-section-heading">The lesson</h2>
          <p className="text-meta">
            From memory, book closed: the one thing this {book.unit} left you. It joins your review queue.
          </p>
          <label className="field">
            <span className="field-label">In one line</span>
            <textarea className="book-input" rows={2} value={lesson} onChange={(e) => setLesson(e.target.value)} autoFocus />
          </label>
          <label className="field">
            <span className="field-label">A quote, if a line landed</span>
            <textarea className="book-input" rows={2} value={quote} onChange={(e) => setQuote(e.target.value)} />
          </label>
          <Button
            variant="primary"
            block
            disabled={busy || !lesson.trim()}
            onClick={() => void send("POST", `${base}/extract`, { lesson, quote }, `${section.title} done`)}
          >
            Save the lesson
          </Button>
        </section>
      )}

      {step === "done" && (
        <section className="book-step book-done">
          <h2 className="text-section-heading">Done</h2>
          {workout.lesson && (
            <>
              <p className="book-commit-text">{workout.lesson.lesson}</p>
              {workout.lesson.quote && workout.lesson.quote !== workout.lesson.lesson && (
                <p className="text-meta">“{workout.lesson.quote}”</p>
              )}
            </>
          )}

          {workout.commit ? (
            <p className="text-body">
              Habit: When {workout.commit.cue.replace(/^when\s+/i, "")},{" "}
              {workout.commit.kind === "act" ? "I " : "I see it as "}
              {workout.commit.response}
            </p>
          ) : open && !habitOpen ? (
            <Button variant="secondary" onClick={() => setHabitOpen(true)}>
              Make it a habit
            </Button>
          ) : open ? (
            <div className="book-habit">
              <label className="field">
                <span className="field-label">When…</span>
                <input value={cue} onChange={(e) => setCue(e.target.value)} placeholder="I sit down to work" autoFocus />
              </label>
              <label className="field">
                <span className="field-label">{act ? "…I" : "…I see it as"}</span>
                <input
                  value={response}
                  onChange={(e) => setResponse(e.target.value)}
                  placeholder={act ? "write one line first" : "a chance, not a test"}
                />
              </label>
              <div className="book-finish-actions">
                <Button variant="ghost" onClick={() => setHabitOpen(false)}>
                  Not now
                </Button>
                <Button
                  variant="primary"
                  disabled={busy || !cue.trim() || !response.trim()}
                  onClick={() => void send("POST", `${base}/commit`, { cue, response }, "It's a habit now")}
                >
                  Make the habit
                </Button>
              </div>
            </div>
          ) : null}

          {workout.nextOrdinal !== null ? (
            <Link href={`/books/${book.slug}/${workout.nextOrdinal}`} className="btn btn-primary btn-block">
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

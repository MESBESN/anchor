"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/Button";
import type { IdeaSummary } from "@/lib/ideaState";

type Question = { clientId: string; stem: string; options: string[] };

type Result = {
  questionClientId: string;
  stem: string;
  options: string[];
  answerIndex: number;
  chosenIndex: number;
  correct: boolean;
  why: string;
};

type Verdict = { correct: boolean; answerIndex: number; why: string; chosenIndex: number };

/**
 * Ten questions, one at a time, each marked the moment it is answered.
 *
 * The verdict arrives immediately because that is where the teaching is: a
 * correction lands while you can still feel why you thought otherwise, and by
 * the end of a test that memory is gone. The old flow held all ten back and
 * showed a report card, which taught nothing and told you only that you had
 * failed again.
 *
 * The answer key is still not in the page. Each tap asks the server, which
 * marks that one answer and returns that one verdict, so nothing is knowable
 * before it has been committed to.
 *
 * Options are shuffled per sitting so a question met three times cannot be
 * answered from the shape of the list rather than from the material.
 */
export function IdeaTest<S = IdeaSummary>({
  clientId,
  base = `/api/ideas/${clientId}/test`,
  onDone,
  onCancel,
}: {
  clientId: string;
  /** Where the sitting lives. Book exams run on the same three calls under /api/books. */
  base?: string;
  onDone: (summary: S, now: number) => void;
  onCancel: () => void;
}) {
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [testIndex, setTestIndex] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<{
    score: number;
    passed: boolean;
    passScore: number;
    results: Result[];
    summary: S;
    now: number;
  } | null>(null);

  // One id per sitting. If the request is retried, the server sees the same
  // test rather than a second one, and a duplicate would move every later
  // due time.
  const reviewClientId = useMemo(
    () => `${clientId}#${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    [clientId],
  );

  useEffect(() => {
    let cancelled = false;
    fetch(base)
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error ?? "Could not start the test");
        return data;
      })
      .then((data) => {
        if (cancelled) return;
        setQuestions(data.questions);
        setTestIndex(data.testIndex);
      })
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [base]);

  // A stable shuffle per question for this sitting only.
  const order = useMemo(() => {
    if (!questions) return [];
    return questions.map((q) => q.options.map((_, i) => i).sort(() => Math.random() - 0.5));
  }, [questions]);

  async function answer(question: Question, chosenIndex: number) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`${base}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reviewClientId,
          questionClientId: question.clientId,
          chosenIndex,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not mark that answer");
      setVerdict(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not mark that answer");
    } finally {
      setBusy(false);
    }
  }

  async function next() {
    if (!questions) return;
    const done = answered + 1;
    setVerdict(null);
    setAnswered(done);
    if (done < questions.length) return;
    await finish();
  }

  async function finish() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reviewClientId, testIndex }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not save the test");
      setOutcome(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the test");
    } finally {
      setBusy(false);
    }
  }

  /** Leaving mid-test throws the answers away rather than banking them. */
  async function quit() {
    await fetch(
      `${base}/answer?reviewClientId=${encodeURIComponent(reviewClientId)}`,
      { method: "DELETE" },
    ).catch(() => {});
    onCancel();
  }

  if (error && !questions) {
    return (
      <div className="idea-detail">
        <p className="idea-error">{error}</p>
        <Button variant="secondary" onClick={onCancel}>
          Back
        </Button>
      </div>
    );
  }
  if (!questions) return <p className="idea-muted">Loading…</p>;

  if (outcome) {
    const wrong = outcome.results.filter((r) => !r.correct);
    return (
      <div className="idea-detail">
        <h1 className="idea-title">
          {outcome.score} of {outcome.results.length}
        </h1>
        <p className="idea-muted">
          {outcome.passed
            ? "That clears the bar — the gap widens."
            : `Below ${outcome.passScore}, so this one comes back on the same gap.`}
        </p>

        {wrong.length > 0 && (
          <section className="idea-section">
            <h2 className="idea-heading">What you missed</h2>
            {wrong.map((result) => (
              <div key={result.questionClientId} className="idea-result">
                <p className="idea-result-stem">{result.stem}</p>
                {result.chosenIndex >= 0 && (
                  <p className="idea-result-yours">You said: {result.options[result.chosenIndex]}</p>
                )}
                <p className="idea-result-right">{result.options[result.answerIndex]}</p>
                {result.why && <p className="idea-result-why">{result.why}</p>}
              </div>
            ))}
          </section>
        )}

        <Button onClick={() => onDone(outcome.summary, outcome.now)}>Done</Button>
      </div>
    );
  }

  const question = questions[answered];

  // The tenth verdict is dismissed before the marking comes back, so for that
  // moment there is no next question to draw.
  if (!question) {
    return (
      <div className="idea-detail">
        <p className="idea-muted">Marking…</p>
        {error && (
          <>
            <p className="idea-error">{error}</p>
            <Button variant="secondary" onClick={finish}>
              Try again
            </Button>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="idea-detail">
      <p className="idea-meta">
        Question {answered + 1} of {questions.length}
      </p>
      <p className="idea-stem">{question.stem}</p>
      <ul className="idea-options">
        {order[answered].map((optionIndex) => {
          // Once answered the whole list is frozen and marked, so the answer
          // is visible next to what you actually picked.
          const marked = verdict !== null;
          const isChosen = marked && optionIndex === verdict.chosenIndex;
          const isAnswer = marked && optionIndex === verdict.answerIndex;
          const state = isAnswer ? " is-right" : isChosen ? " is-wrong" : "";
          return (
            <li key={optionIndex}>
              <button
                type="button"
                className={`idea-option${state}`}
                disabled={busy || marked}
                onClick={() => answer(question, optionIndex)}
              >
                {question.options[optionIndex]}
              </button>
            </li>
          );
        })}
      </ul>

      {verdict && (
        <div className={`idea-verdict ${verdict.correct ? "is-right" : "is-wrong"}`}>
          <p className="idea-verdict-mark">{verdict.correct ? "Right" : "Wrong"}</p>
          {verdict.why && <p className="idea-verdict-why">{verdict.why}</p>}
          <Button onClick={next} disabled={busy}>
            {answered + 1 === questions.length ? "Finish" : "Next"}
          </Button>
        </div>
      )}

      {error && <p className="idea-error">{error}</p>}
      <button type="button" className="idea-quit" onClick={quit} disabled={busy}>
        Stop — an unfinished test is thrown away, not scored
      </button>
    </div>
  );
}

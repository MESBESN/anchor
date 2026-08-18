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

/**
 * Ten questions, one at a time, then what you got wrong and why.
 *
 * The answer key is not in the page while the test is running -- the server
 * sends the questions without it and grades the answers when they come back.
 * Options are shuffled per sitting so a question met three times cannot be
 * answered from the shape of the list rather than from the material.
 */
export function IdeaTest({
  clientId,
  onDone,
  onCancel,
}: {
  clientId: string;
  onDone: (idea: IdeaSummary, now: number) => void;
  onCancel: () => void;
}) {
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [testIndex, setTestIndex] = useState(0);
  const [at, setAt] = useState(0);
  const [chosen, setChosen] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [outcome, setOutcome] = useState<{
    score: number;
    passed: boolean;
    passScore: number;
    results: Result[];
    idea: IdeaSummary;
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
    fetch(`/api/ideas/${clientId}/test`)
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
  }, [clientId]);

  // A stable shuffle per question for this sitting only.
  const order = useMemo(() => {
    if (!questions) return [];
    return questions.map((q) =>
      q.options
        .map((_, i) => i)
        .sort(() => Math.random() - 0.5),
    );
  }, [questions]);

  async function submit(answers: number[]) {
    if (!questions) return;
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch(`/api/ideas/${clientId}/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reviewClientId,
          testIndex,
          answers: questions.map((q, i) => ({
            questionClientId: q.clientId,
            chosenIndex: answers[i],
          })),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not save the test");
      setOutcome(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the test");
    } finally {
      setSubmitting(false);
    }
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

        <Button onClick={() => onDone(outcome.idea, outcome.now)}>Done</Button>
      </div>
    );
  }

  const index = chosen.length;
  const question = questions[index];

  // The tenth answer is chosen before the marking comes back, so for that
  // moment there is no next question to draw. Without this the page reaches
  // past the end of the list and throws on the last click of every test.
  if (!question) {
    return (
      <div className="idea-detail">
        <p className="idea-muted">Marking…</p>
        {error && (
          <>
            <p className="idea-error">{error}</p>
            <Button variant="secondary" onClick={() => submit(chosen)}>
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
        Question {index + 1} of {questions.length}
      </p>
      <p className="idea-stem">{question.stem}</p>
      <ul className="idea-options">
        {order[index].map((optionIndex) => (
          <li key={optionIndex}>
            <button
              type="button"
              className="idea-option"
              disabled={submitting}
              onClick={() => {
                const next = [...chosen, optionIndex];
                setChosen(next);
                if (next.length === questions.length) submit(next);
              }}
            >
              {question.options[optionIndex]}
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="idea-error">{error}</p>}
      <button type="button" className="idea-quit" onClick={onCancel} disabled={submitting}>
        Stop — nothing is recorded until all ten are answered
      </button>
    </div>
  );
}

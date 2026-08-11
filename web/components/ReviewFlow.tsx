"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "./Button";
import { formatDate } from "./formatDate";

type Props = {
  entryClientId: string;
  writtenOn: string | null;
  createdAt: string;
  quote: string;
  author: string | null;
  lesson: string;
  happened: string | null;
  felt: string | null;
};

const RATINGS = [
  { value: 1, label: "It still hits hard" },
  { value: 2, label: "Settling" },
  { value: 3, label: "Part of me" },
];

/**
 * The same ritual as the phone, deliberately unshortened.
 *
 * The quote is the cue and the lesson is what you are retrieving. Hiding both
 * showed a date and asked you to remember something with nothing to remember
 * it from, which tests nothing at all. So the quote is shown — it is the
 * handle the lesson was filed under — and the lesson stays behind the reveal,
 * because paying the effort to recall it is the part that makes it stick.
 *
 * The notification still carries only the date. A quote sitting in a lock
 * screen would spend that effort before you ever opened the app.
 */
export function ReviewFlow(props: Props) {
  const [revealed, setRevealed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const router = useRouter();

  async function rate(rating: number) {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, entryClientId: props.entryClientId }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ?? "Couldn't record that rating.");
      }
      setDone(true);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't record that rating.");
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <div className="review-card">
        <p className="review-written">Rated.</p>
        <p className="text-description">
          Your phone will pick this up on its next sync and work out what comes next. Nothing
          new arrives for an hour.
        </p>
      </div>
    );
  }

  return (
    <div className="review-card">
      <p className="review-written">
        Written {props.writtenOn ?? formatDate(props.createdAt)}
      </p>

      <p className="entry-card-quote">&ldquo;{props.quote}&rdquo;</p>
      {props.author && <p className="entry-card-author">— {props.author}</p>}

      {!revealed ? (
        <>
          <p className="review-question">What was the lesson?</p>
          <p className="text-description review-prompt">
            Take a moment. Say it to yourself before you look.
          </p>
          <Button variant="primary" onClick={() => setRevealed(true)}>
            I&rsquo;m ready
          </Button>
        </>
      ) : (
        <>
          <div className="review-lesson">
            <div className="entry-card-disclosure-field-label">The lesson</div>
            <p className="text-body">{props.lesson}</p>
          </div>

          {(props.happened || props.felt) && (
            <div className="entry-card-disclosure-body">
              {props.happened && (
                <div>
                  <div className="entry-card-disclosure-field-label">What happened</div>
                  <p className="entry-card-disclosure-field-body">{props.happened}</p>
                </div>
              )}
              {props.felt && (
                <div>
                  <div className="entry-card-disclosure-field-label">What I felt</div>
                  <p className="entry-card-disclosure-field-body">{props.felt}</p>
                </div>
              )}
            </div>
          )}

          <div className="review-ratings">
            {RATINGS.map((rating) => (
              <button
                key={rating.value}
                type="button"
                className="review-rating"
                disabled={submitting}
                onClick={() => rate(rating.value)}
              >
                <span className="review-rating-number">{rating.value}</span>
                <span className="review-rating-label">{rating.label}</span>
              </button>
            ))}
          </div>

          {error && <p className="field-error">{error}</p>}
        </>
      )}
    </div>
  );
}

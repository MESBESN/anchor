"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "./Button";
import { formatDate } from "./formatDate";
import { Confetti } from "./money/JarSection";
import { MAX_APPEARANCES } from "@/lib/schedule";
import { PhotoQuote } from "./PhotoQuote";
import { PhotoAsk } from "./PhotoAsk";

type Props = {
  entryClientId: string;
  writtenOn: string | null;
  createdAt: string;
  quote: string;
  author: string | null;
  lesson: string;
  happened: string | null;
  felt: string | null;
  source: string;
  precedent: string | null;
  cue: string | null;
  response: string | null;
  /** Has this lesson ever reported firing? Only changes the wording. */
  everFired: boolean;
  /** The lesson's photo, if it has one. Without one, the review asks for it. */
  photoPath?: string | null;
  photoPalette?: string | null;
};

const RATINGS = [
  { value: 1, label: "It still hits hard" },
  { value: 2, label: "Settling" },
  { value: 3, label: "Part of me" },
];

/**
 * Three answers, not two, because "it never came up" is not a failure and
 * recording it as one would poison the only honest signal in the app. Only the
 * first is evidence; the other two are absence, and absence never releases the
 * hold on a borrowed lesson.
 */
const FIRED = [
  { value: true, label: "It came up, and I did it" },
  { value: false, label: "It came up, and I didn't" },
  { value: null, label: "It never came up" },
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
 *
 * A borrowed lesson gets one extra question. The 1/2/3 rating asks how
 * internalised something feels, and you can answer that warmly about a lesson
 * you have never once acted on — which is exactly the failure mode of learning
 * from other people's lives. Asking whether it actually fired is the half of
 * the question that cannot be answered by agreeing with yourself.
 */
export function ReviewFlow(props: Props) {
  const [revealed, setRevealed] = useState(false);
  const [fired, setFired] = useState<boolean | null | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [retiring, setRetiring] = useState(false);
  const router = useRouter();

  const borrowed = props.source !== "lived";
  const asksFired = borrowed && Boolean(props.cue);
  const answeredFired = !asksFired || fired !== undefined;

  async function rate(rating: number) {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating,
          entryClientId: props.entryClientId,
          fired: asksFired ? fired : null,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ?? "Couldn't record that rating.");
      }
      const body = await res.json().catch(() => null);
      if (body?.retiring) {
        setRetiring(true);
        return;
      }
      setDone(true);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't record that rating.");
    } finally {
      setSubmitting(false);
    }
  }

  if (retiring) {
    return (
      <Retirement
        {...props}
        onDone={() => {
          setRetiring(false);
          setDone(true);
          router.refresh();
        }}
      />
    );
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

      {props.photoPath ? (
        <PhotoQuote entry={{ photo_path: props.photoPath, photo_palette: props.photoPalette }}>
          <p className="entry-card-quote">&ldquo;{props.quote}&rdquo;</p>
          {props.author && <p className="entry-card-author">— {props.author}</p>}
        </PhotoQuote>
      ) : (
        <>
          <PhotoAsk clientId={props.entryClientId} />
          <p className="entry-card-quote">&ldquo;{props.quote}&rdquo;</p>
          {props.author && <p className="entry-card-author">— {props.author}</p>}
        </>
      )}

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

          {(props.happened || props.felt || props.precedent) && (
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
              {props.precedent && (
                <div>
                  <div className="entry-card-disclosure-field-label">When it nearly happened to me</div>
                  <p className="entry-card-disclosure-field-body">{props.precedent}</p>
                </div>
              )}
            </div>
          )}

          {asksFired && (
            <div className="review-fired">
              <p className="review-question">
                {props.cue}
                {props.response ? ` — ${props.response}` : ""}
              </p>
              <p className="text-description review-prompt">
                {props.everFired
                  ? "Since the last time you saw this, did it come up?"
                  : "This one is borrowed, so it stays close until it has fired once. Since last time, did it come up?"}
              </p>
              <div className="review-fired-options">
                {FIRED.map((option) => (
                  <button
                    key={String(option.value)}
                    type="button"
                    className={`review-fired-option${fired === option.value ? " is-selected" : ""}`}
                    aria-pressed={fired === option.value}
                    onClick={() => setFired(option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="review-ratings">
            {RATINGS.map((rating) => (
              <button
                key={rating.value}
                type="button"
                className="review-rating"
                disabled={submitting || !answeredFired}
                onClick={() => rate(rating.value)}
              >
                <span className="review-rating-number">{rating.value}</span>
                <span className="review-rating-label">{rating.label}</span>
              </button>
            ))}
          </div>

          {!answeredFired && (
            <p className="field-hint">Answer that first, then rate how settled it feels.</p>
          )}

          {error && <p className="field-error">{error}</p>}
        </>
      )}
    </div>
  );
}

/**
 * The closing ritual after a lesson's final appearance, as on the phone: the
 * badge springs in, its ring keeps breathing, paper falls once, and there is
 * room for one last word.
 */
function Retirement(props: Props & { onDone: () => void }) {
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function rest() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/reviews", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entryClientId: props.entryClientId, note }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ?? "Couldn't save that.");
      }
      props.onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save that.");
      setSaving(false);
    }
  }

  return (
    <div className="retire">
      <Confetti />
      <div className="retire-badge" aria-hidden="true">
        <span className="retire-ring" />
        <span className="retire-face">
          <svg width="38" height="38" viewBox="0 0 24 24" fill="currentColor">
            <path d="M10 2l1.8 5.2L17 9l-5.2 1.8L10 16l-1.8-5.2L3 9l5.2-1.8zM18 13l.9 2.1L21 16l-2.1.9L18 19l-.9-2.1L15 16l2.1-.9z" />
          </svg>
        </span>
      </div>
      <h2 className="retire-title">This one is part of you now</h2>
      <p className="text-description">
        You carried it {MAX_APPEARANCES} times, from {props.writtenOn ?? formatDate(props.createdAt)} to today.
      </p>

      <div className="review-card retire-card">
        <p className="entry-card-quote">&ldquo;{props.quote}&rdquo;</p>
        {props.author && <p className="entry-card-author">— {props.author}</p>}
        <p className="text-description">{props.lesson}</p>
      </div>

      <label className="retire-note">
        <span className="field-label">One last word</span>
        <span className="text-description">What did this one change in you?</span>
        <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>

      {error && <p className="field-error">{error}</p>}
      <Button variant="primary" block disabled={saving} onClick={rest}>
        Let it rest
      </Button>
    </div>
  );
}

"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/Button";
import { ArrowLeftIcon } from "@/components/icons";

type Source = "lived" | "witnessed" | "learned";

const SOURCES: { value: Source; label: string; hint: string }[] = [
  {
    value: "lived",
    label: "I lived it",
    hint: "You made the mistake. It goes straight into the queue — the consequence already did the work of making it stick.",
  },
  {
    value: "witnessed",
    label: "I watched it",
    hint: "It happened to someone else and you saw it. Borrowed, so it needs a precedent and an if-then before it joins the queue.",
  },
  {
    value: "learned",
    label: "I read or heard it",
    hint: "A book, a talk, a conversation. Borrowed, so it needs a precedent and an if-then before it joins the queue.",
  },
];

/**
 * Writing an entry and taking one on are two different acts, and this page is
 * where they separate.
 *
 * A lesson you lived arrives finished: the mistake is the episode, and there
 * is nothing left for you to supply. A lesson from someone else's life arrives
 * as a sentence you agree with, which is not the same thing at all — rehearse
 * it on a schedule and you get fluency, not change. So a borrowed lesson is
 * asked for the two things a lived one already has: a moment of your own it
 * attaches to, and an if-then that gives it something to fire on.
 *
 * You can still save without them. It just waits in the pile instead of
 * pretending to be a lesson you have taken on.
 */
export default function AddPage() {
  const router = useRouter();
  const [source, setSource] = useState<Source>("lived");
  const [lesson, setLesson] = useState("");
  const [quote, setQuote] = useState("");
  const [author, setAuthor] = useState("");
  const [sourceNote, setSourceNote] = useState("");
  const [happened, setHappened] = useState("");
  const [felt, setFelt] = useState("");
  const [precedent, setPrecedent] = useState("");
  const [cue, setCue] = useState("");
  const [response, setResponse] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const borrowed = source !== "lived";
  const canSave = Boolean(lesson.trim() && quote.trim());
  const willCommit =
    !borrowed || Boolean(precedent.trim() && cue.trim() && response.trim());

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await fetch("/api/entries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lesson,
        quote,
        author,
        happened,
        felt,
        source,
        sourceNote,
        precedent,
        cue,
        response,
      }),
    });
    setSaving(false);
    if (res.ok) {
      const body = await res.json().catch(() => null);
      router.push(body?.committed === false ? "/pile" : "/quotes");
      router.refresh();
    } else {
      setError("Couldn't save. Try again.");
    }
  }

  const active = SOURCES.find((s) => s.value === source)!;

  return (
    <>
      <Link href="/quotes" className="page-back">
        <ArrowLeftIcon size={14} />
        Back
      </Link>

      <PageHeader
        title="New entry"
        description="Write what you learned, and the quote that holds it. Entries can't be edited or deleted afterward, the same way the past can't."
      />

      <form onSubmit={submit} style={{ maxWidth: 520 }}>
        <div className="field">
          <label htmlFor="source">Where it came from</label>
          <div className="source-choice" role="group" id="source">
            {SOURCES.map((s) => (
              <button
                key={s.value}
                type="button"
                className={`source-option${source === s.value ? " is-selected" : ""}`}
                aria-pressed={source === s.value}
                onClick={() => setSource(s.value)}
              >
                {s.label}
              </button>
            ))}
          </div>
          <p className="field-hint">{active.hint}</p>
        </div>

        <div className="field">
          <label htmlFor="lesson">The lesson · required</label>
          <textarea
            id="lesson"
            rows={3}
            placeholder="What do you never want to forget?"
            value={lesson}
            onChange={(e) => setLesson(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="quote">The quote · required</label>
          <textarea
            id="quote"
            rows={3}
            style={{ fontFamily: "var(--font-serif)" }}
            placeholder="The words that capture it"
            value={quote}
            onChange={(e) => setQuote(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="author">Who said it</label>
          <input id="author" placeholder="Optional" value={author} onChange={(e) => setAuthor(e.target.value)} />
        </div>

        {borrowed && (
          <div className="field">
            <label htmlFor="sourceNote">Whose lesson it was</label>
            <input
              id="sourceNote"
              placeholder={source === "witnessed" ? "Who it happened to" : "The book, talk or person"}
              value={sourceNote}
              onChange={(e) => setSourceNote(e.target.value)}
            />
          </div>
        )}

        {!borrowed && (
          <>
            <div className="field">
              <label htmlFor="happened">What happened</label>
              <textarea
                id="happened"
                rows={2}
                placeholder="Optional"
                value={happened}
                onChange={(e) => setHappened(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="felt">What you felt</label>
              <textarea
                id="felt"
                rows={2}
                placeholder="Optional"
                value={felt}
                onChange={(e) => setFelt(e.target.value)}
              />
            </div>
          </>
        )}

        {borrowed && (
          <div className="commit-block">
            <p className="commit-block-title">To take it on</p>
            <p className="text-description">
              You didn&rsquo;t pay for this one, so it arrives without a memory attached. These three
              give it one. Leave them blank and it waits in the pile instead.
            </p>

            <div className="field">
              <label htmlFor="precedent">When it nearly happened to you</label>
              <textarea
                id="precedent"
                rows={2}
                placeholder="The closest you have come to this yourself"
                value={precedent}
                onChange={(e) => setPrecedent(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="cue">When &mdash; the situation that sets it off</label>
              <input
                id="cue"
                placeholder="When someone asks me to decide on the spot…"
                value={cue}
                onChange={(e) => setCue(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="response">Then &mdash; what you do</label>
              <input
                id="response"
                placeholder="…I say I&rsquo;ll answer tomorrow."
                value={response}
                onChange={(e) => setResponse(e.target.value)}
              />
            </div>
          </div>
        )}

        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}

        <div style={{ display: "flex", gap: "var(--space-3)", marginTop: "var(--space-2)" }}>
          <Button type="submit" variant="primary" disabled={!canSave || saving}>
            {saving ? "Keeping…" : willCommit ? "Keep this" : "Leave it in the pile"}
          </Button>
          <Link href="/quotes">
            <Button type="button" variant="ghost">
              Cancel
            </Button>
          </Link>
        </div>
        <p className="field-hint">
          {willCommit
            ? "Entries cannot be edited or deleted, the same way the past cannot."
            : "It will be saved, but stay out of the queue until you fill in all three."}
        </p>
      </form>
    </>
  );
}

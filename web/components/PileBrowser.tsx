"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { EntryRow } from "@/lib/db";
import { Button } from "./Button";
import { formatDate } from "./formatDate";

/**
 * The pile: quotes you have written down but not taken on.
 *
 * Nothing here is on a schedule and nothing here will ever notify you, which
 * is the whole reason it exists. Capturing is cheap and should stay cheap —
 * you should be able to keep everything that struck you while reading without
 * committing to live by any of it. Committing is the expensive act, and it is
 * expensive on purpose: three answers, none of which you can give about a
 * quote you only liked the sound of.
 */
export function PileBrowser({ entries }: { entries: EntryRow[] }) {
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <div className="pile-list">
      {entries.map((entry) => (
        <PileCard
          key={entry.client_id}
          entry={entry}
          open={openId === entry.client_id}
          onToggle={() => setOpenId(openId === entry.client_id ? null : entry.client_id)}
        />
      ))}
    </div>
  );
}

function PileCard({
  entry,
  open,
  onToggle,
}: {
  entry: EntryRow;
  open: boolean;
  onToggle: () => void;
}) {
  const router = useRouter();
  // Seeded from whatever was already filled in when the entry was captured.
  // Starting blank invited you to retype an answer you had already given, and
  // the version you retyped is the one that counts — so showing the stored
  // text is the difference between editing an answer and unknowingly replacing
  // one.
  const [precedent, setPrecedent] = useState(entry.precedent ?? "");
  const [cue, setCue] = useState(entry.cue ?? "");
  const [response, setResponse] = useState(entry.response ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = Boolean(precedent.trim() && cue.trim() && response.trim());

  async function commit() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/entries/${entry.client_id}/commit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ precedent, cue, response }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ?? "Couldn't take it on.");
      }
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't take it on.");
    } finally {
      // Cleared either way. On success the card is about to disappear from the
      // list anyway, but only once the refresh lands — and a refresh that is
      // slow, or that fails, would otherwise leave the button saying "Taking
      // it on…" forever with no way to retry.
      setSaving(false);
    }
  }

  return (
    <article className="pile-card">
      <p className="entry-card-quote">&ldquo;{entry.quote}&rdquo;</p>
      {entry.author && <p className="entry-card-author">— {entry.author}</p>}

      <p className="text-body pile-card-lesson">{entry.lesson}</p>

      <p className="pile-card-meta">
        {entry.source === "witnessed" ? "Watched it happen" : "Read or heard"}
        {entry.source_note ? ` · ${entry.source_note}` : ""} · captured{" "}
        {formatDate(entry.created_at)}
      </p>

      {!open ? (
        <Button variant="ghost" onClick={onToggle}>
          Take it on
        </Button>
      ) : (
        <div className="commit-block">
          <p className="text-description">
            You didn&rsquo;t pay for this one, so it has no memory of yours attached. These three
            give it one, and it joins the queue at the back — from today, not from the day you
            wrote it down.
          </p>

          <div className="field">
            <label htmlFor={`precedent-${entry.client_id}`}>When it nearly happened to you</label>
            <textarea
              id={`precedent-${entry.client_id}`}
              rows={2}
              placeholder="The closest you have come to this yourself"
              value={precedent}
              onChange={(e) => setPrecedent(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor={`cue-${entry.client_id}`}>When &mdash; the situation that sets it off</label>
            <input
              id={`cue-${entry.client_id}`}
              placeholder="When someone asks me to decide on the spot…"
              value={cue}
              onChange={(e) => setCue(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor={`response-${entry.client_id}`}>Then &mdash; what you do</label>
            <input
              id={`response-${entry.client_id}`}
              placeholder="…I say I&rsquo;ll answer tomorrow."
              value={response}
              onChange={(e) => setResponse(e.target.value)}
            />
          </div>

          {error && <p className="field-error">{error}</p>}

          <div style={{ display: "flex", gap: "var(--space-3)" }}>
            <Button variant="primary" disabled={!ready || saving} onClick={commit}>
              {saving ? "Taking it on…" : "Take it on"}
            </Button>
            <Button variant="ghost" onClick={onToggle}>
              Not yet
            </Button>
          </div>
        </div>
      )}
    </article>
  );
}

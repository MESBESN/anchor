"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { BookDetail } from "@/lib/bookState";
import { Button } from "@/components/Button";
import { ArrowLeftIcon } from "@/components/icons";

const percent = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);

const STEP_LABEL: Record<string, string> = {
  prime: "before reading",
  read: "reading",
  recall: "recall",
  check: "questions",
  extract: "the lesson",
  commit: "the commitment",
};

export function BookDetailView({ detail }: { detail: BookDetail }) {
  const router = useRouter();
  const { book, sections, harvest, commits } = detail;
  const [closing, setClosing] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const readable = sections.filter((s) => s.kind === "section");
  const done = readable.filter((s) => s.complete).length;
  const allDone = readable.length > 0 && done === readable.length;

  async function finish() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/books/${book.slug}/finish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ closingNote: note }),
    });
    setBusy(false);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setError(body?.error ?? "That did not save.");
      return;
    }
    router.push("/books");
    router.refresh();
  }

  return (
    <div className="book-detail">
      <Link href="/books" className="page-back">
        <ArrowLeftIcon />
        Books
      </Link>

      <header className="book-detail-head">
        <p className="text-label">
          {book.topic} · {book.level}
        </p>
        <h1 className="text-page-title">{book.title}</h1>
        {book.subtitle && <p className="text-description">{book.subtitle}</p>}
        <p className="book-detail-author">
          {book.author}
          {book.translator ? `, translated by ${book.translator}` : ""}
        </p>
        {book.note && <p className="book-detail-note">{book.note}</p>}
      </header>

      {book.pendingContents ? (
        <section className="book-pending">
          <h2 className="text-section-heading">Contents not verified yet</h2>
          <p className="text-body">{book.pendingContents}</p>
          <p className="text-meta">
            The rest of the shelf works. This one waits rather than showing chapter titles
            that may not match the copy in your hands.
          </p>
        </section>
      ) : (
        <>
          <section className="book-stats">
            <div className="stat-tile">
              <span className="stat-value">
                {done}/{readable.length}
              </span>
              <span className="stat-label">{book.unit}s done</span>
            </div>
            <div className="stat-tile">
              <span className="stat-value">{harvest.length}</span>
              <span className="stat-label">lessons</span>
            </div>
            <div className="stat-tile">
              <span className="stat-value">{percent(detail.accuracy)}</span>
              <span className="stat-label">
                {detail.answeredTotal === 0 ? "no questions yet" : "answers right"}
              </span>
            </div>
            <div className="stat-tile">
              <span className="stat-value">{detail.firedCount}</span>
              <span className="stat-label">have fired</span>
            </div>
          </section>

          {detail.nextOrdinal !== null && book.status === "reading" && (
            <Link
              href={`/books/${book.slug}/${detail.nextOrdinal}`}
              className="btn btn-primary btn-block"
            >
              Continue
            </Link>
          )}

          <section className="book-sections">
            <h2 className="text-section-heading">Contents</h2>
            <ol className="book-section-list">
              {sections.map((s) =>
                s.kind === "group" ? (
                  <li key={s.ordinal} className="book-section-group">
                    <span className="book-section-group-label">{s.label}</span>
                    <span className="book-section-group-title">{s.title}</span>
                  </li>
                ) : (
                  <li key={s.ordinal} className="book-section-row">
                    <Link href={`/books/${book.slug}/${s.ordinal}`} className="book-section-main">
                      <span className="book-section-label">{s.label}</span>
                      <span className="book-section-text">
                        <span className="book-section-title">{s.title}</span>
                        <span className="book-section-blurb">{s.blurb}</span>
                      </span>
                    </Link>
                    <span className="book-section-state">
                      {s.complete ? (
                        <span className="tag">done</span>
                      ) : s.step ? (
                        <span className="tag">{STEP_LABEL[s.step] ?? s.step}</span>
                      ) : (
                        <span className="book-section-untouched">
                          {s.commitKind === "act" ? "act" : "notice"}
                        </span>
                      )}
                      {s.pageStart !== null && (
                        <span className="book-section-pages">
                          p.{s.pageStart}
                          {s.pageEnd ? `–${s.pageEnd}` : ""}
                        </span>
                      )}
                    </span>
                  </li>
                ),
              )}
            </ol>
          </section>

          {harvest.length > 0 && (
            <section className="book-harvest">
              <h2 className="text-section-heading">What it left</h2>
              <ul className="book-harvest-list">
                {harvest.map((h) => (
                  <li key={h.clientId} className="book-harvest-row">
                    <p className="book-harvest-lesson">{h.lesson}</p>
                    <p className="book-harvest-quote">{h.quote}</p>
                    <p className="book-harvest-meta">
                      {h.sectionTitle}
                      {h.reviewCount > 0 && ` · seen ${h.reviewCount}×`}
                      {h.averageRating !== null && ` · avg ${h.averageRating.toFixed(1)}`}
                      {h.fired ? " · has fired" : h.committedAt ? " · not yet fired" : " · candidate"}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {commits.length > 0 && (
            <section className="book-commits">
              <h2 className="text-section-heading">What it changed</h2>
              <ul className="book-commit-list">
                {commits.map((c) => (
                  <li key={c.clientId} className="book-commit-row">
                    <span className="tag">{c.kind}</span>
                    <span className="book-commit-text">
                      When {c.cue.replace(/^when\s+/i, "")},{" "}
                      {c.kind === "act" ? "I " : "I see it as "}
                      {c.response}
                    </span>
                    {c.anchor && <span className="book-commit-anchor">rides on {c.anchor}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {book.status === "reading" && allDone && (
            <section className="book-finish">
              <h2 className="text-section-heading">That was the last one</h2>
              <p className="text-description">
                {harvest.length} lessons, {detail.firedCount} of which have fired in life so
                far, and {commits.length} commitments still standing. Anything to say before
                it closes?
              </p>
              {closing ? (
                <>
                  <textarea
                    className="book-closing-input"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    rows={4}
                    placeholder="A closing word."
                  />
                  {error && <p className="field-error">{error}</p>}
                  <div className="book-finish-actions">
                    <Button variant="primary" onClick={finish} disabled={busy}>
                      Finish and choose the next
                    </Button>
                    <Button onClick={() => setClosing(false)}>Not yet</Button>
                  </div>
                </>
              ) : (
                <Button variant="primary" onClick={() => setClosing(true)}>
                  Close the book
                </Button>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}

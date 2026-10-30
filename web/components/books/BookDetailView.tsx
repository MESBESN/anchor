"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { BookDetail } from "@/lib/bookState";
import { Button } from "@/components/Button";
import { useBanner } from "@/components/Banner";
import { ArrowLeftIcon } from "@/components/icons";
import { formatWait } from "@/lib/ideas";

const STEP_LABEL: Record<string, string> = {
  read: "to read",
  lesson: "the lesson",
};

type Suggestion = { slug: string; title: string; author: string };

export function BookDetailView({ detail }: { detail: BookDetail }) {
  const router = useRouter();
  const { book, sections, harvest, commits } = detail;
  const [closing, setClosing] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // What the finish route offers next; shown in place of the closing form.
  const [next, setNext] = useState<Suggestion[] | null>(null);
  const say = useBanner();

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
    const body = await res.json();
    setNext((body.next ?? []).slice(0, 3));
    say(`Finished ${book.title}`);
    router.refresh();
  }

  /** Opens a book: this one from its page, or the next one after finishing. */
  async function start(slug: string, title: string) {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/books/${slug}/status`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "reading" }),
    });
    setBusy(false);
    if (!res.ok) {
      setError((await res.json().catch(() => null))?.error ?? "That did not save.");
      return;
    }
    say(`Reading ${title}`);
    router.push(`/books/${slug}`);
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
              <span className="stat-value">{commits.length}</span>
              <span className="stat-label">habits</span>
            </div>
            <div className="stat-tile">
              <span className="stat-value">{detail.firedCount}</span>
              <span className="stat-label">have fired</span>
            </div>
          </section>

          {book.exam.state !== "locked" && (
            <section className={`book-exam${book.exam.state === "ready" ? " is-ready" : ""}`}>
              <h2 className="text-section-heading">The exam</h2>
              {book.exam.state === "coming" && (
                <p className="text-description">Exam coming: its questions are still being written.</p>
              )}
              {book.exam.state === "ready" && (
                <>
                  <p className="text-description">
                    {book.exam.testsTaken === 0
                      ? "Ten questions on the whole book. Eight right and the next one waits longer."
                      : `Back again. Last time: ${book.exam.lastScore} of 10.`}
                  </p>
                  <Link href={`/books/${book.slug}/exam`} className="btn btn-primary btn-block">
                    Take the exam
                  </Link>
                </>
              )}
              {book.exam.state === "waiting" && book.exam.nextAvailableAt !== null && (
                <p className="text-description">
                  Last time: {book.exam.lastScore} of 10. The next one opens{" "}
                  {formatWait(book.exam.nextAvailableAt - Date.now())}.
                </p>
              )}
            </section>
          )}

          {(book.status === "unread" || book.status === "set_aside") && (
            <>
              {error && <p className="field-error">{error}</p>}
              <Button variant="primary" block disabled={busy} onClick={() => void start(book.slug, book.title)}>
                {book.status === "set_aside" ? "Pick it back up" : "Read this book"}
              </Button>
            </>
          )}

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

          {next && (
            <section className="book-finish">
              <h2 className="text-section-heading">Finished. What next?</h2>
              {error && <p className="field-error">{error}</p>}
              {next.length === 0 ? (
                <p className="text-description">That was the last unread book on the shelf.</p>
              ) : (
                <ul className="book-next-list">
                  {next.map((b) => (
                    <li key={b.slug} className="book-next-row">
                      <span>
                        <span className="book-row-title">{b.title}</span>{" "}
                        <span className="text-meta">{b.author}</span>
                      </span>
                      <Button variant="secondary" disabled={busy} onClick={() => void start(b.slug, b.title)}>
                        Start
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              <Link href="/books" className="btn btn-ghost">
                Back to the shelf
              </Link>
            </section>
          )}

          {book.status === "reading" && allDone && !next && (
            <section className="book-finish">
              <h2 className="text-section-heading">That was the last one</h2>
              <p className="text-description">
                {harvest.length} lessons, {detail.firedCount} of which have fired in life so
                far, and {commits.length} {commits.length === 1 ? "habit" : "habits"} made from them.
                Anything to say before it closes?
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

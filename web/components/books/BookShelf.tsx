"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { BookSummary } from "@/lib/bookState";
import { LEVELS, activeBook, byLevelThenNumber, type Level } from "@/lib/books";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { LibraryIcon } from "@/components/icons";

const LEVEL_LABEL: Record<Level, string> = {
  foundation: "Foundation",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

const LEVEL_BLURB: Record<Level, string> = {
  foundation: "Where to start. Five books that assume nothing.",
  intermediate: "The long middle of the curriculum.",
  advanced: "Slower going, and worth it.",
};

function Progress({ book }: { book: BookSummary }) {
  if (book.pendingContents) return <span className="book-progress">contents pending</span>;
  if (book.sectionCount === 0) return null;
  return (
    <span className="book-progress">
      {book.completedCount} of {book.sectionCount} {book.unit}
      {book.sectionCount === 1 ? "" : "s"}
    </span>
  );
}

export function BookShelf({ books }: { books: BookSummary[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const active = activeBook(books);

  async function setStatus(slug: string, status: string) {
    setBusy(slug);
    setError(null);
    const res = await fetch(`/api/books/${slug}/status`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    setBusy(null);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setError(body?.error ?? "That did not save.");
      return;
    }
    router.refresh();
    if (status === "reading") router.push(`/books/${slug}`);
  }

  if (books.length === 0) {
    return (
      <EmptyState
        icon={<LibraryIcon size={22} />}
        title="No books yet"
        body="Run npm run seed-books to load the twenty-book curriculum."
      />
    );
  }

  return (
    <div className="book-shelf">
      {error && <p className="book-error">{error}</p>}

      {active ? (
        <section className="book-active">
          <p className="text-label">Reading now</p>
          <Link href={`/books/${active.slug}`} className="book-active-card">
            <h2 className="book-active-title">{active.title}</h2>
            <p className="book-active-author">{active.author}</p>
            <Progress book={active} />
          </Link>
          <div className="book-active-actions">
            <Button
              onClick={() => setStatus(active.slug, "set_aside")}
              disabled={busy === active.slug}
            >
              Set aside
            </Button>
          </div>
        </section>
      ) : (
        <section className="book-active">
          <p className="text-label">Nothing open</p>
          <p className="text-description">
            Choose one book. Only one is read at a time — two at once is how both go
            unfinished.
          </p>
        </section>
      )}

      {LEVELS.map((level) => {
        const inLevel = books
          .filter((b) => b.level === level)
          .sort((a, b) =>
            byLevelThenNumber(
              { ...a, pendingContents: a.pendingContents },
              { ...b, pendingContents: b.pendingContents },
            ),
          );
        if (inLevel.length === 0) return null;
        return (
          <section key={level} className="book-level">
            <h2 className="text-section-heading">{LEVEL_LABEL[level]}</h2>
            <p className="text-description">{LEVEL_BLURB[level]}</p>
            <ul className="book-list">
              {inLevel.map((book) => {
                const isActive = book.status === "reading";
                const canStart =
                  !book.pendingContents &&
                  (book.status === "unread" || book.status === "set_aside") &&
                  !active;
                return (
                  <li key={book.slug} className={`book-row book-row-${book.status}`}>
                    <Link href={`/books/${book.slug}`} className="book-row-main">
                      <span className="book-row-number">{book.number}</span>
                      <span className="book-row-text">
                        <span className="book-row-title">{book.title}</span>
                        <span className="book-row-meta">
                          {book.author} · {book.topic}
                        </span>
                      </span>
                    </Link>
                    <span className="book-row-state">
                      {book.status === "finished" && <span className="tag">finished</span>}
                      {book.exam.state === "ready" && <span className="tag tag-accent">exam ready</span>}
                      {book.status === "set_aside" && <span className="tag">set aside</span>}
                      {isActive && <span className="tag">reading</span>}
                      <Progress book={book} />
                      {canStart && (
                        <Button
                          variant="secondary"
                          onClick={() => setStatus(book.slug, "reading")}
                          disabled={busy === book.slug}
                        >
                          {book.status === "set_aside" ? "Resume" : "Start"}
                        </Button>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

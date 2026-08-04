"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/Button";
import { ArrowLeftIcon } from "@/components/icons";

export default function AddPage() {
  const router = useRouter();
  const [lesson, setLesson] = useState("");
  const [quote, setQuote] = useState("");
  const [author, setAuthor] = useState("");
  const [happened, setHappened] = useState("");
  const [felt, setFelt] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSave = lesson.trim() && quote.trim();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await fetch("/api/entries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lesson, quote, author, happened, felt }),
    });
    setSaving(false);
    if (res.ok) {
      router.push("/quotes");
      router.refresh();
    } else {
      setError("Couldn't save. Try again.");
    }
  }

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
          <textarea id="felt" rows={2} placeholder="Optional" value={felt} onChange={(e) => setFelt(e.target.value)} />
        </div>

        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}

        <div style={{ display: "flex", gap: "var(--space-3)", marginTop: "var(--space-2)" }}>
          <Button type="submit" variant="primary" disabled={!canSave || saving}>
            {saving ? "Keeping…" : "Keep this"}
          </Button>
          <Link href="/quotes">
            <Button type="button" variant="ghost">
              Cancel
            </Button>
          </Link>
        </div>
        <p className="field-hint">Entries cannot be edited or deleted, the same way the past cannot.</p>
      </form>
    </>
  );
}

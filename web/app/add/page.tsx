"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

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

  async function submit(e: React.FormEvent) {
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
      router.push("/");
      router.refresh();
    } else {
      setError("Couldn't save. Try again.");
    }
  }

  return (
    <div className="page">
      <div className="topbar">
        <button className="btn btn-ghost" onClick={() => router.push("/")}>
          Cancel
        </button>
      </div>

      <div className="serif" style={{ fontSize: 26, marginBottom: 6 }}>
        A new lesson
      </div>
      <div className="hint" style={{ marginBottom: 24 }}>
        Write what you learned, and the quote that holds it.
      </div>

      <form onSubmit={submit}>
        <div className="field">
          <label>The lesson · required</label>
          <textarea
            rows={3}
            placeholder="What do you never want to forget?"
            value={lesson}
            onChange={(e) => setLesson(e.target.value)}
          />
        </div>
        <div className="field">
          <label>The quote · required</label>
          <textarea
            rows={3}
            className="serif"
            placeholder="The words that capture it"
            value={quote}
            onChange={(e) => setQuote(e.target.value)}
          />
        </div>
        <div className="field">
          <label>Who said it</label>
          <input
            placeholder="Optional"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
          />
        </div>
        <div className="field">
          <label>What happened</label>
          <textarea
            rows={2}
            placeholder="Optional"
            value={happened}
            onChange={(e) => setHappened(e.target.value)}
          />
        </div>
        <div className="field">
          <label>What you felt</label>
          <textarea
            rows={2}
            placeholder="Optional"
            value={felt}
            onChange={(e) => setFelt(e.target.value)}
          />
        </div>

        {error && <div className="error">{error}</div>}

        <button className="btn btn-primary" type="submit" disabled={!canSave || saving}>
          {saving ? "Keeping…" : "Keep this"}
        </button>
        <div className="hint" style={{ textAlign: "center", marginTop: 12 }}>
          Entries cannot be edited or deleted, the same way the past cannot.
        </div>
      </form>
    </div>
  );
}

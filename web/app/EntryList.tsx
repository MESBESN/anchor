"use client";

import { useState } from "react";
import type { EntryRow } from "@/lib/db";

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function EntryList({ entries }: { entries: EntryRow[] }) {
  const [showQuote, setShowQuote] = useState(true);
  const active = entries.filter((e) => !e.retired);

  return (
    <div>
      <div className="tabs">
        <button
          className={`tab ${showQuote ? "active" : ""}`}
          onClick={() => setShowQuote(true)}
        >
          Quotes
        </button>
        <button
          className={`tab ${!showQuote ? "active" : ""}`}
          onClick={() => setShowQuote(false)}
        >
          Lessons
        </button>
      </div>

      {active.length === 0 && (
        <div className="empty">
          No entries yet. Tap + to write the first one.
        </div>
      )}

      {active.map((entry) => (
        <div className="card" key={entry.client_id}>
          <div className="lead serif">
            {showQuote ? `“${entry.quote}”` : entry.lesson}
          </div>
          <div className="meta">
            {formatDate(entry.created_at)}
            {entry.author ? ` · ${entry.author}` : ""}
          </div>
        </div>
      ))}
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import type { EntryRow } from "@/lib/db";
import { SearchField } from "./SearchField";
import { SegmentedControl } from "./SegmentedControl";
import { QuoteCard } from "./QuoteCard";
import { LessonCard } from "./LessonCard";
import { EmptyState } from "./EmptyState";
import { Button } from "./Button";
import { BookIcon, QuoteIcon } from "./icons";
import Link from "next/link";

type Filter = "active" | "retired";

export function EntryBrowser({ entries, mode }: { entries: EntryRow[]; mode: "quote" | "lesson" }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("active");

  const activeCount = entries.filter((e) => !e.retired).length;
  const retiredCount = entries.filter((e) => e.retired).length;

  const filtered = useMemo(() => {
    const byStatus = entries.filter((e) => (filter === "retired" ? e.retired : !e.retired));
    const q = query.trim().toLowerCase();
    if (!q) return byStatus;
    return byStatus.filter(
      (e) =>
        e.lesson.toLowerCase().includes(q) ||
        e.quote.toLowerCase().includes(q) ||
        (e.author ?? "").toLowerCase().includes(q),
    );
  }, [entries, filter, query]);

  if (entries.length === 0) {
    return (
      <EmptyState
        icon={mode === "quote" ? <QuoteIcon size={20} /> : <BookIcon size={20} />}
        title={mode === "quote" ? "No quotes yet" : "No lessons yet"}
        body="Write your first entry — a lesson, and the quote that holds it."
        action={
          <Link href="/add">
            <Button variant="primary">New entry</Button>
          </Link>
        }
      />
    );
  }

  return (
    <>
      <div className="toolbar">
        <SearchField
          value={query}
          onChange={setQuery}
          label={`Search ${mode === "quote" ? "quotes" : "lessons"}`}
          placeholder={mode === "quote" ? "Search quotes or authors" : "Search lessons"}
        />
        <SegmentedControl
          label="Filter by status"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "active", label: "Active", count: activeCount },
            { value: "retired", label: "Retired", count: retiredCount },
          ]}
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={mode === "quote" ? <QuoteIcon size={20} /> : <BookIcon size={20} />}
          title="Nothing matches"
          body="Try a different search, or switch between active and retired."
        />
      ) : (
        <div className="entry-list">
          {filtered.map((entry) =>
            mode === "quote" ? (
              <QuoteCard key={entry.client_id} entry={entry} />
            ) : (
              <LessonCard key={entry.client_id} entry={entry} />
            ),
          )}
        </div>
      )}
    </>
  );
}

"use client";

import { useMemo, useState } from "react";
import type { EntryRow } from "@/lib/db";
import { SearchField } from "./SearchField";
import { SegmentedControl } from "./SegmentedControl";
import { EntryCard } from "./EntryCard";
import { EmptyState } from "./EmptyState";
import { Button } from "./Button";
import { BookIcon } from "./icons";
import Link from "next/link";

type Filter = "active" | "retired";
type View = "quote" | "lesson";

export function EntryBrowser({ entries }: { entries: EntryRow[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("active");
  const [view, setView] = useState<View>("quote");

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
        [e.author, e.happened, e.felt, e.source_note].some((f) => (f ?? "").toLowerCase().includes(q)),
    );
  }, [entries, filter, query]);

  if (entries.length === 0) {
    return (
      <EmptyState
        icon={<BookIcon size={20} />}
        title="No lessons yet"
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
          label="Search lessons"
          placeholder="Search lessons, quotes or authors"
        />
        <SegmentedControl
          label="Show first"
          value={view}
          onChange={setView}
          options={[
            { value: "quote", label: "Quote" },
            { value: "lesson", label: "Lesson" },
          ]}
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
          icon={<BookIcon size={20} />}
          title="Nothing matches"
          body="Try a different search, or switch between active and retired."
        />
      ) : (
        <div className="entry-list">
          {filtered.map((entry) => (
            <EntryCard key={entry.client_id} entry={entry} quoteFirst={view === "quote"} />
          ))}
        </div>
      )}
    </>
  );
}

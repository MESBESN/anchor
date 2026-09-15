"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { PersonView } from "@/lib/people";
import { Button } from "../Button";
import { EmptyState } from "../EmptyState";
import { SegmentedControl } from "../SegmentedControl";
import { PeopleIcon } from "../icons";

type Filter = "active" | "archived";

/**
 * Everyone you keep a map of.
 *
 * The list says two numbers per person: how many lines the map holds, and how
 * many of those are sentences the daily reminder may choose from. The second
 * is the one worth watching — a map with no marked sentence is a map that
 * never comes back to you, which is most of the value gone.
 */
export function PeopleBrowser({ people }: { people: PersonView[] }) {
  const [filter, setFilter] = useState<Filter>("active");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  const shown = people.filter((person) =>
    filter === "active" ? !person.archived : person.archived,
  );

  const add = async () => {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      const response = await fetch("/api/people", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: crypto.randomUUID(), name: trimmed }),
      });
      if (response.ok) {
        setName("");
        setAdding(false);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="toolbar">
        <SegmentedControl<Filter>
          label="Which people to show"
          options={[
            { value: "active", label: "People" },
            { value: "archived", label: "Archived" },
          ]}
          value={filter}
          onChange={setFilter}
        />
        {filter === "active" && !adding && (
          <Button variant="primary" onClick={() => setAdding(true)}>
            Add someone
          </Button>
        )}
      </div>

      {adding && (
        <div className="person-inline-form">
          <input
            autoFocus
            value={name}
            placeholder="Their name"
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void add();
              if (event.key === "Escape") {
                setAdding(false);
                setName("");
              }
            }}
          />
          <Button variant="primary" onClick={() => void add()} disabled={busy}>
            Add
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setAdding(false);
              setName("");
            }}
          >
            Cancel
          </Button>
        </div>
      )}

      {shown.length === 0 ? (
        <EmptyState
          icon={<PeopleIcon size={28} />}
          title={filter === "active" ? "Nobody here yet" : "Nothing archived"}
          body={
            filter === "active"
              ? "Add someone you want to remember properly, then write what you know about them."
              : "Archiving someone keeps their map readable and takes them out of the daily reminder."
          }
        />
      ) : (
        <ul className="person-list">
          {shown.map((person) => (
            <li key={person.clientId}>
              <Link href={`/people/${person.clientId}`} className="person-card">
                <span className="person-avatar" aria-hidden="true">
                  {person.photoUrl ? (
                    <img src={person.photoUrl} alt="" className="person-avatar-image" />
                  ) : (
                    <span className="person-avatar-initial">
                      {person.name.trim().charAt(0).toUpperCase()}
                    </span>
                  )}
                </span>
                <span className="person-card-text">
                  <span className="person-card-name">{person.name}</span>
                  <span className="person-card-meta">
                    {person.noteCount === 0
                      ? "Nothing written yet"
                      : `${person.noteCount} ${person.noteCount === 1 ? "line" : "lines"}`}
                    {person.reminderCount > 0 && ` · ${person.reminderCount} marked`}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

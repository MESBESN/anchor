"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { PersonView } from "@/lib/people";
import { Button } from "../Button";
import { PersonOutline, parentOf, type MapLine } from "./PersonOutline";

type SaveState = "idle" | "saving" | "saved" | "failed";

/**
 * One person's page: a face, a name, and the map.
 *
 * Saving is a thing you do, not a thing that happens while you type — the
 * same decision Work made, and for the same reason. What is typed lives in a
 * ref, so a keystroke reaches nothing above the line it was typed into, and
 * the page re-renders when the work goes from saved to unsaved and not again
 * until it is saved. Nothing is dropped silently: Ctrl+S saves, and the
 * browser asks before a close that would lose work.
 */
export function PersonMap({ person }: { person: PersonView }) {
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [dirty, setDirty] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(person.name);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const pending = useRef<{ lines: MapLine[]; removed: string[] } | null>(null);
  const dirtyRef = useRef(false);
  const router = useRouter();

  const markDirty = useCallback(() => {
    if (dirtyRef.current) return;
    dirtyRef.current = true;
    setDirty(true);
  }, []);

  const onOutlineChange = useCallback(
    (lines: MapLine[], removed: string[]) => {
      pending.current = { lines, removed };
      markDirty();
    },
    [markDirty],
  );

  const save = useCallback(async (): Promise<boolean> => {
    const outline = pending.current;
    if (!outline) return true;

    setSaveState("saving");
    try {
      const response = await fetch("/api/people/notes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          personClientId: person.clientId,
          removed: outline.removed,
          notes: outline.lines.map((line, index) => ({
            clientId: line.clientId,
            parentClientId: parentOf(outline.lines, index),
            text: line.text,
            position: index,
          })),
        }),
      });
      if (!response.ok) throw new Error("save failed");

      pending.current = null;
      dirtyRef.current = false;
      setDirty(false);
      setSaveState("saved");
      router.refresh();
      return true;
    } catch {
      setSaveState("failed");
      return false;
    }
  }, [person.clientId, router]);

  // Ctrl+S and Cmd+S. A save you have to reach for is a save you postpone.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [save]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const uploadPhoto = async (file: File) => {
    const form = new FormData();
    form.set("file", file);
    form.set("clientId", person.clientId);
    const response = await fetch("/api/people/photo", { method: "POST", body: form });
    if (response.ok) router.refresh();
  };

  const rename = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    await fetch("/api/people", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId: person.clientId, name: trimmed }),
    });
    setRenaming(false);
    router.refresh();
  };

  const setArchived = async (archived: boolean) => {
    await fetch("/api/people", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId: person.clientId, archived }),
    });
    router.refresh();
  };

  const remove = async () => {
    await fetch("/api/people", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId: person.clientId }),
    });
    router.push("/people");
  };

  return (
    <>
      <Link href="/people" className="page-back">
        Back to people
      </Link>

      <header className="person-header">
        <label className="person-photo">
          {person.photoUrl ? (
            <img src={person.photoUrl} alt="" className="person-photo-image" />
          ) : (
            <span className="person-photo-initial" aria-hidden="true">
              {person.name.trim().charAt(0).toUpperCase()}
            </span>
          )}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            aria-label={`Photo of ${person.name}`}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void uploadPhoto(file);
            }}
          />
        </label>

        <div className="person-header-text">
          {renaming ? (
            <div className="person-inline-form">
              <input
                autoFocus
                value={name}
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void rename();
                  if (event.key === "Escape") {
                    setName(person.name);
                    setRenaming(false);
                  }
                }}
              />
              <Button variant="primary" onClick={() => void rename()}>
                Save
              </Button>
            </div>
          ) : (
            <h1 className="text-page-title">{person.name}</h1>
          )}
          <p className="text-description">
            {person.archived
              ? "Archived. The map stays readable and no reminder will choose it."
              : "Tab to indent, Shift+Tab to promote. Start a line with # to let the daily reminder choose it."}
          </p>
        </div>

        {/* The same one muted word Work reports with, and the same classes. */}
        <div className="work-save-group">
          <span
            className={`work-save work-save-${dirty ? "dirty" : saveState}`}
            aria-live="polite"
          >
            {dirty && saveState !== "saving" && "unsaved"}
            {saveState === "saving" && "saving"}
            {!dirty && saveState === "saved" && "saved"}
            {!dirty && saveState === "failed" && "not saved"}
          </span>
          <Button
            variant={dirty ? "primary" : "ghost"}
            disabled={!dirty || saveState === "saving"}
            onClick={() => void save()}
          >
            Save
          </Button>
        </div>
      </header>

      <PersonOutline
        nodes={person.notes}
        onChange={onOutlineChange}
        emptyLabel="Write the first thing you know about them"
      />

      <footer className="person-footer">
        {!renaming && (
          <Button variant="ghost" onClick={() => setRenaming(true)}>
            Rename
          </Button>
        )}
        <Button variant="ghost" onClick={() => void setArchived(!person.archived)}>
          {person.archived ? "Bring back" : "Archive"}
        </Button>
        {/*
          Asked twice, with a second button rather than a browser dialog: the
          page stays where it is and nothing is one stray Enter away from
          being deleted. Archiving is the ordinary end; this is for the entry
          that should not exist.
        */}
        {confirmingDelete ? (
          <>
            <Button variant="danger-ghost" onClick={() => void remove()}>
              Delete {person.name} and everything written about them
            </Button>
            <Button variant="ghost" onClick={() => setConfirmingDelete(false)}>
              Keep
            </Button>
          </>
        ) : (
          <Button variant="danger-ghost" onClick={() => setConfirmingDelete(true)}>
            Delete
          </Button>
        )}
      </footer>
    </>
  );
}

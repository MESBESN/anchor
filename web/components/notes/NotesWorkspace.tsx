"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  extractFields,
  isAnalysisStale,
  noteDisplayTitle,
  youtubeSearchUrl,
  type ThoughtNote,
} from "@/lib/notes";
import { Button } from "../Button";
import { EmptyState } from "../EmptyState";
import { SearchField } from "../SearchField";
import { formatDate } from "../formatDate";
import { NoteIcon, PlusIcon } from "../icons";

type Props = {
  initialNotes: ThoughtNote[];
};

function makeDraft(): ThoughtNote {
  const now = new Date().toISOString();
  return {
    client_id: crypto.randomUUID(),
    field: "",
    title: "",
    body: "",
    analysis: null,
    analyzed_body_hash: null,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };
}

export function NotesWorkspace({ initialNotes }: Props) {
  const [notes, setNotes] = useState<ThoughtNote[]>(initialNotes);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ThoughtNote | null>(
    initialNotes.length === 0 ? makeDraft() : null,
  );
  const [fieldFilter, setFieldFilter] = useState<string>("__all__");
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fields = useMemo(() => extractFields(notes), [notes]);

  const savedSelected = useMemo(
    () => (selectedId ? notes.find((n) => n.client_id === selectedId) ?? null : null),
    [notes, selectedId],
  );

  const hasUnsavedChanges = useMemo(() => {
    if (!draft) return false;
    if (!savedSelected) {
      return Boolean(draft.field.trim() || draft.title.trim() || draft.body.trim());
    }
    return (
      draft.field !== savedSelected.field ||
      draft.title !== savedSelected.title ||
      draft.body !== savedSelected.body
    );
  }, [draft, savedSelected]);

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes.filter((n) => {
      if (fieldFilter !== "__all__" && n.field.trim().toLowerCase() !== fieldFilter.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      const inText =
        n.field.toLowerCase().includes(q) ||
        n.title.toLowerCase().includes(q) ||
        n.body.toLowerCase().includes(q);
      const inTopics =
        n.analysis?.topics.some((t) => t.topicName.toLowerCase().includes(q)) ?? false;
      return inText || inTopics;
    });
  }, [notes, fieldFilter, query]);

  const openNote = (note: ThoughtNote) => {
    setSelectedId(note.client_id);
    setDraft({ ...note });
    setConfirmDelete(false);
    setErrorMessage(null);
    setStatusMessage(null);
  };

  const startNewNote = () => {
    const fresh = makeDraft();
    if (fieldFilter !== "__all__") fresh.field = fieldFilter;
    setSelectedId(null);
    setDraft(fresh);
    setConfirmDelete(false);
    setErrorMessage(null);
    setStatusMessage(null);
  };

  const backToList = () => {
    setDraft(null);
    setSelectedId(null);
    setConfirmDelete(false);
    setErrorMessage(null);
    setStatusMessage(null);
  };

  const upsertLocalNote = useCallback((updated: ThoughtNote) => {
    setNotes((prev) => {
      const rest = prev.filter((n) => n.client_id !== updated.client_id);
      return [updated, ...rest];
    });
    setSelectedId(updated.client_id);
    setDraft(updated);
  }, []);

  const handleSave = useCallback(async () => {
    if (!draft || saving || analyzing) return;
    if (!draft.body.trim() && !draft.title.trim()) {
      setErrorMessage("Write a few words before saving.");
      return;
    }
    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: draft.client_id,
          field: draft.field,
          title: draft.title,
          body: draft.body,
          createdAt: draft.created_at,
          updatedAt: new Date().toISOString(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.note) {
        setErrorMessage(data?.error || "Could not save your note.");
        return;
      }
      upsertLocalNote(data.note as ThoughtNote);
      setStatusMessage("Saved");
    } catch {
      setErrorMessage("Could not reach the server to save.");
    } finally {
      setSaving(false);
    }
  }, [draft, saving, analyzing, upsertLocalNote]);

  const handleAnalyze = async () => {
    if (!draft || analyzing) return;
    if (draft.body.trim().length < 10) {
      setErrorMessage("Write at least a sentence or two before analyzing.");
      return;
    }
    setAnalyzing(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/notes/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: draft.client_id,
          field: draft.field,
          title: draft.title,
          body: draft.body,
          createdAt: draft.created_at,
          updatedAt: new Date().toISOString(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.note) {
        setErrorMessage(data?.error || `Could not analyze this note right now (HTTP ${res.status}).`);
        return;
      }
      upsertLocalNote(data.note as ThoughtNote);
      setStatusMessage("Perspectives updated");
    } catch {
      setErrorMessage("Network error while running AI analysis.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDelete = async () => {
    if (!draft) return;
    const isSaved = notes.some((n) => n.client_id === draft.client_id);
    if (!isSaved) {
      backToList();
      return;
    }
    setSaving(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/notes/${encodeURIComponent(draft.client_id)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setErrorMessage("Could not delete note.");
        return;
      }
      setNotes((prev) => prev.filter((n) => n.client_id !== draft.client_id));
      backToList();
    } catch {
      setErrorMessage("Could not reach the server to delete.");
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!draft) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSave();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [draft, handleSave]);

  if (draft) {
    const stale = isAnalysisStale(draft);
    const analysis = draft.analysis;
    const isExisting = notes.some((n) => n.client_id === draft.client_id);

    return (
      <div className="notes-editor-wrap">
        <div className="notes-editor-topbar">
          <button type="button" className="notes-back-link" onClick={backToList}>
            ← All notes ({notes.length})
          </button>
          <div className="notes-topbar-meta">
            {statusMessage && <span className="notes-status-ok">{statusMessage}</span>}
            {!statusMessage && hasUnsavedChanges && (
              <span className="notes-status-unsaved">Unsaved changes</span>
            )}
          </div>
        </div>

        <section className="notes-editor-card">
          <div className="notes-meta-inputs">
            <div className="notes-input-group">
              <label htmlFor="note-field" className="notes-input-label">
                Field
              </label>
              <input
                id="note-field"
                type="text"
                className="notes-text-input"
                placeholder="e.g. Philosophy, Economics, Design"
                value={draft.field}
                maxLength={120}
                onChange={(e) => {
                  setDraft({ ...draft, field: e.target.value });
                  setStatusMessage(null);
                }}
              />
            </div>

            <div className="notes-input-group">
              <label htmlFor="note-title" className="notes-input-label">
                Title (optional)
              </label>
              <input
                id="note-title"
                type="text"
                className="notes-text-input"
                placeholder="Leave blank to name from the AI topic"
                value={draft.title}
                maxLength={200}
                onChange={(e) => {
                  setDraft({ ...draft, title: e.target.value });
                  setStatusMessage(null);
                }}
              />
            </div>
          </div>

          {fields.length > 0 && (
            <div className="notes-field-suggestions" aria-label="Existing fields">
              {fields.map((f) => (
                <button
                  key={f}
                  type="button"
                  className={`notes-chip ${draft.field.trim().toLowerCase() === f.toLowerCase() ? "is-active" : ""}`}
                  onClick={() => {
                    setDraft({ ...draft, field: f });
                    setStatusMessage(null);
                  }}
                >
                  {f}
                </button>
              ))}
            </div>
          )}

          <label htmlFor="note-body" className="sr-only">
            Your thoughts
          </label>
          <textarea
            id="note-body"
            className="notes-body-textarea"
            placeholder="Write your raw thoughts on one topic or several..."
            value={draft.body}
            rows={9}
            onChange={(e) => {
              setDraft({ ...draft, body: e.target.value });
              setStatusMessage(null);
            }}
          />

          {errorMessage && (
            <div className="notes-alert notes-alert-error" role="alert">
              {errorMessage}
            </div>
          )}

          <div className="notes-action-bar">
            <div className="notes-action-left">
              <Button
                variant="primary"
                onClick={() => void handleAnalyze()}
                disabled={analyzing || saving}
              >
                {analyzing
                  ? "Thinking…"
                  : analysis
                    ? "Re-analyze"
                    : "Analyze with AI"}
              </Button>
              <Button
                variant="secondary"
                onClick={() => void handleSave()}
                disabled={saving || analyzing}
              >
                {saving ? "Saving…" : "Save"}
              </Button>
            </div>

            {isExisting && !confirmDelete && (
              <Button
                variant="danger-ghost"
                onClick={() => setConfirmDelete(true)}
                disabled={saving || analyzing}
              >
                Delete
              </Button>
            )}
            {isExisting && confirmDelete && (
              <div className="notes-delete-confirm">
                <Button
                  variant="danger-ghost"
                  onClick={() => void handleDelete()}
                  disabled={saving}
                >
                  Confirm delete
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => setConfirmDelete(false)}
                  disabled={saving}
                >
                  Cancel
                </Button>
              </div>
            )}
          </div>
        </section>

        {analysis && (
          <section className="notes-analysis-section" aria-label="AI Perspectives">
            <div className="notes-analysis-header">
              <h2 className="notes-section-heading">
                AI Perspectives ({analysis.topics.length}{" "}
                {analysis.topics.length === 1 ? "topic" : "topics"})
              </h2>
              <span className="notes-provider-tag">
                {analysis.provider}
                {analysis.model ? ` · ${analysis.model}` : ""}
              </span>
            </div>

            {stale && (
              <div className="notes-alert notes-alert-warn">
                You edited this note after the last check — tap <strong>Re-analyze</strong> to
                refresh these perspectives.
              </div>
            )}

            <div className="notes-topics-list">
              {analysis.topics.map((topic, idx) => (
                <article key={`${topic.topicName}-${idx}`} className="notes-topic-card">
                  <header className="notes-topic-head">
                    <h3 className="notes-topic-title">{topic.topicName}</h3>
                    <a
                      href={youtubeSearchUrl(topic)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="notes-youtube-link"
                    >
                      Watch on YouTube ↗
                    </a>
                  </header>

                  {topic.yourTake && (
                    <p className="notes-your-take">
                      <span className="notes-your-take-label">Your take:</span> {topic.yourTake}
                    </p>
                  )}

                  <div className="notes-opinions-grid">
                    <div className="notes-opinion notes-opinion-support">
                      <div className="notes-opinion-label">Supports your view</div>
                      <p className="notes-opinion-text">{topic.supporting}</p>
                    </div>

                    <div className="notes-opinion notes-opinion-oppose">
                      <div className="notes-opinion-label">Opposes your view</div>
                      <p className="notes-opinion-text">{topic.opposing}</p>
                    </div>

                    <div className="notes-opinion notes-opinion-balanced">
                      <div className="notes-opinion-label">Average / Balanced view</div>
                      <p className="notes-opinion-text">{topic.balanced}</p>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="notes-list-wrap">
      <div className="toolbar">
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder="Search notes or AI topics…"
          label="Search notes"
        />
        <Button variant="primary" icon={<PlusIcon size={16} />} onClick={startNewNote}>
          New note
        </Button>
      </div>

      {fields.length > 0 && (
        <div className="notes-filter-bar" role="tablist" aria-label="Filter by field">
          <button
            type="button"
            className={`notes-chip ${fieldFilter === "__all__" ? "is-active" : ""}`}
            onClick={() => setFieldFilter("__all__")}
          >
            All ({notes.length})
          </button>
          {fields.map((f) => (
            <button
              key={f}
              type="button"
              className={`notes-chip ${fieldFilter.toLowerCase() === f.toLowerCase() ? "is-active" : ""}`}
              onClick={() => setFieldFilter(f)}
            >
              {f}
            </button>
          ))}
        </div>
      )}

      {filteredNotes.length === 0 ? (
        <EmptyState
          icon={<NoteIcon size={22} />}
          title={notes.length === 0 ? "No notes yet" : "Nothing matches"}
          body={
            notes.length === 0
              ? "Write your thoughts on any field, then let AI show supporting, opposing, and balanced views with YouTube topics."
              : "Try clearing the search or choosing another field."
          }
          action={
            <Button variant="primary" onClick={startNewNote}>
              Write a note
            </Button>
          }
        />
      ) : (
        <div className="notes-cards-list">
          {filteredNotes.map((note) => {
            const topicCount = note.analysis?.topics.length ?? 0;
            const snippet = note.body.trim().replace(/\s+/g, " ").slice(0, 150);
            return (
              <button
                key={note.client_id}
                type="button"
                className="notes-list-card"
                onClick={() => openNote(note)}
              >
                <div className="notes-list-card-top">
                  <span className="notes-list-card-title">{noteDisplayTitle(note)}</span>
                  <span className="notes-list-card-date">{formatDate(note.updated_at)}</span>
                </div>
                {snippet && <p className="notes-list-card-snippet">{snippet}</p>}
                <div className="notes-list-card-meta">
                  {note.field.trim() && <span className="notes-badge">{note.field.trim()}</span>}
                  {topicCount > 0 && (
                    <span className="notes-badge notes-badge-ai">
                      {topicCount} {topicCount === 1 ? "topic" : "topics"} analyzed
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

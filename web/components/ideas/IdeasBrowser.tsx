"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { formatWait } from "@/lib/ideas";
import type { IdeaSummary } from "@/lib/ideaState";

/**
 * The forty ideas and where each one stands.
 *
 * An idea is only ever in one of three states, and the list says which
 * without making you open it: still being watched, ready to be tested, or
 * waiting with a time on it. Anything more than that would be a dashboard,
 * and the thing this feature is fighting is inconsistency, not ignorance.
 *
 * The three states are also carried as a class on the row, so the eye can
 * sort the list before the words are read: an idea never opened, one with
 * work waiting in it, and one already caught up.
 */
export function IdeasBrowser() {
  const [ideas, setIdeas] = useState<IdeaSummary[] | null>(null);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/ideas")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Could not load ideas"))))
      .then((data) => {
        if (cancelled) return;
        setIdeas(data.ideas);
        setNow(data.now);
      })
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <p className="idea-error">{error}</p>;
  if (!ideas) return <p className="idea-muted">Loading…</p>;
  if (ideas.length === 0) {
    return <p className="idea-muted">No ideas yet. Run the seed script to load them.</p>;
  }

  const ready = ideas.filter((i) => i.available);

  return (
    <div className="idea-list">
      {ready.length > 0 && (
        <p className="idea-ready-count">
          {ready.length === 1 ? "1 idea is ready" : `${ready.length} ideas are ready`}
        </p>
      )}
      {ideas.map((idea) => (
        <IdeaRow key={idea.clientId} idea={idea} now={now} />
      ))}
    </div>
  );
}

function IdeaRow({ idea, now }: { idea: IdeaSummary; now: number }) {
  const watched = idea.videos.filter((v) => v.watched).length;

  return (
    <Link href={`/ideas/${idea.clientId}`} className={`idea-row is-${rowState(idea, watched)}`}>
      <span className="idea-row-title">{idea.title}</span>
      <span className="idea-row-state">{stateLabel(idea, now, watched)}</span>
    </Link>
  );
}

type RowState = "untouched" | "active" | "rested";

/**
 * Which of the three the row is in.
 *
 * "Untouched" is the only state that says nothing has happened yet, so it
 * takes both counters: a video watched is a start even before a test exists.
 * "Rested" is the caught-up one — the videos are behind you and the next test
 * is a date, which means there is nothing to do here today. Everything else
 * has something waiting in it and is left as the loud default.
 *
 * An untouched idea can never be available: the first test is gated on every
 * video being watched, and watching one moves it out of this state.
 */
function rowState(idea: IdeaSummary, watched: number): RowState {
  if (idea.testsTaken === 0 && watched === 0) return "untouched";
  if (!idea.available && idea.nextAvailableAt !== null) return "rested";
  return "active";
}

function stateLabel(idea: IdeaSummary, now: number, watched: number): string {
  if (idea.available) return "Ready";
  if (idea.nextAvailableAt === null) {
    return `${watched} of ${idea.videos.length} watched`;
  }
  return formatWait(idea.nextAvailableAt - now);
}

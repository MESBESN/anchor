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
    <Link href={`/ideas/${idea.clientId}`} className="idea-row">
      <span className="idea-row-title">{idea.title}</span>
      <span className="idea-row-state">{stateLabel(idea, now, watched)}</span>
    </Link>
  );
}

function stateLabel(idea: IdeaSummary, now: number, watched: number): string {
  if (idea.available) return "Ready";
  if (idea.nextAvailableAt === null) {
    return `${watched} of ${idea.videos.length} watched`;
  }
  return formatWait(idea.nextAvailableAt - now);
}

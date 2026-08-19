"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/Button";
import { formatWait } from "@/lib/ideas";
import type { IdeaSummary } from "@/lib/ideaState";
import { IdeaTest } from "./IdeaTest";

/**
 * One idea: its playlist, its videos, its notes, and its test.
 *
 * The web version owns the watching. Ticking a video here is the only thing
 * that unlocks the first test, and it is deliberately a manual tick rather
 * than anything that watches you watch -- the point is to decide you are
 * done with a video, which is a judgement no player can make for you.
 */
export function IdeaDetail({ clientId }: { clientId: string }) {
  const [idea, setIdea] = useState<IdeaSummary | null>(null);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/ideas")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Could not load this idea"))))
      .then((data) => {
        if (cancelled) return;
        setIdea(data.ideas.find((i: IdeaSummary) => i.clientId === clientId) ?? null);
        setNow(data.now);
      })
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [clientId]);

  async function toggleVideo(videoId: string, watched: boolean) {
    setError(null);
    const response = await fetch(`/api/ideas/${clientId}/videos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ videoId, watched }),
    });
    if (!response.ok) {
      setError("Could not save that");
      return;
    }
    const data = await response.json();
    setIdea(data.idea);
    setNow(data.now);
  }

  if (error && !idea) return <p className="idea-error">{error}</p>;
  if (!idea) return <p className="idea-muted">Loading…</p>;

  if (testing) {
    return (
      <IdeaTest
        clientId={clientId}
        onDone={(updated, at) => {
          setIdea(updated);
          setNow(at);
          setTesting(false);
        }}
        onCancel={() => setTesting(false)}
      />
    );
  }

  const watched = idea.videos.filter((v) => v.watched).length;
  const allWatched = idea.videos.length > 0 && watched === idea.videos.length;

  return (
    <div className="idea-detail">
      <Link href="/ideas" className="idea-back">
        ← All ideas
      </Link>

      <h1 className="idea-title">{idea.title}</h1>

      <section className="idea-section">
        {idea.available ? (
          <Button onClick={() => setTesting(true)}>Start the test</Button>
        ) : idea.nextAvailableAt === null ? (
          <p className="idea-muted">
            The first test opens once all {idea.videos.length} videos are ticked.
          </p>
        ) : (
          <p className="idea-muted">
            Next test {formatWait(idea.nextAvailableAt - now)}.
            {idea.lastScore !== null && ` Last score ${idea.lastScore} of 10.`}
          </p>
        )}
        {idea.testsTaken > 0 && (
          <p className="idea-meta">
            {idea.testsTaken} test{idea.testsTaken === 1 ? "" : "s"} taken · rung {idea.rung}
          </p>
        )}
        {error && <p className="idea-error">{error}</p>}
      </section>

      <section className="idea-section">
        <h2 className="idea-heading">Watch</h2>
        <a className="idea-playlist" href={idea.playlistUrl} target="_blank" rel="noreferrer">
          Open the playlist on YouTube ↗
        </a>
        <ul className="idea-videos">
          {idea.videos.map((video) => (
            <li key={video.videoId}>
              <label className="idea-video">
                <input
                  type="checkbox"
                  checked={video.watched}
                  onChange={(e) => toggleVideo(video.videoId, e.target.checked)}
                />
                <span>
                  <a
                    href={`https://www.youtube.com/watch?v=${video.videoId}&list=${idea.playlistUrl.split("list=")[1] ?? ""}`}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {video.title}
                  </a>
                  <span className="idea-video-channel">{video.channel}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        {allWatched && idea.testsTaken === 0 && (
          <p className="idea-meta">All watched — the first test is open.</p>
        )}
      </section>

      {idea.notes.trim() && (
        <section className="idea-section">
          <h2 className="idea-heading">Notes</h2>
          <div className="idea-notes">
            {idea.notes.split("\n\n").map((paragraph, i) => (
              <p key={i}>{paragraph.replace(/\*\*(.+?)\*\*/g, "$1")}</p>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

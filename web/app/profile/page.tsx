import Link from "next/link";
import { listEntries, listReviews } from "@/lib/db";

export const dynamic = "force-dynamic";

const LADDER = [3, 5, 8, 12, 18, 27, 41, 62];

export default async function ProfilePage() {
  const [entries, reviews] = await Promise.all([listEntries(), listReviews()]);

  const byEntry = new Map<string, number[]>();
  for (const r of reviews) {
    const list = byEntry.get(r.entry_client_id) ?? [];
    list.push(r.rating);
    byEntry.set(r.entry_client_id, list);
  }

  const retired = entries.filter((e) => e.retired);

  const rated = entries
    .map((e) => {
      const ratings = byEntry.get(e.client_id) ?? [];
      if (ratings.length === 0) return null;
      const average = ratings.reduce((a, b) => a + b, 0) / ratings.length;
      return { entry: e, average, count: ratings.length };
    })
    .filter((x): x is { entry: (typeof entries)[number]; average: number; count: number } => x !== null)
    .sort((a, b) => a.average - b.average);

  return (
    <div className="page">
      <div className="topbar">
        <Link href="/" className="btn btn-ghost">
          ← Back
        </Link>
      </div>

      <div className="serif" style={{ fontSize: 30, margin: "8px 0 24px" }}>
        Where things stand
      </div>

      <div className="stat-row">
        <Stat label="Kept" value={entries.length} />
        <Stat label="Reviews" value={reviews.length} />
        <Stat label="Part of you" value={retired.length} />
      </div>

      <div className="section-label">Still cutting deepest</div>
      <div className="hint" style={{ marginBottom: 16 }}>
        1 means it still hits hard, 3 means it has become part of you.
      </div>

      {rated.length === 0 ? (
        <div className="hint">Nothing rated yet. The chart fills in as lessons come back to you.</div>
      ) : (
        rated.map(({ entry, average }) => <ScoreRow key={entry.client_id} lesson={entry.lesson} average={average} />)
      )}

      <div className="section-label" style={{ marginTop: 32 }}>
        How the schedule works
      </div>
      <div className="hint" style={{ marginTop: 8, marginBottom: 40 }}>
        One lesson arrives at a time, never more than one per hour, and the next one only
        unlocks once you have rated the last. Reappearances are counted in reviews rather than
        in days: {LADDER.join(", ")}, and so on, growing by half again each round until the
        twentieth, when the lesson retires.
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="stat-tile">
      <div className="stat-value serif">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

function ScoreRow({ lesson, average }: { lesson: string; average: number }) {
  const fraction = Math.min(1, Math.max(0, (average - 1) / 2));
  const warm = fraction < 0.5;
  return (
    <div className="score-row">
      <div className="score-lesson">{lesson}</div>
      <div className="score-bar-track">
        <div
          className="score-bar-fill"
          style={{
            width: `${8 + 92 * fraction}%`,
            background: warm ? "var(--ember)" : "var(--gold)",
          }}
        />
      </div>
      <div className="score-value">{average.toFixed(1)}</div>
    </div>
  );
}

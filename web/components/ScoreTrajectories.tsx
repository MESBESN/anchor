import type { EntryRow, ReviewRow } from "@/lib/db";

/**
 * Every rated lesson with its ratings in appearance order, ranked by where it
 * is heading rather than just where it sits. A lesson stuck at 1 and one that
 * climbed from 1 to 3 have the same average early on, and they are not
 * remotely the same thing.
 */
export function rankByTrajectory(entries: EntryRow[], reviews: ReviewRow[]) {
  const byEntry = new Map<string, number[]>();
  for (const r of [...reviews].sort((a, b) => a.appearance_index - b.appearance_index)) {
    const list = byEntry.get(r.entry_client_id) ?? [];
    list.push(r.rating);
    byEntry.set(r.entry_client_id, list);
  }

  return entries
    .map((e) => {
      const ratings = byEntry.get(e.client_id) ?? [];
      if (ratings.length === 0) return null;
      const average = ratings.reduce((a, b) => a + b, 0) / ratings.length;
      return { entry: e, average, ratings, slope: slopeOf(ratings) };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => a.slope - b.slope || a.average - b.average);
}

/**
 * Least-squares slope over the ratings in appearance order: negative means the
 * lesson is still landing hard, positive means it is settling into you.
 * A single rating has no direction yet, so it counts as flat.
 */
function slopeOf(ratings: number[]): number {
  const n = ratings.length;
  if (n < 2) return 0;
  const meanX = (n - 1) / 2;
  const meanY = ratings.reduce((a, b) => a + b, 0) / n;
  let numerator = 0;
  let denominator = 0;
  ratings.forEach((y, x) => {
    numerator += (x - meanX) * (y - meanY);
    denominator += (x - meanX) ** 2;
  });
  return denominator === 0 ? 0 : numerator / denominator;
}

export function TrajectoryRow({
  lesson,
  average,
  ratings,
}: {
  lesson: string;
  average: number;
  ratings: number[];
}) {
  const fraction = Math.min(1, Math.max(0, (average - 1) / 2));
  return (
    <div className="score-row">
      <div className="score-lesson">{lesson}</div>
      <Trajectory ratings={ratings} />
      <div className="score-bar-track">
        <div className="score-bar-fill" style={{ width: `${8 + 92 * fraction}%` }} />
      </div>
      <div className="score-value">{average.toFixed(1)}</div>
    </div>
  );
}

/** The 1→3 journey across appearances, one dot per time it came back. */
function Trajectory({ ratings }: { ratings: number[] }) {
  const width = 64;
  const height = 18;
  const step = ratings.length > 1 ? width / (ratings.length - 1) : 0;
  const y = (rating: number) => height - 2 - ((rating - 1) / 2) * (height - 4);
  const points = ratings.map((rating, index) => `${index * step},${y(rating)}`).join(" ");

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="trajectory"
      role="img"
      aria-label={`Ratings in order: ${ratings.join(", ")}`}
    >
      {ratings.length > 1 && (
        <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.25" />
      )}
      {ratings.map((rating, index) => (
        <circle key={index} cx={index * step} cy={y(rating)} r="1.8" fill="currentColor" />
      ))}
    </svg>
  );
}

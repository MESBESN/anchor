import { redirect } from "next/navigation";
import { getUserById, listEntries, listReviews } from "@/lib/db";
import { getCurrentUserId } from "@/lib/currentUser";
import { PageHeader } from "@/components/PageHeader";
import { ProfileIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

const LADDER = [3, 5, 8, 12, 18, 27, 41, 62];

export default async function ProfilePage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");

  const [user, entries, reviews] = await Promise.all([
    getUserById(userId),
    listEntries(userId),
    listReviews(userId),
  ]);

  // Ratings in appearance order, so a lesson's ratings can be read as a path
  // rather than a bag of numbers.
  const byEntry = new Map<string, number[]>();
  for (const r of [...reviews].sort((a, b) => a.appearance_index - b.appearance_index)) {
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
      return { entry: e, average, ratings, slope: slopeOf(ratings) };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    // Ranked by where a lesson is heading, not just where it sits. A lesson
    // stuck at 1 and one that climbed from 1 to 3 have the same average early
    // on, and they are not remotely the same thing.
    .sort((a, b) => a.slope - b.slope || a.average - b.average);

  return (
    <>
      <PageHeader title="Where things stand" description="A quiet summary of what you've kept and rated." />

      <div className="settings-row" style={{ padding: 0, marginBottom: "var(--space-8)" }}>
        <div className="avatar">
          {user?.profile_picture_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.profile_picture_url} alt="" className="avatar-image" />
          ) : (
            <ProfileIcon size={18} />
          )}
        </div>
        <div className="settings-row-text">
          <div className="text-body" style={{ fontWeight: 600 }}>
            {user?.email}
          </div>
        </div>
      </div>

      <div className="stat-row">
        <Stat label="Kept" value={entries.length} />
        <Stat label="Reviews" value={reviews.length} />
        <Stat label="Retired" value={retired.length} />
      </div>

      <div className="text-section-heading">Still cutting deepest</div>
      <p className="text-description" style={{ marginTop: 4, marginBottom: "var(--space-4)" }}>
        1 means it still hits hard, 3 means it has become part of you. Ordered by where each
        lesson is heading, so one that is climbing sits below one that is stuck.
      </p>

      {rated.length === 0 ? (
        <p className="text-description">Nothing rated yet. This fills in as lessons come back to you on the phone.</p>
      ) : (
        rated.map(({ entry, average, ratings }) => (
          <TrajectoryRow key={entry.client_id} lesson={entry.lesson} average={average} ratings={ratings} />
        ))
      )}

      <div className="text-section-heading" style={{ marginTop: "var(--space-8)" }}>
        How the schedule works
      </div>
      <p className="text-description" style={{ marginTop: "var(--space-2)" }}>
        One lesson arrives at a time, never more than one per hour, and the next one only
        unlocks once you have rated the last. Reappearances are counted in reviews rather than
        in days: {LADDER.join(", ")}, and so on, growing by half again each round until the
        twentieth, when the lesson retires.
      </p>
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="stat-tile">
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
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

function TrajectoryRow({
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

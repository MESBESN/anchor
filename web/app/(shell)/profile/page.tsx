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
      return { entry: e, average };
    })
    .filter((x): x is { entry: (typeof entries)[number]; average: number } => x !== null)
    .sort((a, b) => a.average - b.average);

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
        1 means it still hits hard, 3 means it has become part of you.
      </p>

      {rated.length === 0 ? (
        <p className="text-description">Nothing rated yet. This fills in as lessons come back to you on the phone.</p>
      ) : (
        rated.map(({ entry, average }) => <ScoreRow key={entry.client_id} lesson={entry.lesson} average={average} />)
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

function ScoreRow({ lesson, average }: { lesson: string; average: number }) {
  const fraction = Math.min(1, Math.max(0, (average - 1) / 2));
  return (
    <div className="score-row">
      <div className="score-lesson">{lesson}</div>
      <div className="score-bar-track">
        <div className="score-bar-fill" style={{ width: `${8 + 92 * fraction}%` }} />
      </div>
      <div className="score-value">{average.toFixed(1)}</div>
    </div>
  );
}

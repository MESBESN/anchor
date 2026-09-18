import { redirect } from "next/navigation";
import { getUserById, listEntries, listReviews } from "@/lib/db";
import { getCurrentUserId } from "@/lib/currentUser";
import { PageHeader } from "@/components/PageHeader";
import { ProfileIcon } from "@/components/icons";
import { rankByTrajectory, TrajectoryRow } from "@/components/ScoreTrajectories";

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

  const retired = entries.filter((e) => e.retired);
  const rated = rankByTrajectory(entries, reviews);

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

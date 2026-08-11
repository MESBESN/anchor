import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/PageHeader";
import { getCurrentUserId } from "@/lib/currentUser";
import { isAdmin } from "@/lib/admin";
import {
  entriesAfterSeq,
  getPendingReview,
  pushSubscriptionsForUser,
  reviewsAfterSeq,
} from "@/lib/db";
import { deriveQueue } from "@/lib/queue";
import { MIN_INTERVAL_MS, gapAfter, nextDue, replay, unlocksAt } from "@/lib/schedule";
import cron from "@/vercel.json";

export const dynamic = "force-dynamic";

/**
 * Why this page exists.
 *
 * The queue is derived, never stored: what you are shown is a replay of the
 * log plus two clocks. That makes it correct by construction but opaque when
 * it misbehaves — "no review appeared" has half a dozen causes that look
 * identical from the outside, and the only way to tell them apart is to see
 * the inputs side by side. So this puts the announcement, the derivation and
 * the clocks next to each other, and says plainly where they disagree.
 *
 * It only reads. It never promotes anything and never writes a pending row: a
 * diagnostics page that changes the thing it measures is worse than none.
 */
export default async function ReviewQueueAdminPage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");
  if (!(await isAdmin(userId))) notFound();

  const now = Date.now();
  const [entries, reviews, pending, subs, derived] = await Promise.all([
    entriesAfterSeq(userId, 0),
    reviewsAfterSeq(userId, 0),
    getPendingReview(userId),
    pushSubscriptionsForUser(userId),
    deriveQueue(userId, now),
  ]);

  const replayEntries = entries.map((e) => ({
    clientId: e.client_id,
    createdAt: new Date(e.created_at).getTime(),
  }));
  const result = replay(
    replayEntries,
    reviews.map((r) => ({
      entryClientId: r.entry_client_id,
      appearanceIndex: r.appearance_index,
      rating: r.rating,
      ratedAt: new Date(r.created_at).getTime(),
    })),
  );

  const lastNotifiedAt = pending?.last_notified_at
    ? new Date(pending.last_notified_at).getTime()
    : null;
  const unlock = unlocksAt(result, lastNotifiedAt);
  const head = nextDue(replayEntries, result);
  const lessonFor = (clientId: string | null | undefined) =>
    entries.find((e) => e.client_id === clientId)?.lesson ?? null;

  // The announcement and the derivation are two independent answers to the
  // same question. Agreement is the healthy state; a mismatch is the single
  // most useful fact this page can report.
  const announced = pending?.entry_client_id ?? null;
  const derivedId = head?.clientId ?? null;
  const mismatch = announced !== null && derivedId !== null && announced !== derivedId;

  // The promoter is what moves the schedule when the phone is off, so its
  // cadence is a ceiling on how often a review can appear. Read from
  // vercel.json rather than restated here, so this cannot drift from reality.
  const schedule =
    cron.crons.find((c) => c.path === "/api/cron/promote")?.schedule ?? "not scheduled";
  const runsHourly = describeCron(schedule).startsWith("every hour");

  const candidates = replayEntries
    .map((entry) => ({ entry, state: result.entries.get(entry.clientId) }))
    .filter(
      (c): c is { entry: (typeof replayEntries)[number]; state: NonNullable<typeof c.state> } =>
        c.state !== undefined && !c.state.retired,
    )
    .sort(
      (a, b) => a.state.dueAtCount - b.state.dueAtCount || a.entry.createdAt - b.entry.createdAt,
    )
    .slice(0, 12);

  const retiredCount = Array.from(result.entries.values()).filter((s) => s.retired).length;

  return (
    <>
      <PageHeader
        title="Review queue"
        description="What the schedule is doing right now, and why. Read-only."
      />

      {mismatch ? (
        <p className="diag-banner">
          The phone announced <code>{announced}</code>, but the log derives{" "}
          <code>{derivedId}</code>. The announcement wins on the website, because the phone may
          hold ratings that have not synced yet. If this persists after a sync, the phone is
          sitting on a stale queue head.
        </p>
      ) : null}

      {!runsHourly ? (
        <p className="diag-banner">
          The promoter runs <code>{schedule}</code> — {describeCron(schedule)}. The ladder allows a
          review every {MIN_INTERVAL_MS / 3_600_000}h, so at this cadence at most one review is
          promoted per run whenever the phone is off, and the rest of the day stays silent no
          matter what is due. Vercel&rsquo;s Hobby plan caps crons at one run a day, which is the
          usual reason this is set the way it is.
        </p>
      ) : null}

      <Section title="Right now">
        <Row label="The website is showing">
          {derived.waiting
            ? "Waiting — the hour between reviews has not elapsed"
            : derived.entry
              ? `${derived.entry.lesson} (appearance ${derived.appearanceIndex})`
              : "Nothing due"}
        </Row>
        <Row label="Announced by the phone">
          {announced
            ? `${lessonFor(announced) ?? announced} (appearance ${pending?.appearance_index ?? "?"})`
            : "Nothing announced"}
        </Row>
        <Row label="Derived from the log">
          {head
            ? `${lessonFor(head.clientId) ?? head.clientId} (appearance ${head.appearanceIndex})`
            : "Nothing due"}
        </Row>
        <Row label="Do they agree?">{mismatch ? "No — see above" : "Yes"}</Row>
      </Section>

      <Section title="The two clocks">
        <Row label="Last rating">{stamp(result.lastRatedAt)}</Row>
        <Row label="Last reminder delivered">{stamp(lastNotifiedAt)}</Row>
        <Row label="Unlocks at">
          {unlock === null ? "Immediately — nothing has run yet" : stamp(unlock)}
        </Row>
        <Row label="Still to wait">
          {unlock !== null && unlock > now ? humanise(unlock - now) : "Nothing — unlocked"}
        </Row>
        <Row label="Pending row last written">
          {pending ? stamp(new Date(pending.updated_at).getTime()) : "No row yet"}
        </Row>
      </Section>

      <Section title="Delivery">
        <Row label="Push subscriptions">
          {subs.length === 0
            ? "None — no browser reminder can be delivered"
            : `${subs.length} registered`}
        </Row>
        <Row label="Promoter schedule">{`${schedule} UTC — ${describeCron(schedule)}`}</Row>
        <Row label="VAPID keys">
          {process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
            ? "Configured"
            : "Missing — every push will throw"}
        </Row>
      </Section>

      <Section title="The log">
        <Row label="Entries">{`${entries.length} (${retiredCount} retired)`}</Row>
        <Row label="Ratings">{String(reviews.length)}</Row>
        <Row label="Global counter">{String(result.globalCount)}</Row>
      </Section>

      <div className="text-section-heading">Queue order</div>
      <p className="text-description" style={{ margin: "var(--space-2) 0 var(--space-4)" }}>
        Lowest due position first, oldest first on a tie. An entry is due once its position is at
        or below the global counter ({result.globalCount}).
      </p>
      <div className="diag-table-scroll">
        <table className="diag-table">
          <thead>
            <tr>
              <th>Lesson</th>
              <th>Seen</th>
              <th>Due at</th>
              <th>Next gap</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {candidates.map(({ entry, state }) => (
              <tr key={entry.clientId}>
                <td>{lessonFor(entry.clientId) ?? entry.clientId}</td>
                <td>{state.appearances}</td>
                <td>{state.dueAtCount}</td>
                <td>{state.appearances >= 1 ? gapAfter(state.appearances) : "—"}</td>
                <td>
                  {state.dueAtCount <= result.globalCount
                    ? "Due"
                    : `In ${state.dueAtCount - result.globalCount}`}
                </td>
              </tr>
            ))}
            {candidates.length === 0 ? (
              <tr>
                <td colSpan={5}>Nothing in the queue.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <p className="text-description" style={{ marginTop: "var(--space-6)" }}>
        <Link href="/settings">Back to settings</Link>
      </p>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings-section">
      <div className="text-section-heading">{title}</div>
      <div className="settings-section-body">{children}</div>
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="settings-row">
      <div className="settings-row-text">
        <div className="text-body" style={{ fontWeight: 600 }}>
          {label}
        </div>
        <p className="text-description">{children}</p>
      </div>
    </div>
  );
}

function stamp(millis: number | null): string {
  if (!millis) return "Never";
  const date = new Date(millis);
  const delta = Date.now() - millis;
  const relative = delta >= 0 ? `${humanise(delta)} ago` : `in ${humanise(delta)}`;
  return `${date.toLocaleString("en-GB")} — ${relative}`;
}

function humanise(ms: number): string {
  const minutes = Math.round(Math.abs(ms) / 60_000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

function describeCron(schedule: string): string {
  const [minute, hour] = schedule.split(/\s+/);
  if (hour === "*") return "every hour";
  if (hour?.startsWith("*/")) return `every ${hour.slice(2)} hours`;
  if (/^\d+$/.test(hour ?? "") && /^\d+$/.test(minute ?? "")) {
    return `once a day, at ${hour.padStart(2, "0")}:${minute.padStart(2, "0")}`;
  }
  return schedule;
}

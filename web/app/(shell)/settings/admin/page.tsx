import { redirect } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { MonthBars } from "@/components/MonthBars";
import { rankByTrajectory, TrajectoryRow } from "@/components/ScoreTrajectories";
import { getCurrentUserId } from "@/lib/currentUser";
import {
  adminMonthly,
  adminTotals,
  getPendingReview,
  listEntries,
  listReviews,
  statusReports,
  timedHabits,
} from "@/lib/db";

export const dynamic = "force-dynamic";

const HOUR = 3_600_000;

/**
 * Two questions, in order: is anything broken, and how am I growing.
 *
 * The health half is honest about what it can see. The phone fires its own
 * notifications, so everything about them comes from the report the phone
 * sends on each sync; if that report is missing or old, that is itself the
 * warning.
 */
export default async function AdminPage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");

  const [totals, monthly, reports, pending, habits, entries, reviews] = await Promise.all([
    adminTotals(userId),
    adminMonthly(userId),
    statusReports(userId),
    getPendingReview(userId),
    timedHabits(userId),
    listEntries(userId),
    listReviews(userId),
  ]);

  const now = Date.now();
  const report = (source: string) => reports.find((r) => r.source === source);
  const phone = report("phone");
  const push = report("push");
  const cron = report("cron");
  const p = (phone?.payload ?? {}) as PhonePayload;
  const age = (at: string | number | null | undefined) => (at == null ? null : now - new Date(at).getTime());

  const warnings: string[] = [];
  if (!phone) {
    warnings.push("The phone has not reported yet. It starts once the new phone build is installed and syncs.");
  } else {
    if ((age(phone.reported_at) ?? 0) > 24 * HOUR) warnings.push(`The phone has not synced for ${ago(phone.reported_at)}.`);
    if (p.notificationsBlocked) warnings.push("Notifications are turned off on the phone.");
    if (p.exactAlarmsBlocked) warnings.push("Exact alarms are off on the phone, so reminders can arrive late.");
    if ((age(p.lastHeartbeatAt) ?? Infinity) > 3 * HOUR) {
      warnings.push(`The phone's hourly check last ran ${p.lastHeartbeatAt ? ago(p.lastHeartbeatAt) : "never"}.`);
    }
    if (pending?.entry_client_id && p.reviewShowing === false) {
      warnings.push("A lesson is waiting, but its notification is not showing on the phone.");
    }
  }
  if (pending?.entry_client_id && (age(pending.last_notified_at) ?? 0) > 12 * HOUR) {
    warnings.push(`A lesson has been waiting since ${ago(pending.last_notified_at)}.`);
  }
  if (push?.payload.lastError) warnings.push(`The last web push failed: ${String(push.payload.lastError)}`);
  if (!cron) warnings.push("The daily cron has not reported yet.");
  else if ((age(cron.reported_at) ?? 0) > 26 * HOUR) warnings.push(`The daily cron last ran ${ago(cron.reported_at)}.`);

  const rated = rankByTrajectory(entries, reviews);

  return (
    <>
      <Link href="/settings" className="page-back">
        ← Settings
      </Link>
      <PageHeader title="Admin" description="Whether notifications are working, and your growth in numbers." />

      <section className="settings-section">
        <div className="text-section-heading">Notification health</div>
        {warnings.length === 0 ? (
          <p className="admin-ok">Everything looks fine.</p>
        ) : (
          <ul className="admin-warnings">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}

        <div className="settings-section-body">
          <Row label="Phone">
            {phone ? (
              <>
                Last synced {ago(phone.reported_at)}
                {p.appVersion ? ` · version ${p.appVersion}` : ""}
                <br />
                Notifications {p.notificationsBlocked ? "off" : "on"} · exact alarms{" "}
                {p.exactAlarmsBlocked ? "off" : "on"} · hourly check{" "}
                {p.lastHeartbeatAt ? ago(p.lastHeartbeatAt) : "never"}
              </>
            ) : (
              "No report yet."
            )}
          </Row>
          <Row label="Next review">
            {pending?.entry_client_id
              ? `Waiting now — written ${pending.written_on ?? "?"}, notified ${ago(pending.last_notified_at)}.`
              : p.nextReviewAt
                ? `Alarm set ${ago(p.nextReviewAt)}.`
                : "Nothing waiting."}
          </Row>
          <Row label="People reminder">{p.nextPersonReminderAt ? `Next ${ago(p.nextPersonReminderAt)}.` : "Unknown."}</Row>
          <Row label="Habit times">
            {p.nextHabitAt ? <span className="admin-habit">Next alarm {ago(p.nextHabitAt)}.</span> : null}
            {habits.length === 0
              ? "No habit has a time."
              : habits.map((h) => (
                  <span key={h.title + h.at_time} className="admin-habit">
                    {h.at_time} {h.title}
                  </span>
                ))}
          </Row>
          <Row label="Web push">
            {push
              ? `${String(push.payload.subscriptions ?? 0)} browser(s) · last send ${ago(push.reported_at)} · ${String(push.payload.sent ?? 0)} delivered`
              : "No web push sent yet."}
          </Row>
          <Row label="Daily cron">{cron ? `Last ran ${ago(cron.reported_at)}.` : "No run recorded yet."}</Row>
        </div>
      </section>

      <section className="settings-section">
        <div className="text-section-heading">Totals</div>
        <div className="admin-stats">
          <Stat label="Quotes kept" value={totals.entries} />
          <Stat label="Borrowed" value={totals.borrowed} />
          <Stat label="Part of you" value={totals.retired} />
          <Stat label="Reviews" value={totals.reviews} />
          <Stat label="Ideas tested" value={`${totals.ideas_tested}/${totals.ideas}`} />
          <Stat label="Idea tests" value={totals.idea_tests} />
          <Stat label="Books finished" value={`${totals.books_finished}/${totals.books}`} />
          <Stat label="Sections read" value={totals.sections_done} />
          <Stat label="Habit check-offs" value={totals.habit_checks} />
        </div>
      </section>

      <section className="settings-section">
        <div className="text-section-heading">Growth, last 12 months</div>
        <div className="admin-charts">
          <MonthBars title="Quotes written" rows={monthly.entries} />
          <MonthBars title="Reviews" rows={monthly.reviews} />
          <MonthBars
            title="Average review score (1–3)"
            rows={monthly.reviews}
            field="avg"
            max={3}
            format={(v) => v.toFixed(2)}
          />
          <MonthBars title="Became part of you" rows={monthly.retired} />
          <MonthBars title="Idea tests" rows={monthly.ideaTests} />
          <MonthBars title="Average idea score" rows={monthly.ideaTests} field="avg" max={10} format={(v) => v.toFixed(1)} />
          <MonthBars title="Book sections read" rows={monthly.sections} />
          <MonthBars title="Habit check-offs" rows={monthly.habits} />
        </div>
      </section>

      <section className="settings-section">
        <div className="text-section-heading">Every quote</div>
        <p className="text-description" style={{ marginTop: 4, marginBottom: "var(--space-4)" }}>
          1 means it still hits hard, 3 means it has become part of you. Stuck ones first.
        </p>
        {rated.length === 0 ? (
          <p className="text-description">Nothing rated yet.</p>
        ) : (
          rated.map(({ entry, average, ratings }) => (
            <TrajectoryRow key={entry.client_id} lesson={entry.quote} average={average} ratings={ratings} />
          ))
        )}
      </section>
    </>
  );
}

/** What the phone sends to /api/sync/status. Times are epoch millis. */
type PhonePayload = {
  appVersion?: string;
  notificationsBlocked?: boolean;
  exactAlarmsBlocked?: boolean;
  reviewShowing?: boolean;
  lastHeartbeatAt?: number | null;
  nextReviewAt?: number | null;
  nextPersonReminderAt?: number | null;
  nextHabitAt?: number | null;
};

/** "3 h ago" / "in 20 min" — relative, so the server never has to guess your timezone. */
function ago(at: string | number | null | undefined): string {
  if (at == null) return "never";
  const diff = Date.now() - new Date(at).getTime();
  const abs = Math.abs(diff);
  const text =
    abs < 60_000
      ? "moments"
      : abs < HOUR
        ? `${Math.round(abs / 60_000)} min`
        : abs < 48 * HOUR
          ? `${Math.round(abs / HOUR)} h`
          : `${Math.round(abs / (24 * HOUR))} days`;
  return diff >= 0 ? `${text} ago` : `in ${text}`;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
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

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="stat-tile">
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

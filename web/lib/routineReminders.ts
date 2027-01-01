import webpush from "web-push";
import { pushSubscriptionsForUser, removePushSubscriptionById } from "@/lib/db";
import { isDue, localClock, reminderText } from "@/lib/routines";
import { markRoutineReminded, routineProgress, routinesWithReminders } from "@/lib/routinesDb";

/**
 * One pass of the website's routine reminders: every routine whose time has
 * come in its own time zone, not yet reminded today and not done, sends one
 * browser push with the steps left. Run every 15 minutes by a scheduler
 * (see /api/cron/routines).
 */
export async function sendRoutineReminders(now = new Date()): Promise<{ sent: number; checked: number }> {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return { sent: 0, checked: 0 };
  webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? "mailto:anchor@example.com", publicKey, privateKey);

  const rows = await routinesWithReminders();
  const progress = new Map<string, Awaited<ReturnType<typeof routineProgress>>>();
  let sent = 0;
  for (const r of rows) {
    const { date, time } = localClock(now, r.tz);
    if (!r.remind_at || r.last_reminded_on === date || !isDue(r.remind_at, time)) continue;
    const key = `${r.user_id}|${date}`;
    if (!progress.has(key)) progress.set(key, await routineProgress(r.user_id, date));
    const p = progress.get(key)!.get(r.client_id);
    await markRoutineReminded(r.user_id, r.client_id, date);
    if (!p || p.total === 0 || p.done) continue;
    const payload = JSON.stringify({ title: r.name, body: reminderText(p.leftTitles), url: "/habits" });
    const subs = await pushSubscriptionsForUser(r.user_id);
    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload);
          sent++;
        } catch (err: unknown) {
          const code = (err as { statusCode?: number })?.statusCode;
          if (code === 404 || code === 410) await removePushSubscriptionById(sub.id);
        }
      }),
    );
  }
  return { sent, checked: rows.length };
}

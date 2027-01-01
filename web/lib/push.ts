import webpush from "web-push";
import { pushSubscriptionsForUser, recordStatus, removePushSubscriptionById } from "@/lib/db";
import { signedEntryPhotoUrl } from "@/lib/entryPhotoSign";

function configure() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT ?? "mailto:anchor@example.com";
  if (!publicKey || !privateKey) {
    throw new Error("VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY are not set");
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);
}

/**
 * Mirrors the phone app's review notification: no quote, just the date it was
 * written — and the lesson's photo when it has one, which cues the moment
 * without giving the words away. The image goes by a short-lived signed link
 * because the browser fetches it outside any page, without the session cookie.
 */
export async function notifyReviewReady(userId: number, writtenOn: string, photoPath?: string | null) {
  configure();
  const image = photoPath ? await signedEntryPhotoUrl(photoPath).catch(() => null) : null;
  const payload = JSON.stringify({
    title: "A lesson is ready",
    body: `Written ${writtenOn}. Open Anchor when you're ready to sit with it.`,
    url: "/review",
    ...(image ? { image } : {}),
  });

  const subs = await pushSubscriptionsForUser(userId);
  let sent = 0;
  let lastError: string | null = null;
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload,
        );
        sent++;
      } catch (err: any) {
        lastError = `${err?.statusCode ?? ""} ${err?.message ?? err}`.trim();
        // 404/410 means the browser subscription is gone — clean it up.
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          await removePushSubscriptionById(sub.id);
        }
      }
    }),
  );
  // Written down for the admin page, which otherwise cannot tell a push that
  // went out from one that silently failed.
  await recordStatus(userId, "push", { subscriptions: subs.length, sent, lastError });
}

/** A Jar goal got cheaper. Sent to the browsers you allowed; the phone hears of it on its next sync. */
export async function notifyPriceDrop(userId: number, title: string, body: string) {
  configure();
  const payload = JSON.stringify({ title, body, url: "/money#jar" });
  const subs = await pushSubscriptionsForUser(userId);
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload);
      } catch (err: any) {
        if (err?.statusCode === 404 || err?.statusCode === 410) await removePushSubscriptionById(sub.id);
      }
    }),
  );
}

/** The calendar's morning summary: today's planned hours in one line. Opens the calendar. */
export async function notifyMorningSummary(userId: number, title: string, body: string): Promise<number> {
  configure();
  const payload = JSON.stringify({ title, body, url: "/calendar" });
  const subs = await pushSubscriptionsForUser(userId);
  let sent = 0;
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload);
        sent++;
      } catch (err: any) {
        if (err?.statusCode === 404 || err?.statusCode === 410) await removePushSubscriptionById(sub.id);
      }
    }),
  );
  return sent;
}

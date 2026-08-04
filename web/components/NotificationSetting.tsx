"use client";

import { useEffect, useState } from "react";
import { Button } from "./Button";
import { BellIcon, BellOffIcon } from "./icons";

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

declare global {
  interface Navigator {
    brave?: { isBrave: () => Promise<boolean> };
  }
}

async function isBraveBrowser(): Promise<boolean> {
  try {
    return (await navigator.brave?.isBrave()) ?? false;
  } catch {
    return false;
  }
}

type Status = "unknown" | "unsupported" | "unconfigured" | "off" | "busy" | "on" | "error";

export function NotificationSetting({ vapidPublicKey }: { vapidPublicKey: string | undefined }) {
  const [status, setStatus] = useState<Status>("unknown");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setStatus("unsupported");
      return;
    }
    if (!vapidPublicKey) {
      setStatus("unconfigured");
      return;
    }
    navigator.serviceWorker
      .register("/sw.js")
      .then(async (reg) => {
        const existing = await reg.pushManager.getSubscription();
        setStatus(existing ? "on" : "off");
      })
      .catch(() => setStatus("error"));
  }, [vapidPublicKey]);

  async function enable() {
    if (!vapidPublicKey) return;
    setStatus("busy");
    setError(null);
    try {
      if (Notification.permission === "denied") {
        throw new Error("Notifications are blocked for this site in your browser settings.");
      }

      const applicationServerKey = urlBase64ToUint8Array(vapidPublicKey);
      // A valid P-256 VAPID public key decodes to exactly 65 bytes (0x04 prefix + 64-byte
      // point). If it doesn't, the key in VAPID_PUBLIC_KEY is truncated, re-wrapped, or
      // otherwise not the raw output of `npm run generate-vapid` — subscribe() will fail
      // with a generic browser-level "push service error" that gives no clue why.
      if (applicationServerKey.length !== 65) {
        throw new Error(
          "The site's VAPID public key looks malformed (wrong length) — check VAPID_PUBLIC_KEY in the deployment's environment variables.",
        );
      }

      const reg = await navigator.serviceWorker.ready;
      let sub;
      try {
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      } catch (subscribeError) {
        if (await isBraveBrowser()) {
          throw new Error(
            "Brave blocks Google's push service by default. Go to brave://settings/privacy, " +
              'enable "Use Google services for push messaging", restart Brave, then try again.',
          );
        }
        throw new Error(
          `The browser's push service rejected the request (${
            subscribeError instanceof Error ? subscribeError.message : "unknown error"
          }). This usually means VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY aren't a matching pair from "npm run generate-vapid", or aren't set at all in this deployment.`,
        );
      }

      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub),
      });
      if (!res.ok) throw new Error("The server didn't save the subscription.");
      setStatus("on");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't turn on notifications.");
      setStatus("error");
    }
  }

  async function disable() {
    setStatus("busy");
    setError(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/unsubscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
      setStatus("off");
    } catch {
      setError("Couldn't turn off notifications.");
      setStatus("error");
    }
  }

  const description =
    status === "unsupported"
      ? "This browser doesn't support push notifications."
      : status === "unconfigured"
        ? "Not available on this deployment yet."
        : status === "on"
          ? "You'll get a reminder here when a review is ready."
          : status === "error"
            ? (error ?? "Something went wrong.")
            : "Get a browser notification here too, mirroring the phone app.";

  return (
    <div className="settings-row">
      <div className="settings-row-icon">{status === "on" ? <BellIcon /> : <BellOffIcon />}</div>
      <div className="settings-row-text">
        <div className="text-body" style={{ fontWeight: 600 }}>
          Browser notifications
        </div>
        <p className="text-description">{description}</p>
      </div>
      {(status === "off" || status === "error") && vapidPublicKey && (
        <Button variant="secondary" onClick={enable}>
          Enable
        </Button>
      )}
      {status === "busy" && (
        <Button variant="secondary" disabled>
          Working…
        </Button>
      )}
      {status === "on" && (
        <Button variant="ghost" onClick={disable}>
          Turn off
        </Button>
      )}
    </div>
  );
}

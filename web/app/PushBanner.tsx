"use client";

import { useEffect, useState } from "react";

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

type Status = "unknown" | "unsupported" | "unconfigured" | "off" | "enabling" | "on" | "error";

export default function PushBanner({ vapidPublicKey }: { vapidPublicKey: string | undefined }) {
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
    setStatus("enabling");
    setError(null);
    try {
      if (Notification.permission === "denied") {
        throw new Error(
          "Notifications are blocked for this site in your browser settings.",
        );
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      });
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

  if (status === "unsupported" || status === "unconfigured" || status === "unknown" || status === "on") {
    return null;
  }

  return (
    <div className="banner">
      <span>
        {status === "error"
          ? error ?? "Couldn't turn on notifications."
          : "Get review reminders here too."}
      </span>
      <button onClick={enable} disabled={status === "enabling"}>
        {status === "enabling" ? "Enabling…" : status === "error" ? "Try again" : "Enable notifications"}
      </button>
    </div>
  );
}

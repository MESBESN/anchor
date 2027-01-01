"use client";

import { useEffect, useState } from "react";
import { DEFAULT_MORNING_MINUTE, formatMinute } from "@/lib/calendar";

/**
 * The calendar's morning summary: one notification a morning with today's
 * planned hours, at a time you choose, or none. Sent to the browsers that
 * allowed notifications above; the phone has its own switch.
 */
export function MorningSummarySetting() {
  const [enabled, setEnabled] = useState(true);
  const [minute, setMinute] = useState(DEFAULT_MORNING_MINUTE);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/calendar/morning", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => {
        if (s) {
          setEnabled(s.enabled);
          setMinute(s.minute);
        }
      })
      .finally(() => setReady(true));
  }, []);

  async function save(next: { enabled: boolean; minute: number }) {
    setEnabled(next.enabled);
    setMinute(next.minute);
    setError(null);
    const res = await fetch("/api/calendar/morning", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...next, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    }).catch(() => null);
    if (!res?.ok) setError("Could not save. Try again.");
  }

  return (
    <div className="settings-row settings-row-wrap">
      <div className="settings-row-text">
        <div className="text-body" style={{ fontWeight: 600 }}>
          Morning summary
        </div>
        <p className="text-description">
          {enabled ? `Today's plan from the calendar at ${formatMinute(minute)}. Nothing on a day with nothing planned.` : "Off."}
        </p>
        {error && <p className="field-error">{error}</p>}
      </div>
      {enabled && (
        <input
          type="time"
          className="money-input"
          style={{ width: "auto" }}
          aria-label="Morning summary time"
          disabled={!ready}
          value={formatMinute(minute)}
          onChange={(e) => {
            const [h, m] = e.target.value.split(":").map(Number);
            if (Number.isInteger(h) && Number.isInteger(m)) void save({ enabled, minute: h * 60 + m });
          }}
        />
      )}
      <div className="segmented" role="group" aria-label="Morning summary">
        <button type="button" className="segmented-option" disabled={!ready} aria-pressed={ready && enabled} onClick={() => void save({ enabled: true, minute })}>
          On
        </button>
        <button type="button" className="segmented-option" disabled={!ready} aria-pressed={ready && !enabled} onClick={() => void save({ enabled: false, minute })}>
          Off
        </button>
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "./Button";
import { uploadEntryPhoto } from "@/lib/photoResize";

/**
 * Asks for a lesson's photo. Skipping only hides it for now: the next time
 * the lesson comes up it asks again, until it has one.
 */
export function PhotoAsk({
  clientId,
  title = "This lesson has no photo yet",
  body = "Pick one that brings the moment back — a Pinterest save or one of your own.",
  onDone,
}: {
  clientId: string;
  title?: string;
  body?: string;
  onDone?: () => void;
}) {
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  if (hidden) return null;

  async function choose(file: File) {
    setBusy(true);
    setError(null);
    try {
      await uploadEntryPhoto(clientId, file);
      setHidden(true);
      onDone?.();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't attach that photo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="photo-ask">
      <div>
        <p className="photo-ask-title">{title}</p>
        <p className="text-description">{body}</p>
        {error && <p className="field-error">{error}</p>}
      </div>
      <div className="photo-ask-actions">
        <PhotoFileButton busy={busy} onFile={choose} />
        <Button variant="secondary" onClick={() => setHidden(true)} disabled={busy}>
          Not now
        </Button>
      </div>
    </div>
  );
}

export function PhotoFileButton({
  busy,
  onFile,
  label = "Choose a photo",
}: {
  busy?: boolean;
  onFile: (file: File) => void;
  label?: string;
}) {
  return (
    <label className="btn btn-primary" aria-disabled={busy}>
      {busy ? "Attaching…" : label}
      <input
        type="file"
        accept="image/*"
        hidden
        disabled={busy}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onFile(file);
        }}
      />
    </label>
  );
}

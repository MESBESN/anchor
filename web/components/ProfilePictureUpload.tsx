"use client";

import { useRef, useState } from "react";
import { Button } from "./Button";
import { ProfileIcon } from "./icons";

export function ProfilePictureUpload({ initialUrl }: { initialUrl: string | null }) {
  const [url, setUrl] = useState(initialUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function onFileChosen(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setBusy(true);
    setError(null);
    const form = new FormData();
    form.append("file", file);
    try {
      const res = await fetch("/api/profile/picture", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Upload failed.");
      setUrl(data.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/profile/picture", { method: "DELETE" });
      if (!res.ok) throw new Error("Couldn't remove the picture.");
      setUrl(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't remove the picture.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="settings-row">
      <div className="avatar" aria-hidden="true">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" className="avatar-image" />
        ) : (
          <ProfileIcon size={18} />
        )}
      </div>
      <div className="settings-row-text">
        <div className="text-body" style={{ fontWeight: 600 }}>
          Profile picture
        </div>
        <p className="text-description">{error ?? "JPEG, PNG, WebP, or GIF. Max 5MB."}</p>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        onChange={onFileChosen}
        className="sr-only"
        aria-label="Choose a profile picture"
      />
      <div style={{ display: "flex", gap: "var(--space-2)" }}>
        {url && (
          <Button variant="ghost" onClick={remove} disabled={busy}>
            Remove
          </Button>
        )}
        <Button variant="secondary" onClick={() => inputRef.current?.click()} disabled={busy}>
          {busy ? "Working…" : url ? "Change" : "Upload"}
        </Button>
      </div>
    </div>
  );
}

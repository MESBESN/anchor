"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "./Button";

/** Deleting the account, behind typing its email: the one action here that cannot be undone. */
export function DeleteAccount({ email }: { email: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: typed }),
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => null);
        setError(payload?.error ?? "Could not delete the account.");
        return;
      }
      router.push("/login?deleted=1");
    } catch {
      setError("Could not reach the server.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Button variant="danger-ghost" onClick={() => setOpen(true)}>
        Delete account
      </Button>
    );
  }

  return (
    <div className="settings-delete">
      <p className="text-description">
        This deletes your account and everything in it on the server: lessons, habits, money, people, goals and photos.
        It cannot be undone. Type <strong>{email}</strong> to confirm.
      </p>
      <input
        type="email"
        aria-label="Your email, to confirm"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        autoComplete="off"
      />
      {error && <p className="field-error">{error}</p>}
      <div className="settings-delete-actions">
        <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
          Cancel
        </Button>
        <Button variant="danger-ghost" onClick={remove} disabled={busy || typed.trim().toLowerCase() !== email.toLowerCase()}>
          {busy ? "Deleting…" : "Delete forever"}
        </Button>
      </div>
    </div>
  );
}

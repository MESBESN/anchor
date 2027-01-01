"use client";

import { useEffect, useState } from "react";
import { Button } from "./Button";

type KeySummary = { id: number; hint: string; label: string; last_used_at: string | null; created_at: string };

/**
 * Settings → Claude access: a personal key for Anchor's MCP server, so Claude
 * Code and the Claude app can read and add to Anchor. The key is shown once,
 * with the two things to paste; afterwards only its first characters are.
 */
export function ClaudeAccess() {
  const [keys, setKeys] = useState<KeySummary[] | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
    fetch("/api/claude-keys")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setKeys(d.keys))
      .catch(() => setError("Could not load your keys."));
  }, []);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/claude-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: "Claude" }),
      });
      if (!res.ok) throw new Error();
      const d = await res.json();
      setFresh(d.key);
      setKeys((k) => [d.summary, ...(k ?? [])]);
    } catch {
      setError("Could not create a key.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: number) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/claude-keys", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) throw new Error();
      setKeys((k) => (k ?? []).filter((key) => key.id !== id));
    } catch {
      setError("Could not revoke that key.");
    } finally {
      setBusy(false);
    }
  }

  const command = fresh
    ? `claude mcp add --transport http anchor ${origin}/api/mcp/mcp --header "Authorization: Bearer ${fresh}"`
    : "";
  const connector = fresh ? `${origin}/api/mcp/k/${fresh}/mcp` : "";

  return (
    <>
      <div className="settings-row settings-row-wrap">
        <div className="settings-row-text">
          <div className="text-body" style={{ fontWeight: 600 }}>
            Claude access
          </div>
          <p className="text-description">
            A personal key that lets Claude (Claude Code, and the Claude app by text or voice) read and add to your
            lessons, habits, money, calendar, notes and goals. It cannot delete anything.
          </p>
        </div>
        <Button variant="secondary" onClick={create} disabled={busy}>
          Create key
        </Button>
      </div>

      {fresh && (
        <div className="settings-row settings-row-wrap">
          <div className="claude-access-fresh">
            <p className="text-description">
              <strong>Copy these now.</strong> The key is shown only once; anyone with it can use your Anchor.
            </p>
            <CopyField label="Claude Code (run in a terminal)" value={command} />
            <CopyField label="Claude app → Settings → Connectors → Add custom connector → URL" value={connector} />
            <CopyField label="The key alone" value={fresh} />
            <div className="settings-delete-actions">
              <Button variant="ghost" onClick={() => setFresh(null)}>
                Done
              </Button>
            </div>
          </div>
        </div>
      )}

      {keys?.map((key) => (
        <div className="settings-row" key={key.id}>
          <div className="settings-row-text">
            <div className="text-body">
              <code>{key.hint}…</code> · {key.label}
            </div>
            <p className="text-description">
              Made {new Date(key.created_at).toLocaleDateString()} ·{" "}
              {key.last_used_at ? `last used ${new Date(key.last_used_at).toLocaleString()}` : "never used"}
            </p>
          </div>
          <Button variant="danger-ghost" onClick={() => revoke(key.id)} disabled={busy}>
            Revoke
          </Button>
        </div>
      ))}

      {error && (
        <div className="settings-row">
          <p className="field-error">{error}</p>
        </div>
      )}
    </>
  );
}

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Selecting the text by hand still works.
    }
  }
  return (
    <div className="claude-access-copy">
      <div className="text-description">{label}</div>
      <div className="claude-access-copy-row">
        <code className="claude-access-code">{value}</code>
        <Button variant="ghost" onClick={copy}>
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}

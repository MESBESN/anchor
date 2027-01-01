"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MoneyAccountRow, MoneyEntryRow } from "@/lib/db";
import { accountColor } from "@/lib/money";
import { AccountView } from "./AccountView";

const KIND_LABEL: Record<string, string> = { CASH: "Cash", BANK: "Bank account", CARD: "Credit card" };

/** Mixes a "#rrggbb" toward white (amount > 0) or black (amount < 0). */
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const target = amount > 0 ? 255 : 0;
  const mix = (c: number) => Math.round(c + (target - c) * Math.abs(amount));
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(mix);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/**
 * The plain colour card at the top of an account's page: one colour as a soft
 * gradient, the name and the kind. The dots are decoration only; no real card
 * details are ever asked for or shown.
 */
export function AccountCard({ name, kind, color }: { name: string; kind: string | null; color: string }) {
  return (
    <div
      className="account-card"
      style={{ background: `linear-gradient(135deg, ${shade(color, 0.28)} 0%, ${color} 48%, ${shade(color, -0.35)} 100%)` }}
      aria-hidden="true"
    >
      <div className="account-card-top">
        <span className="account-card-chip" />
        <span className="account-card-kind">{kind ? KIND_LABEL[kind] ?? kind : "Old account"}</span>
      </div>
      <span className="account-card-dots">•••• •••• •••• ••••</span>
      <span className="account-card-name">{name}</span>
    </div>
  );
}

type Page = { key: string; name: string; kind: string | null; color: string };

/**
 * Every account, one page each, side by side: swipe, scroll or use the arrow
 * keys to move between them. Each page is the account's own view (balance,
 * debt, kind, and what moved it) under its colour card. The address follows
 * the page, so a reload comes back to the same account.
 */
export function AccountsPager({
  pages: keys,
  startKey,
  accounts,
  entries,
  today,
  error,
  save,
  remove,
  onBack,
}: {
  /** Client ids, or bare names for money still noted against a removed account. */
  pages: { key: string; name: string; kind: string | null }[];
  startKey: string | null;
  accounts: MoneyAccountRow[];
  entries: MoneyEntryRow[];
  today: string;
  error: string | null;
  save: (body: Record<string, unknown>) => Promise<string | null>;
  remove: (op: string, undoOp: string, clientId: string, line: string) => Promise<void>;
  onBack: () => void;
}) {
  const pages: Page[] = keys.map((p) => {
    const account = accounts.find((a) => a.client_id === p.key);
    return { ...p, color: accountColor(account ?? { kind: p.kind ?? "BANK", color: null }) };
  });
  const startIndex = Math.max(0, pages.findIndex((p) => p.key === startKey));
  const [index, setIndex] = useState(startIndex);
  const track = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLDivElement | null)[]>([]);
  const frame = useRef(0);

  // Start on the page asked for, without an animation.
  useEffect(() => {
    const el = track.current;
    if (el) el.scrollLeft = startIndex * el.clientWidth;
    // Only on mount: later moves come from the scroll itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Each card leans and shrinks a little with its distance from the middle. */
  const paint = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const at = el.scrollLeft / Math.max(1, el.clientWidth);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    cards.current.forEach((card, i) => {
      if (!card) return;
      const d = Math.max(-1, Math.min(1, i - at));
      card.style.transform = reduce ? "" : `perspective(900px) rotateY(${d * -14}deg) scale(${1 - Math.abs(d) * 0.1})`;
      card.style.opacity = String(1 - Math.abs(d) * 0.45);
    });
    const next = Math.round(at);
    if (next !== index && pages[next]) {
      setIndex(next);
      history.replaceState(null, "", `#account=${encodeURIComponent(pages[next].key)}`);
    }
  }, [index, pages]);

  useEffect(() => {
    paint();
  }, [paint]);

  const onScroll = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(paint);
  };

  const go = useCallback(
    (i: number) => {
      const el = track.current;
      if (!el || i < 0 || i >= pages.length) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollTo({ left: i * el.clientWidth, behavior: reduce ? "auto" : "smooth" });
    },
    [pages.length],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (e.key === "ArrowRight") go(index + 1);
      else if (e.key === "ArrowLeft") go(index - 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, index]);

  return (
    <div className="money">
      <div className="money-total">
        <button type="button" className="money-link money-block" onClick={onBack}>
          ‹ All money
        </button>
        {pages.length > 1 && (
          <div className="money-row-actions">
            <button type="button" className="money-link" onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous account">
              ‹
            </button>
            <span className="text-meta">
              {index + 1} of {pages.length}
            </span>
            <button type="button" className="money-link" onClick={() => go(index + 1)} disabled={index === pages.length - 1} aria-label="Next account">
              ›
            </button>
          </div>
        )}
      </div>

      {pages.length === 0 ? (
        <p className="text-meta">No accounts yet. Add one under “Where it is”.</p>
      ) : (
        <>
          <div className="accounts-dots" role="tablist" aria-label="Accounts">
            {pages.map((p, i) => (
              <button
                key={p.key}
                type="button"
                role="tab"
                aria-selected={i === index}
                aria-label={p.name}
                className="accounts-dot"
                style={i === index ? { background: p.color } : undefined}
                onClick={() => go(i)}
              />
            ))}
          </div>
          <div ref={track} className="accounts-track" onScroll={onScroll}>
            {pages.map((p, i) => (
              <section key={p.key} className="accounts-page" aria-label={p.name} aria-hidden={i !== index}>
                <div
                  ref={(el) => {
                    cards.current[i] = el;
                  }}
                  className="account-card-wrap"
                >
                  <AccountCard name={p.name} kind={p.kind} color={p.color} />
                </div>
                {Math.abs(i - index) <= 1 && (
                  <AccountView
                    embedded
                    accountKey={p.key}
                    accounts={accounts}
                    entries={entries}
                    today={today}
                    error={i === index ? error : null}
                    save={save}
                    remove={remove}
                    onBack={onBack}
                  />
                )}
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

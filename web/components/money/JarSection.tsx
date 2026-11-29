"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/Button";
import { useBanner } from "@/components/Banner";
import type { MoneyEntryRow } from "@/lib/db";
import { formatMoney, minorToInput, parseMinor, weekLimit } from "@/lib/money";
import {
  closedWeeks,
  isClaimed,
  jarView,
  priceOf,
  shareOf,
  SLOTS,
  slotMargin,
  type GoalProgress,
  type GoalStatus,
  type JarGoal,
} from "@/lib/jar";
import { localDateString } from "@/lib/work";

type JarData = { goals: JarGoal[]; weeks: Record<string, number>; start: string | null };

const claimDay = (at: string) => localDateString(new Date(at));

/**
 * The Jar on the website: the same balance and path as the phone, read from
 * the same records. Each week that closes under its limit pours what is left
 * in; going over takes the difference out. Three goals, each a photo, unlock
 * one after another as the Jar fills.
 */
export function JarSection({
  entries,
  weeklyBudget,
  monthlyBudget,
  today,
}: {
  entries: MoneyEntryRow[];
  weeklyBudget: number;
  monthlyBudget: number;
  today: string;
}) {
  const [data, setData] = useState<JarData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ slot: number; goal: JarGoal | null } | null>(null);
  const [claiming, setClaiming] = useState<GoalProgress | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [party, setParty] = useState(0);
  const say = useBanner();
  const settled = useRef(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/jar", { cache: "no-store" });
      if (!res.ok) throw new Error(res.status === 401 ? "Sign in again." : "Could not load the Jar.");
      setData(await res.json());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the Jar.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const send = useCallback(
    async (body: Record<string, unknown>): Promise<string | null> => {
      try {
        const res = await fetch("/api/jar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if (!res.ok) return (await res.json().catch(() => null))?.error ?? "Could not save.";
        await load();
        return null;
      } catch {
        return "Could not reach the server.";
      }
    },
    [load],
  );

  // Writes down the limit of each week that closed since anyone last looked,
  // once, so changing the budget later never rewrites a week already counted.
  useEffect(() => {
    if (!data?.start || settled.current) return;
    settled.current = true;
    const missing = closedWeeks(data.start, today).filter((w) => data.weeks[w] === undefined);
    if (missing.length === 0) return;
    void send({ op: "settle", weeks: missing.map((w) => ({ weekStart: w, limitMinor: weekLimit(entries, weeklyBudget, monthlyBudget, w) })) });
  }, [data, today, entries, weeklyBudget, monthlyBudget, send]);

  const view = useMemo(() => {
    if (!data) return null;
    const live = data.goals.filter((g) => g.retired_at === null);
    const claimed = data.goals.filter(isClaimed).sort((a, b) => (b.claimed_at! < a.claimed_at! ? -1 : 1));
    return jarView({ entries, goals: live, claimed, limits: data.weeks, start: data.start, weekly: weeklyBudget, monthly: monthlyBudget, today, claimDay });
  }, [data, entries, weeklyBudget, monthlyBudget, today]);

  if (error && !data) return <p className="field-error">{error}</p>;
  if (!view || !data) return <p className="text-meta">Loading…</p>;

  const bySlot = new Map(view.path.map((p) => [p.goal.slot, p]));
  const week = view.week;
  const last = view.lastWeek;
  const used = Math.min(1, Math.max(0, week.spentWeek / Math.max(1, week.limit)));
  const kept = view.shelf.reduce((t, g) => t + slotMargin(g.slot), 0);

  const claim = async (progress: GoalProgress, reset: boolean) => {
    setClaiming(null);
    const failure = await send({ op: reset ? "claimAndReset" : "claim", clientId: progress.goal.client_id });
    if (failure) return setError(failure);
    setParty((n) => n + 1);
    const line = `Got the ${progress.goal.name} · ${formatMoney(progress.margin)} stays saved`;
    if (reset) say(line);
    else say(line, () => void send({ op: "unclaim", clientId: progress.goal.client_id }).then((f) => f && setError(f)));
  };

  return (
    <div className="money jar">
      {error && <p className="field-error">{error}</p>}
      {party > 0 && <Confetti key={party} />}

      <section className="money-card jar-card" aria-label="The Jar">
        <div className="jar-card-head">
          <span className="field-label">The Jar</span>
          {view.streak > 0 && (
            <span className="jar-streak" title={`${view.streak} weeks in a row under the limit`}>
              <FlameIcon /> {view.streak === 1 ? "1 week" : `${view.streak} weeks`}
            </span>
          )}
        </div>
        <p className="money-hero jar-balance">{formatMoney(view.balance)}</p>
        <p className={`text-meta${last && last.delta < 0 ? " money-over" : ""}`}>
          {!view.started
            ? "Add your first goal and the Jar starts counting this week."
            : last === null
              ? "The first week closes on Thursday night."
              : last.delta >= 0
                ? `Last week poured in +${formatMoney(last.delta)}.`
                : `Last week went over: −${formatMoney(-last.delta)} came out.`}
        </p>
        <div className="jar-week-head">
          <span className="text-meta">This week</span>
          <strong>
            {formatMoney(week.spentWeek)} of {formatMoney(week.limit)}
          </strong>
        </div>
        <div className="money-bar" role="img" aria-label={`${Math.round(used * 100)}% of this week's limit spent`}>
          <div className={`money-bar-fill jar-bar-fill${week.weekLeft < 0 ? " money-bar-over" : ""}`} style={{ width: `${used * 100}%` }} />
        </div>
        <p className={week.weekLeft >= 0 ? "jar-good" : "money-over"}>
          {week.weekLeft >= 0
            ? `Hold on until Thursday and +${formatMoney(week.weekLeft)} drops in.`
            : `Over by ${formatMoney(-week.weekLeft)}. That comes out of the Jar on Thursday night.`}
        </p>
      </section>

      {view.fastFoodWeek > 0 && (
        <section className="jar-fastfood" aria-label="Fast food this week">
          <span className="jar-fastfood-icon">
            <BurgerIcon />
          </span>
          <div>
            <span className="jar-fastfood-label">Fast food this week</span>
            <p className="jar-fastfood-amount">
              {formatMoney(view.fastFoodWeek)}
              {view.nextGoal && `, ${shareOf(view.fastFoodWeek, view.nextGoal)}% of your ${view.nextGoal.name}`}
            </p>
          </div>
        </section>
      )}

      <section className="jar-path-section" aria-label="Your three goals">
        <div className="jar-path-head">
          <h2 className="text-section-heading">Your three goals</h2>
          <span className="text-meta">stacked</span>
        </div>
        {form && (
          <GoalForm
            key={`${form.slot}-${form.goal?.client_id ?? "new"}`}
            slot={form.slot}
            goal={form.goal}
            stackedBefore={view.path.filter((p) => p.goal.slot < form.slot).reduce((t, p) => t + (p.status === "CLAIMED" ? p.margin : priceOf(p.goal) + p.margin), 0)}
            today={today}
            send={send}
            onDone={(line) => {
              setForm(null);
              if (line) say(line);
            }}
            onRemove={
              form.goal
                ? async () => {
                    const g = form.goal!;
                    setForm(null);
                    const failure = await send({ op: "deleteGoal", clientId: g.client_id });
                    if (failure) return setError(failure);
                    say(`Removed ${g.name}`, () => void send({ op: "restoreGoal", clientId: g.client_id }));
                  }
                : undefined
            }
          />
        )}
        <ol className="jar-path">
          {SLOTS.map((slot) => {
            const progress = bySlot.get(slot);
            const reached = slot > 1 && bySlot.get(slot - 1) !== undefined && bySlot.get(slot - 1)!.status !== "LOCKED";
            return (
              <li key={slot} className={`jar-step${slot > 1 ? " jar-step-linked" : ""}${reached ? " jar-step-reached" : ""}`}>
                {progress ? (
                  <GoalRow
                    progress={progress}
                    balance={view.balance}
                    onEdit={() => setForm({ slot, goal: progress.goal })}
                    onGet={() => setClaiming(progress)}
                  />
                ) : (
                  <button type="button" className="jar-empty" onClick={() => setForm({ slot, goal: null })} disabled={form !== null}>
                    <span className="jar-empty-node" aria-hidden="true">
                      <CameraIcon />
                    </span>
                    <span className="jar-goal-text">
                      <span className="jar-goal-slot">
                        GOAL {slot} · +{formatMoney(slotMargin(slot))}
                      </span>
                      <span className="jar-empty-title">Add a goal</span>
                      <span className="text-meta">A photo, a name, a price, a link</span>
                    </span>
                  </button>
                )}
              </li>
            );
          })}
        </ol>
        <div className="jar-actions">
          <Button variant="secondary" onClick={() => setConfirmReset(true)} disabled={view.path.length === 0}>
            New goals
          </Button>
        </div>
        <p className="text-meta">
          Each week that closes under its limit pours what is left into the Jar. Going over takes the difference out. A goal unlocks at its
          price plus a margin (+300, +500, +1.000 ₺), stacked on the ones before it. Claiming takes only the price: the margin stays saved.
        </p>
      </section>

      <section className="money-section" aria-label="Trophies">
        <div className="money-section-head">
          <h2 className="text-section-heading">
            <TrophyIcon /> Trophies
          </h2>
          {kept > 0 && <span className="jar-good">{formatMoney(kept)} kept from margins</span>}
        </div>
        {view.shelf.length === 0 ? (
          <p className="text-meta">What you claim lands here, with the margin it left saved.</p>
        ) : (
          <ul className="jar-shelf">
            {view.shelf.map((g) => (
              <li key={g.client_id} className="jar-trophy">
                <GoalPhoto goal={g} />
                <span className="jar-trophy-name">{g.name}</span>
                <span className="text-meta">
                  {formatMoney(g.claimed_price_minor ?? priceOf(g))} · {new Date(g.claimed_at!).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {claiming && <ClaimDialog progress={claiming} balance={view.balance} onClose={() => setClaiming(null)} onClaim={(reset) => void claim(claiming, reset)} />}

      {confirmReset && (
        <Dialog label="Pick three new goals?" onClose={() => setConfirmReset(false)}>
          <h2 className="jar-dialog-title">Pick three new goals?</h2>
          <p className="text-meta">
            Your goals leave the path. The Jar keeps its {formatMoney(view.balance)}, and anything you claimed stays on the trophy shelf.
          </p>
          <div className="jar-dialog-actions">
            <Button
              variant="primary"
              onClick={async () => {
                setConfirmReset(false);
                const failure = await send({ op: "reset" });
                if (failure) setError(failure);
                else say("Path cleared. Pick three new goals.");
              }}
            >
              Reset
            </Button>
            <Button variant="ghost" onClick={() => setConfirmReset(false)}>
              Cancel
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function GoalRow({ progress, balance, onEdit, onGet }: { progress: GoalProgress; balance: number; onEdit: () => void; onGet: () => void }) {
  const { goal, status } = progress;
  const node = <PhotoNode goal={goal} status={status} fraction={progress.fraction} />;
  return (
    <div className={`jar-goal jar-goal-${status.toLowerCase()}`}>
      {status === "CLAIMED" ? (
        node
      ) : (
        <button type="button" className="jar-node-button" onClick={onEdit} aria-label={`Edit ${goal.name}`}>
          {node}
        </button>
      )}
      <div className="jar-goal-text">
        <span className="jar-goal-slot">GOAL {goal.slot}</span>
        <span className="jar-goal-name">{goal.name}</span>
        <PriceLine goal={goal} />
        {status === "LOCKED" && (
          <>
            <strong className="jar-goal-progress">
              {Math.floor(progress.fraction * 100)}% · {formatMoney(progress.threshold - balance)} to go
            </strong>
            <span className="text-meta">Unlocks at {formatMoney(progress.threshold)}</span>
          </>
        )}
        {status === "UNLOCKED" && (
          <Button variant="primary" className="jar-get" onClick={onGet}>
            Get it
          </Button>
        )}
        {status === "CLAIMED" && <strong className="jar-good">Got it · {formatMoney(progress.margin)} kept</strong>}
      </div>
    </div>
  );
}

/** The price, with the one you typed struck through once the shop has dropped it. */
function PriceLine({ goal }: { goal: JarGoal }) {
  const dropped = goal.current_price_minor !== null && goal.current_price_minor < goal.price_minor;
  const checked = goal.price_checked_at ? new Date(goal.price_checked_at) : null;
  return (
    <span className="jar-price">
      {dropped && <s className="text-meta">{formatMoney(goal.price_minor)}</s>}{" "}
      <span className={dropped ? "jar-good" : "text-meta"}>
        {formatMoney(priceOf(goal))} + {formatMoney(slotMargin(goal.slot))}
      </span>
      {goal.link && (
        <>
          {" · "}
          <a className="money-link" href={goal.link} target="_blank" rel="noopener noreferrer">
            Shop ↗
          </a>
        </>
      )}
      {goal.link && !isClaimed(goal) && (
        <span className="jar-watch">
          {goal.price_error
            ? "Could not read the shop's price"
            : checked
              ? `Price checked ${checked.toLocaleDateString(undefined, { day: "numeric", month: "short" })}`
              : "Price watch starts tonight"}
        </span>
      )}
    </span>
  );
}

/**
 * A goal's photo in a ring that fills toward its threshold. Locked, the photo
 * is drained of colour; it comes back the moment the goal unlocks.
 */
function PhotoNode({ goal, status, fraction, size = 112 }: { goal: JarGoal; status: GoalStatus; fraction: number; size?: number }) {
  const stroke = 7;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span className={`jar-node jar-node-${status.toLowerCase()}`} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="jar-ring-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" />
        <circle
          className="jar-ring"
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - fraction)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <span className="jar-node-photo" style={{ inset: 10 }}>
        <GoalPhoto goal={goal} />
      </span>
      <span className="jar-badge" aria-label={status === "LOCKED" ? "Locked" : status === "UNLOCKED" ? "Unlocked" : "Got it"}>
        {status === "LOCKED" ? <LockIcon /> : status === "UNLOCKED" ? <UnlockIcon /> : <CheckMark />}
      </span>
    </span>
  );
}

function GoalPhoto({ goal }: { goal: Pick<JarGoal, "name" | "photo_url"> }) {
  return goal.photo_url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="jar-photo" src={goal.photo_url} alt={`Photo of ${goal.name}`} />
  ) : (
    <span className="jar-photo jar-photo-letter">{goal.name.slice(0, 1).toUpperCase()}</span>
  );
}

function GoalForm({
  slot,
  goal,
  stackedBefore,
  today,
  send,
  onDone,
  onRemove,
}: {
  slot: number;
  goal: JarGoal | null;
  stackedBefore: number;
  today: string;
  send: (body: Record<string, unknown>) => Promise<string | null>;
  onDone: (line?: string) => void;
  onRemove?: () => void;
}) {
  const [name, setName] = useState(goal?.name ?? "");
  const [price, setPrice] = useState(goal ? minorToInput(goal.price_minor) : "");
  const [link, setLink] = useState(goal?.link ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(goal?.photo_url ?? null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => () => void (preview?.startsWith("blob:") && URL.revokeObjectURL(preview)), [preview]);

  const priceMinor = parseMinor(price);
  const margin = slotMargin(slot);
  const ready = name.trim() !== "" && priceMinor !== null && preview !== null && !busy;

  const save = async () => {
    if (!ready) return;
    setBusy(true);
    setProblem(null);
    let photoUrl: string | undefined;
    if (file) {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/jar/photo", { method: "POST", body }).catch(() => null);
      const payload = await res?.json().catch(() => null);
      if (!res?.ok || !payload?.url) {
        setBusy(false);
        return setProblem(payload?.error ?? "Could not upload the photo.");
      }
      photoUrl = payload.url;
    }
    const failure = await send({
      op: "saveGoal",
      clientId: goal?.client_id ?? crypto.randomUUID(),
      slot,
      name,
      priceMinor,
      link: link.trim() || null,
      photoUrl,
      today,
    });
    setBusy(false);
    if (failure) return setProblem(failure);
    onDone(goal ? `Saved ${name.trim()}` : `Goal ${slot}: ${name.trim()}`);
  };

  return (
    <form
      className="money-card jar-form"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <span className="field-label">{goal ? `Goal ${slot}` : `New goal ${slot}`}</span>
      <label className={`jar-form-photo${preview ? " jar-form-photo-set" : ""}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {preview ? <img src={preview} alt="" /> : <CameraIcon />}
        <span>{preview ? "Change photo" : "Add a photo (required)"}</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          onChange={(e) => {
            const picked = e.target.files?.[0];
            if (!picked) return;
            setFile(picked);
            setPreview(URL.createObjectURL(picked));
          }}
        />
      </label>
      <label className="money-field">
        <span className="field-label">Name</span>
        <input className="money-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Wide-leg jeans" maxLength={120} />
      </label>
      <label className="money-field">
        <span className="field-label">Price</span>
        <input className="money-input" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="2800" />
      </label>
      <label className="money-field">
        <span className="field-label">Link (the price watcher reads it)</span>
        <input className="money-input" type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" />
      </label>
      <div className="jar-form-sum">
        <span>
          Margin <strong>+{formatMoney(margin)}</strong>
        </span>
        <span>
          Unlocks at <strong>{priceMinor !== null ? formatMoney(stackedBefore + priceMinor + margin) : "—"}</strong>
        </span>
      </div>
      {problem && <p className="field-error">{problem}</p>}
      <div className="money-actions">
        <Button type="submit" variant="primary" disabled={!ready}>
          {busy ? "Saving…" : "Save goal"}
        </Button>
        <Button type="button" variant="ghost" onClick={() => onDone()}>
          Cancel
        </Button>
        {onRemove && (
          <button type="button" className="money-link money-danger" onClick={onRemove}>
            Remove goal
          </button>
        )}
      </div>
    </form>
  );
}

function ClaimDialog({
  progress,
  balance,
  onClose,
  onClaim,
}: {
  progress: GoalProgress;
  balance: number;
  onClose: () => void;
  onClaim: (reset: boolean) => void;
}) {
  const { goal } = progress;
  return (
    <Dialog label={`Claim ${goal.name}`} onClose={onClose}>
      <PhotoNode goal={goal} status="UNLOCKED" fraction={1} size={120} />
      <h2 className="jar-dialog-title">You earned the {goal.name}!</h2>
      <p className="text-meta">
        {formatMoney(priceOf(goal))} comes out of the Jar, leaving {formatMoney(balance - priceOf(goal))}. Your {formatMoney(progress.margin)} margin
        stays saved.
      </p>
      <hr className="jar-rule" />
      <p className="jar-dialog-ask">Reset your milestones and pick three new goals?</p>
      <div className="jar-dialog-stack">
        <Button variant="primary" block onClick={() => onClaim(true)}>
          Get it &amp; reset
        </Button>
        <Button variant="secondary" block onClick={() => onClaim(false)}>
          Get it &amp; keep going
        </Button>
        <Button variant="ghost" block onClick={onClose}>
          Not yet
        </Button>
      </div>
    </Dialog>
  );
}

function Dialog({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // On <body>: the page's columns animate in with a transform, which would
  // otherwise trap a fixed overlay inside the column instead of the screen.
  return createPortal(
    <div className="jar-scrim" onClick={onClose}>
      <div className="jar-dialog" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** A short burst from the top of the page. Off under reduced motion (globals.css). */
export function Confetti() {
  const bits = useMemo(
    () =>
      Array.from({ length: 36 }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 250,
        drift: (Math.random() - 0.5) * 160,
        spin: Math.random() * 720 - 360,
        hue: ["var(--jar-gold)", "var(--color-accent)", "var(--jar-ember)", "var(--color-success)"][i % 4],
      })),
    [],
  );
  return createPortal(
    <div className="jar-confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <span
          key={i}
          style={
            {
              left: `${b.left}%`,
              background: b.hue,
              animationDelay: `${b.delay}ms`,
              "--drift": `${b.drift}px`,
              "--spin": `${b.spin}deg`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>,
    document.body,
  );
}

// ---- icons -------------------------------------------------------------------

const icon = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };

function LockIcon() {
  return (
    <svg {...icon}>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}
function UnlockIcon() {
  return (
    <svg {...icon}>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 7.5-2" />
    </svg>
  );
}
function CheckMark() {
  return (
    <svg {...icon} strokeWidth={3}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}
function CameraIcon() {
  return (
    <svg {...icon} width={30} height={30}>
      <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13.5" r="3.5" />
    </svg>
  );
}
function FlameIcon() {
  return (
    <svg {...icon} width={16} height={16}>
      <path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.2 1.2-3.6 2.4-4.6.3 1.6 1 2.6 2.1 2.9C11 9 11.4 6 12 3z" />
    </svg>
  );
}
function BurgerIcon() {
  return (
    <svg {...icon} width={22} height={22}>
      <path d="M4 10a8 5 0 0 1 16 0z" />
      <path d="M3 14h18" />
      <path d="M5 17h14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z" />
    </svg>
  );
}
function TrophyIcon() {
  return (
    <svg {...icon} width={20} height={20} className="jar-trophy-icon">
      <path d="M8 4h8v5a4 4 0 0 1-8 0z" />
      <path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4" />
      <path d="M12 13v4M9 20h6M10 17h4" />
    </svg>
  );
}

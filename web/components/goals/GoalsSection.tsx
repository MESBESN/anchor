"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { TargetIcon } from "@/components/icons";
import {
  ACTIVE_LIMIT,
  estimateChain,
  formatHours,
  type CategoryView,
  type NodeView,
  type RoadmapView,
} from "@/lib/roadmap";
import { localDateString } from "@/lib/work";

const formatDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

function Bar({ value, total }: { value: number; total: number }) {
  const pct = total > 0 ? Math.min(100, (value / total) * 100) : 0;
  return (
    <div className="roadmap-bar" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className="roadmap-bar-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

function Pace({ category }: { category: CategoryView }) {
  if (category.doneCount === category.nodeCount) return <span className="roadmap-pace roadmap-pace-ok">Finished</span>;
  if (category.passed) return <span className="roadmap-pace roadmap-pace-late">Deadline passed</span>;
  if (category.behindHours > 0.25) {
    return <span className="roadmap-pace roadmap-pace-late">Behind by {formatHours(category.behindHours)}</span>;
  }
  return <span className="roadmap-pace roadmap-pace-ok">On pace</span>;
}

type Act = (node: NodeView, action: "start" | "set-aside" | "done" | "undo") => void;

function StepRow({
  node,
  category,
  busy,
  act,
  canStart,
  showCategory,
}: {
  node: NodeView;
  category?: CategoryView;
  busy: boolean;
  act: Act;
  canStart: boolean;
  showCategory?: boolean;
}) {
  return (
    <li className={`roadmap-step roadmap-step-${node.state}`}>
      <span className="roadmap-step-mark" aria-hidden="true">
        {node.state === "done" ? "✓" : node.state === "active" ? "●" : node.state === "available" ? "○" : "·"}
      </span>
      <div className="roadmap-step-text">
        <span className="roadmap-step-title">
          {node.sourceUrl ? (
            <a href={node.sourceUrl} target="_blank" rel="noreferrer">
              {node.title}
            </a>
          ) : (
            node.title
          )}
        </span>
        <span className="roadmap-step-meta">
          {showCategory && category ? `${category.title} · ` : ""}
          {node.videoCount > 0 ? `${node.videoCount} videos · ` : ""}
          normally {formatHours(node.normalHours)} → you {formatHours(node.youHours)}
          {node.estimated ? " (partly estimated)" : ""}
          {node.realHours > 0 ? ` · timer ${formatHours(node.realHours)}` : ""}
          {node.state === "done" && node.doneOn ? ` · done ${formatDate(node.doneOn)}` : ""}
          {node.state === "locked" ? ` · waiting on ${node.waitingOn.join(", ")}` : ""}
        </span>
      </div>
      <div className="roadmap-step-actions">
        {node.state === "active" && (
          <>
            <Button variant="primary" disabled={busy} onClick={() => act(node, "done")}>
              Done
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => act(node, "set-aside")}>
              Set aside
            </Button>
          </>
        )}
        {node.state === "available" && (
          <>
            <Button disabled={busy || !canStart} onClick={() => act(node, "start")}>
              Start
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => act(node, "done")}>
              Done
            </Button>
          </>
        )}
        {node.state === "done" && (
          <Button variant="ghost" disabled={busy} onClick={() => act(node, "undo")}>
            Undo
          </Button>
        )}
      </div>
    </li>
  );
}

function Roadmap({ view, today, reload }: { view: RoadmapView; today: string; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [shiftDays, setShiftDays] = useState(7);

  const act: Act = async (node, action) => {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/roadmap/nodes/${encodeURIComponent(node.clientId)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, localDate: today }),
    });
    if (!res.ok) setError((await res.json().catch(() => null))?.error ?? "That did not save.");
    await reload();
    setBusy(false);
  };

  const shift = async () => {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/roadmap/${encodeURIComponent(view.clientId)}/shift`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ days: shiftDays, today }),
    });
    if (!res.ok) setError((await res.json().catch(() => null))?.error ?? "That did not save.");
    await reload();
    setBusy(false);
  };

  const categoryOf = new Map(view.categories.map((c) => [c.clientId, c]));
  const active = view.nodes.filter((n) => n.state === "active");
  const available = view.nodes.filter((n) => n.state === "available");
  const chain = estimateChain(view.normalHours, view.speedFactor, view.weeklyHours);
  const left = estimateChain((view.youHours - view.doneYouHours) * view.speedFactor, view.speedFactor, view.weeklyHours);
  const canStart = active.length < ACTIVE_LIMIT;

  return (
    <div className="roadmap">
      {error && <p className="book-error">{error}</p>}

      <section className="roadmap-summary">
        <h2 className="roadmap-title">{view.title}</h2>
        <p className="roadmap-chain">
          Normally <strong>{Math.round(chain.normalHours)} h</strong> → you{" "}
          <strong>{Math.round(chain.youHours)} h</strong> at ×{view.speedFactor}, which saves{" "}
          {Math.round(chain.savedHours)} h. At {view.weeklyHours} h a week that is {Math.round(chain.days)} days,{" "}
          {chain.weeks.toFixed(1)} weeks, {chain.months.toFixed(1)} months.
        </p>
        <Bar value={view.doneYouHours} total={view.youHours} />
        <p className="text-meta">
          {formatHours(view.doneYouHours)} of {formatHours(view.youHours)} done · {left.weeks.toFixed(1)} weeks left at{" "}
          {view.weeklyHours} h/week · speed planned ×{view.speedFactor}
          {view.measuredSpeed !== null ? `, measured ×${view.measuredSpeed.toFixed(1)}` : ", not measured yet"}
        </p>
      </section>

      <section className="roadmap-block">
        <p className="text-label">
          In progress · {active.length} of {ACTIVE_LIMIT}
        </p>
        {active.length === 0 ? (
          <p className="text-meta">Nothing picked up. Start any step below.</p>
        ) : (
          <ul className="roadmap-steps">
            {active.map((n) => (
              <StepRow key={n.clientId} node={n} category={categoryOf.get(n.categoryClientId)} busy={busy} act={act} canStart={canStart} showCategory />
            ))}
          </ul>
        )}
      </section>

      <section className="roadmap-block">
        <p className="text-label">Ready to start · {available.length}</p>
        <ul className="roadmap-steps">
          {available.map((n) => (
            <StepRow key={n.clientId} node={n} category={categoryOf.get(n.categoryClientId)} busy={busy} act={act} canStart={canStart} showCategory />
          ))}
        </ul>
      </section>

      <section className="roadmap-block">
        <p className="text-label">Categories</p>
        {view.categories.map((c) => {
          const members = view.nodes.filter(
            (n) => n.categoryClientId === c.clientId || n.alsoCategoryClientIds.includes(c.clientId),
          );
          const isOpen = open.has(c.clientId);
          return (
            <div key={c.clientId} className="roadmap-category">
              <button
                type="button"
                className="roadmap-category-head"
                aria-expanded={isOpen}
                onClick={() =>
                  setOpen((prev) => {
                    const next = new Set(prev);
                    if (next.has(c.clientId)) next.delete(c.clientId);
                    else next.add(c.clientId);
                    return next;
                  })
                }
              >
                <span className="roadmap-category-title">{c.title}</span>
                <span className="text-meta">
                  {c.doneCount}/{c.nodeCount} · {formatHours(c.doneYouHours)} of {formatHours(c.youHours)}
                </span>
              </button>
              <Bar value={c.doneYouHours} total={c.youHours} />
              <p className="roadmap-category-meta">
                <Pace category={c} /> · deadline {formatDate(c.deadline)}
                {c.deadline !== c.originalDeadline ? ` (was ${formatDate(c.originalDeadline)})` : ""}
                {c.daysLeft >= 0 ? ` · ${c.daysLeft} days left` : ""}
                {c.sourceUrl && (
                  <>
                    {" · "}
                    <a href={c.sourceUrl} target="_blank" rel="noreferrer">
                      playlists
                    </a>
                  </>
                )}
              </p>
              {isOpen && (
                <ul className="roadmap-steps">
                  {members.map((n) => (
                    <StepRow key={n.clientId} node={n} busy={busy} act={act} canStart={canStart} />
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </section>

      <section className="roadmap-block roadmap-shift">
        <p className="text-label">Fell behind?</p>
        <p className="text-meta">
          Move every deadline that has not passed by the same number of days. The original dates stay visible.
        </p>
        <div className="roadmap-shift-row">
          <input
            type="number"
            className="roadmap-shift-input"
            min={1}
            max={365}
            value={shiftDays}
            onChange={(e) => setShiftDays(Math.max(1, Math.min(365, Number(e.target.value) || 1)))}
            aria-label="Days to shift"
          />
          <span className="text-meta">days</span>
          <Button disabled={busy} onClick={shift}>
            Shift remaining deadlines
          </Button>
        </div>
      </section>
    </div>
  );
}

export function GoalsSection() {
  const [today] = useState(() => localDateString());
  const [roadmaps, setRoadmaps] = useState<RoadmapView[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/roadmap?today=${today}`, { cache: "no-store" });
    if (!res.ok) {
      setError("Could not load your goals.");
      return;
    }
    setRoadmaps((await res.json()).roadmaps);
  }, [today]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <p className="book-error">{error}</p>;
  if (roadmaps === null) return <p className="text-meta">Loading…</p>;
  if (roadmaps.length === 0) {
    return (
      <EmptyState
        icon={<TargetIcon size={22} />}
        title="No roadmap yet"
        body="Roadmaps are built ahead of time. Run npm run seed-roadmap -- --user <email> to load one."
      />
    );
  }

  return (
    <div className="roadmap-list">
      {roadmaps.map((view) => (
        <Roadmap key={view.clientId} view={view} today={today} reload={load} />
      ))}
    </div>
  );
}

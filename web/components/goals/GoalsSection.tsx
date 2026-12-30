"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { TargetIcon } from "@/components/icons";
import { LevelComplete, useLevelFinish } from "@/components/goals/LevelComplete";
import { LevelPath, LevelSummary } from "@/components/goals/LevelPath";
import { readChoice, storeChoice } from "@/components/goals/remember";
import { RoadmapMap } from "@/components/goals/RoadmapMap";
import {
  DueNext,
  dueText,
  formatDate,
  Pace,
  Progress,
  StepActions,
  StepLinks,
  StepNotes,
  Tag,
  type Act,
} from "@/components/goals/roadmapParts";
import { SegmentedControl } from "@/components/SegmentedControl";
import {
  ACTIVE_LIMIT,
  categoryMembers,
  dueNext,
  estimateChain,
  formatHours,
  stepEstimate,
  type CategoryView,
  type NodeView,
  type RoadmapLayout,
  type RoadmapView,
} from "@/lib/roadmap";
import { currentLevel } from "@/lib/roadmapLevels";
import { localDateString } from "@/lib/work";

function StepRow({
  node,
  speedFactor,
  category,
  busy,
  act,
  canStart,
  today,
  showCategory,
}: {
  node: NodeView;
  speedFactor: number;
  category?: CategoryView;
  busy: boolean;
  act: Act;
  canStart: boolean;
  today: string;
  showCategory?: boolean;
}) {
  const due = dueText(node, today);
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
          {node.bonus && <Tag>Bonus</Tag>}
        </span>
        <span className="roadmap-step-meta">
          {showCategory && category ? `${category.title} · ` : ""}
          {[
            node.videoCount > 0 && `${node.videoCount} videos`,
            node.youHours > 0 && `${stepEstimate(node, speedFactor)}${node.estimated ? " (partly estimated)" : ""}`,
            due,
            node.realHours > 0 && `timer ${formatHours(node.realHours)}`,
            node.state === "done" && node.doneOn && `done ${formatDate(node.doneOn)}`,
            node.state === "locked" && node.waitingOn.length > 0 && `waiting on ${node.waitingOn.join(", ")}`,
            node.state === "locked" && node.opensWith && `opens with ${node.opensWith}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
        <StepLinks node={node} />
        {(node.detail || node.doneWhen) && (
          <details className="roadmap-step-more">
            <summary>
              {node.detail && node.doneWhen ? "Why, and done when" : node.detail ? "Why" : "Done when"}
              <span className="sr-only">: {node.title}</span>
            </summary>
            <StepNotes node={node} />
          </details>
        )}
      </div>
      <StepActions node={node} busy={busy} act={act} canStart={canStart} />
    </li>
  );
}

function Roadmap({
  view,
  layout,
  today,
  reload,
}: {
  view: RoadmapView;
  layout: RoadmapLayout;
  today: string;
  reload: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [shiftDays, setShiftDays] = useState(7);
  const [levelId, setLevelId] = useState(() => currentLevel(view.levels)?.id ?? null);
  const finish = useLevelFinish(view.clientId, view.levels);

  // With levels, one is looked at at a time. A category that names none belongs
  // to the whole plan and is there in all of them.
  const level = view.levels.find((l) => l.id === levelId) ?? null;
  const categories = level ? view.categories.filter((c) => c.levelId === null || c.levelId === level.id) : view.categories;

  /** Out of the finish and into the level it opened. */
  const carryOn = () => {
    finish.dismiss();
    setLevelId(currentLevel(view.levels)?.id ?? null);
  };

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
  // By due date where there is one, and otherwise in the plan's own order.
  const byDue = (list: NodeView[]) => {
    const dated = dueNext(list);
    return [...dated, ...list.filter((n) => !dated.includes(n))];
  };
  const active = byDue(view.nodes.filter((n) => n.state === "active"));
  const shown = new Set(categories.map((c) => c.clientId));
  const here = view.nodes.filter((n) => [n.categoryClientId, ...n.alsoCategoryClientIds].some((id) => shown.has(id)));
  const available = byDue(here.filter((n) => n.state === "available"));
  const chain = estimateChain(view.normalHours, view.speedFactor, view.weeklyHours);
  const left = estimateChain((view.youHours - view.doneYouHours) * view.speedFactor, view.speedFactor, view.weeklyHours);
  const canStart = active.length < ACTIVE_LIMIT;

  return (
    <div className="roadmap">
      {/* The map shows its own, beside the button that failed. */}
      {error && layout === "list" && (
        <p className="book-error" role="alert">
          {error}
        </p>
      )}

      <section className="roadmap-summary">
        <h2 className="roadmap-title">{view.title}</h2>
        <p className="roadmap-chain">
          {view.speedFactor === 1 ? (
            <>
              <strong>{Math.round(chain.youHours)} h</strong> in all.
            </>
          ) : (
            <>
              Normally <strong>{Math.round(chain.normalHours)} h</strong> → you{" "}
              <strong>{Math.round(chain.youHours)} h</strong> at ×{view.speedFactor}, which saves{" "}
              {Math.round(chain.savedHours)} h.
            </>
          )}{" "}
          {/* Levels each have their own hours a week, so no one rate would be true. */}
          {level
            ? `${view.levels.length} levels.`
            : `At ${view.weeklyHours} h a week that is ${Math.round(chain.days)} days, ${chain.weeks.toFixed(1)} weeks, ${chain.months.toFixed(1)} months.`}
        </p>
        <Progress share={view.progress} />
        <p className="text-meta">
          {level ? `${view.doneCount} of ${view.nodeCount} steps · ` : ""}
          {formatHours(view.doneYouHours)} of {formatHours(view.youHours)} done
          {level ? "" : ` · ${left.weeks.toFixed(1)} weeks left at ${view.weeklyHours} h/week`}
          {view.extraHours > 0 ? ` · ${formatHours(view.extraHours)} extra time` : ""}
          {view.bonusCount > 0 ? ` · bonus ${view.bonusDoneCount} of ${view.bonusCount}` : ""}
          {view.speedFactor !== 1 ? ` · speed planned ×${view.speedFactor}` : ""}
          {view.measuredSpeed !== null
            ? `${view.speedFactor !== 1 ? "," : " · speed"} measured ×${view.measuredSpeed.toFixed(1)}`
            : view.speedFactor !== 1
              ? ", not measured yet"
              : ""}
        </p>
      </section>

      {level && (
        <>
          {finish.level && (
            <LevelComplete key={`${finish.level.id}:${finish.run}`} level={finish.level} onDismiss={carryOn} />
          )}
          <LevelPath levels={view.levels} selected={level.id} onSelect={setLevelId} />
          <LevelSummary
            view={view}
            level={level}
            today={today}
            showLevel={setLevelId}
            onReplay={() => finish.replay(level.id)}
          />
        </>
      )}

      <DueNext nodes={here} today={today} />

      {categories.length === 0 ? null : layout === "map" ? (
        <RoadmapMap
          view={view}
          level={level}
          categories={categories}
          showLevel={setLevelId}
          today={today}
          busy={busy}
          act={act}
          canStart={canStart}
          error={error}
          clearError={() => setError(null)}
        />
      ) : (
        <>
          <section className="roadmap-block">
            <p className="text-label">
              In progress · {active.length} of {ACTIVE_LIMIT}
            </p>
            {active.length === 0 ? (
              <p className="text-meta">Nothing picked up. Start any step below.</p>
            ) : (
              <ul className="roadmap-steps">
                {active.map((n) => (
                  <StepRow key={n.clientId} node={n} speedFactor={view.speedFactor} category={categoryOf.get(n.categoryClientId)} busy={busy} act={act} canStart={canStart} today={today} showCategory />
                ))}
              </ul>
            )}
          </section>

          <section className="roadmap-block">
            <p className="text-label">Ready to start · {available.length}</p>
            {available.length === 0 && (
              <p className="text-meta">{level?.state === "closed" ? "Nothing here until this level opens." : "Nothing new to start."}</p>
            )}
            <ul className="roadmap-steps">
              {available.map((n) => (
                <StepRow key={n.clientId} node={n} speedFactor={view.speedFactor} category={categoryOf.get(n.categoryClientId)} busy={busy} act={act} canStart={canStart} today={today} showCategory />
              ))}
            </ul>
          </section>

          <section className="roadmap-block">
            <p className="text-label">Categories</p>
            {categories.map((c) => {
              const members = categoryMembers(view, c.clientId);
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
                    <span className="roadmap-category-title">
                      {c.title}
                      {c.extraTime && <Tag>Extra time</Tag>}
                    </span>
                    <span className="text-meta">
                      {c.doneCount}/{c.nodeCount}
                      {c.youHours > 0 ? ` · ${formatHours(c.doneYouHours)} of ${formatHours(c.youHours)}` : ""}
                      {c.bonusCount > 0 ? ` · bonus ${c.bonusDoneCount}/${c.bonusCount}` : ""}
                    </span>
                  </button>
                  <Progress share={c.progress} />
                  <p className="roadmap-category-meta">
                    <Pace category={c} /> · deadline {formatDate(c.deadline)}
                    {c.deadline !== c.originalDeadline ? ` (was ${formatDate(c.originalDeadline)})` : ""}
                    {c.daysLeft >= 0 ? ` · ${c.daysLeft} days left` : ""}
                    {c.sourceUrl && (
                      <>
                        {" · "}
                        <a href={c.sourceUrl} target="_blank" rel="noreferrer">
                          {members.some((n) => n.videoCount > 0) ? "playlists" : "link"}
                        </a>
                      </>
                    )}
                  </p>
                  {isOpen && (
                    <ul className="roadmap-steps">
                      {members.map((n) => (
                        <StepRow key={n.clientId} node={n} speedFactor={view.speedFactor} busy={busy} act={act} canStart={canStart} today={today} />
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </section>
        </>
      )}

      <section className="roadmap-block roadmap-shift">
        <p className="text-label">Fell behind?</p>
        <p className="text-meta">
          Move every deadline that has not passed by the same number of days
          {level ? ", and the levels they belong to with them" : ""}. The original dates stay visible.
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

const SELECTED_KEY = "anchor-roadmap";
const layoutKey = (roadmapId: string) => `anchor-roadmap-layout:${roadmapId}`;

/** The layout picked for this roadmap, or the one its file asks for. */
function layoutOf(view: RoadmapView): RoadmapLayout {
  const stored = readChoice(layoutKey(view.clientId));
  return stored === "list" || stored === "map" ? stored : view.layout;
}

export function GoalsSection() {
  const [today] = useState(() => localDateString());
  const [roadmaps, setRoadmaps] = useState<RoadmapView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(() =>
    typeof window === "undefined" ? null : readChoice(SELECTED_KEY),
  );
  // Only what was picked since the page opened; layoutOf reads the rest.
  const [layouts, setLayouts] = useState<Record<string, RoadmapLayout>>({});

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

  const view = roadmaps.find((r) => r.clientId === selected) ?? roadmaps[0];
  const layout = layouts[view.clientId] ?? layoutOf(view);

  return (
    <div className="roadmap-list">
      <div className="roadmap-choices">
        {roadmaps.length > 1 && (
          <select
            className="roadmap-picker"
            aria-label="Roadmap"
            value={view.clientId}
            onChange={(e) => {
              setSelected(e.target.value);
              storeChoice(SELECTED_KEY, e.target.value);
            }}
          >
            {roadmaps.map((r) => (
              <option key={r.clientId} value={r.clientId}>
                {r.title}
              </option>
            ))}
          </select>
        )}
        <SegmentedControl
          label="Show as"
          options={[
            { value: "list", label: "List" },
            { value: "map", label: "Map" },
          ]}
          value={layout}
          onChange={(next) => {
            setLayouts((prev) => ({ ...prev, [view.clientId]: next }));
            storeChoice(layoutKey(view.clientId), next);
          }}
        />
      </div>
      <Roadmap key={view.clientId} view={view} layout={layout} today={today} reload={load} />
    </div>
  );
}

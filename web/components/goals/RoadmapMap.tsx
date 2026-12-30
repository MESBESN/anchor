"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button, IconButton } from "@/components/Button";
import { CloseIcon, LockIcon } from "@/components/icons";
import {
  countLine,
  dueText,
  formatDate,
  Pace,
  StepActions,
  StepLinks,
  StepNotes,
  Tag,
  type Act,
} from "@/components/goals/roadmapParts";
import {
  ACTIVE_LIMIT,
  categoryMembers,
  dueNext,
  formatHours,
  stepEstimate,
  type CategoryView,
  type NodeState,
  type NodeView,
  type RoadmapView,
} from "@/lib/roadmap";
import type { LevelView } from "@/lib/roadmapLevels";
import { firstOpenBranches, layoutMap, rootBoxId, stepBoxId, type MapBox } from "@/lib/roadmapMap";

const STATE_LABEL: Record<NodeState, string> = {
  done: "Done",
  active: "In progress",
  available: "Ready to start",
  locked: "Locked",
};

/** A shape for each state, so none of them rests on its colour. */
function Mark({ state }: { state: NodeState }) {
  return (
    <span className={`roadmap-map-mark roadmap-map-mark-${state}`} aria-hidden="true">
      {state === "done" ? "✓" : state === "active" ? "●" : state === "available" ? "○" : <LockIcon size={13} />}
    </span>
  );
}

const place = (box: MapBox | undefined) =>
  box ? { left: box.x, top: box.y, width: box.width } : { left: 0, top: 0, visibility: "hidden" as const };

/** Which box is picked. A shared step has one in each of its branches. */
type Selected = { branchId: string; nodeId: string };

/**
 * A roadmap as a mind map. lib/roadmapMap.ts decides where everything goes; the
 * browser is only asked how tall each box came out, before anything is painted.
 *
 * In the document it is a plain nested list of buttons, in reading order, so
 * Tab and a screen reader walk the plan the way the lines do.
 */
export function RoadmapMap({
  view,
  level,
  categories,
  showLevel,
  today,
  busy,
  act,
  canStart,
  error,
  clearError,
}: {
  view: RoadmapView;
  /** The level being looked at, which then takes the centre. */
  level: LevelView | null;
  /** The branches to draw: all of them, or the level's. */
  categories: CategoryView[];
  showLevel: (id: string) => void;
  today: string;
  busy: boolean;
  act: Act;
  canStart: boolean;
  error: string | null;
  clearError: () => void;
}) {
  const [open, setOpen] = useState<Set<string>>(() => new Set(firstOpenBranches(view)));
  const [selected, setSelected] = useState<Selected | null>(null);
  // What went wrong was about the step being left, not the one arrived at.
  const pick = (next: Selected | null) => {
    clearError();
    setSelected(next);
  };
  const [width, setWidth] = useState(0);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const canvasRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  // The branch just pressed and where it was on screen, so it can be kept
  // there: opening it moves it down to sit beside its steps.
  const anchorRef = useRef<{ id: string; top: number } | null>(null);

  const boxElement = useCallback(
    (id: string) => canvasRef.current?.querySelector<HTMLElement>(`[data-box="${CSS.escape(id)}"]`) ?? null,
    [],
  );

  const branches = useMemo(
    () =>
      categories.map((category) => ({
        category,
        steps: open.has(category.clientId) ? categoryMembers(view, category.clientId) : [],
      })),
    [view, categories, open],
  );

  const layout = useMemo(
    () =>
      layoutMap({
        width,
        branches: branches.map(({ category, steps }) => ({
          id: category.clientId,
          stepIds: steps.map((n) => stepBoxId(category.clientId, n.clientId)),
        })),
        heightOf: (id) => heights[id] ?? 0,
      }),
    [width, branches, heights],
  );
  const boxes = useMemo(
    () => new Map([layout.root, ...layout.branches, ...layout.steps].map((b) => [b.id, b])),
    [layout],
  );

  /** True when something had changed size, and a new layout is on its way. */
  const measure = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return false;
    const next: Record<string, number> = {};
    canvas.querySelectorAll<HTMLElement>("[data-box]").forEach((el) => {
      next[el.dataset.box!] = el.offsetHeight;
    });
    setWidth(canvas.clientWidth);
    const keys = Object.keys(next);
    const same = keys.length === Object.keys(heights).length && keys.every((k) => heights[k] === next[k]);
    if (!same) setHeights(next);
    return !same || canvas.clientWidth !== width;
  }, [heights, width]);

  // After every render, before it is painted. It settles in a pass or two:
  // widths come from the page and heights from widths, never the other way.
  useLayoutEffect(() => {
    if (measure()) return;
    const anchor = anchorRef.current;
    if (!anchor) return;
    anchorRef.current = null;
    const el = boxElement(anchor.id);
    if (el) window.scrollBy(0, el.getBoundingClientRect().top - anchor.top);
  });

  // What no render announces: the window changing width, a font arriving.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(canvas);
    canvas.querySelectorAll("[data-box]").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [measure, branches]);

  // A step picked in one level is put away when another is looked at.
  const gone = selected !== null && !categories.some((c) => c.clientId === selected.branchId);
  useEffect(() => {
    if (gone) setSelected(null);
  }, [gone]);
  const node = selected && !gone ? view.nodes.find((n) => n.clientId === selected.nodeId) : undefined;
  const selectedBox = selected && node ? stepBoxId(selected.branchId, selected.nodeId) : null;

  // The panel takes the focus so its contents are what is read out next, and
  // the step is brought clear of it.
  useEffect(() => {
    if (!selectedBox) return;
    const panel = panelRef.current;
    const el = boxElement(selectedBox);
    if (!panel || !el) return;
    panel.scrollTop = 0;
    panel.focus({ preventScroll: true });
    el.style.scrollMarginBottom = `${panel.offsetHeight + 24}px`;
    el.scrollIntoView({ block: "nearest" });
  }, [selectedBox, boxElement]);

  const toggle = (id: string) => {
    const el = boxElement(id);
    if (el) anchorRef.current = { id, top: el.getBoundingClientRect().top };
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    if (open.has(id) && selected?.branchId === id) pick(null);
  };

  const close = () => {
    if (selectedBox) boxElement(selectedBox)?.focus({ preventScroll: true });
    pick(null);
  };

  const goTo = (target: NodeView) => {
    const home = view.categories.find((c) => c.clientId === target.categoryClientId);
    if (home?.levelId) showLevel(home.levelId);
    setOpen((prev) => new Set(prev).add(target.categoryClientId));
    pick({ branchId: target.categoryClientId, nodeId: target.clientId });
  };

  // The button that was pressed is gone or changed once the act has landed, so
  // the focus goes back to the panel rather than to the top of the page.
  const actHere: Act = async (target, action) => {
    await act(target, action);
    panelRef.current?.focus({ preventScroll: true });
  };

  const title = level?.title ?? view.title;
  const shown = new Set(categories.map((c) => c.clientId));
  const nextDue = dueNext(
    view.nodes.filter((n) => [n.categoryClientId, ...n.alsoCategoryClientIds].some((id) => shown.has(id))),
  )[0]?.clientId;
  const openHere = categories.filter((c) => open.has(c.clientId)).length;

  return (
    <section className="roadmap-map" aria-label={`Map of ${title}`}>
      <div className="roadmap-map-bar">
        <ul className="roadmap-map-legend" aria-label="What the marks mean">
          {(["active", "available", "locked", "done"] as const).map((state) => (
            <li key={state}>
              <Mark state={state} /> {STATE_LABEL[state]}
              {state === "active" ? ` · ${view.activeCount} of ${ACTIVE_LIMIT}` : ""}
            </li>
          ))}
        </ul>
        <div className="roadmap-map-toggles">
          <Button
            variant="ghost"
            disabled={openHere === categories.length}
            onClick={() => setOpen((prev) => new Set([...prev, ...categories.map((c) => c.clientId)]))}
          >
            Open all
          </Button>
          <Button
            variant="ghost"
            disabled={openHere === 0}
            onClick={() => {
              setOpen((prev) => new Set([...prev].filter((id) => !categories.some((c) => c.clientId === id))));
              pick(null);
            }}
          >
            Close all
          </Button>
        </div>
      </div>

      <div ref={canvasRef} className={`roadmap-map-canvas roadmap-map-${layout.mode}`} style={{ height: layout.height }}>
        <svg className="roadmap-map-lines" width={layout.width} height={layout.height} aria-hidden="true">
          {layout.edges.map((edge) => (
            <path key={edge.id} d={edge.path} className={edge.id === selectedBox ? "is-selected" : undefined} />
          ))}
        </svg>

        <div data-box={rootBoxId} className="roadmap-map-root" style={place(boxes.get(rootBoxId))}>
          <span className="roadmap-map-root-title">{title}</span>
          <span className="roadmap-map-root-meta">
            {countLine(level ?? view)}
          </span>
        </div>

        <ul>
          {branches.map(({ category, steps }) => (
            <li key={category.clientId}>
              <Branch
                category={category}
                working={view.nodes.filter((n) => n.state === "active" && n.categoryClientId === category.clientId).length}
                open={open.has(category.clientId)}
                box={boxes.get(category.clientId)}
                onToggle={() => toggle(category.clientId)}
              />
              {steps.length > 0 && (
                <ul aria-label={category.title}>
                  {steps.map((n) => {
                    const id = stepBoxId(category.clientId, n.clientId);
                    return (
                      <li key={id}>
                        <button
                          type="button"
                          data-box={id}
                          className={`roadmap-map-step roadmap-map-step-${n.state}`}
                          style={place(boxes.get(id))}
                          aria-pressed={id === selectedBox}
                          onClick={() => pick({ branchId: category.clientId, nodeId: n.clientId })}
                        >
                          <Mark state={n.state} />
                          <span className="roadmap-map-step-title">
                            <span className="sr-only">{STATE_LABEL[n.state]}: </span>
                            {n.title}
                            {n.bonus && <Tag>Bonus</Tag>}
                            {dueText(n, today) && (
                              <span className={n.clientId === nextDue ? "roadmap-map-step-due is-next" : "roadmap-map-step-due"}>
                                {dueText(n, today)}
                              </span>
                            )}
                          </span>
                          {n.youHours > 0 && <span className="roadmap-map-step-hours">{formatHours(n.youHours)}</span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </div>

      {node ? (
        <StepPanel
          panelRef={panelRef}
          view={view}
          today={today}
          node={node}
          busy={busy}
          act={actHere}
          canStart={canStart}
          error={error}
          goTo={goTo}
          close={close}
        />
      ) : (
        <>
          {error && (
            <p className="book-error" role="alert">
              {error}
            </p>
          )}
          <p className="text-meta">Pick a step to see why it is there, what finishes it, and to start it.</p>
        </>
      )}
    </section>
  );
}

function Branch({
  category,
  working,
  open,
  box,
  onToggle,
}: {
  category: CategoryView;
  working: number;
  open: boolean;
  box: MapBox | undefined;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      data-box={category.clientId}
      className="roadmap-map-branch"
      style={place(box)}
      aria-expanded={open}
      onClick={onToggle}
    >
      <span className="roadmap-map-branch-head">
        <span className="roadmap-map-branch-title">
          {category.title}
          {category.extraTime && <Tag>Extra time</Tag>}
        </span>
        <span className="roadmap-map-branch-sign" aria-hidden="true">
          {open ? "−" : "+"}
        </span>
      </span>
      <span className="roadmap-bar" aria-hidden="true">
        <span className="roadmap-bar-fill" style={{ width: `${category.progress * 100}%` }} />
      </span>
      <span className="roadmap-map-branch-meta">
        {countLine(category)}
        {working > 0 ? ` · ${working} in progress` : ""}
      </span>
      <span className="roadmap-map-branch-meta">
        <span className="sr-only">Deadline </span>
        {formatDate(category.deadline)}
        {category.deadline !== category.originalDeadline ? ` (was ${formatDate(category.originalDeadline)})` : ""} ·{" "}
        <Pace category={category} />
      </span>
    </button>
  );
}

/**
 * The picked step. It sticks to the bottom of the window for as long as the map
 * is on it, so reading about a step never means leaving the place it is in.
 */
function StepPanel({
  panelRef,
  view,
  today,
  node,
  busy,
  act,
  canStart,
  error,
  goTo,
  close,
}: {
  panelRef: React.RefObject<HTMLElement>;
  view: RoadmapView;
  today: string;
  node: NodeView;
  busy: boolean;
  act: Act;
  canStart: boolean;
  error: string | null;
  goTo: (node: NodeView) => void;
  close: () => void;
}) {
  const category = view.categories.find((c) => c.clientId === node.categoryClientId);
  const due = dueText(node, today);
  const prereqs = node.prereqs.flatMap((id) => view.nodes.find((n) => n.clientId === id) ?? []);

  return (
    <section
      ref={panelRef}
      className="roadmap-map-panel"
      tabIndex={-1}
      aria-labelledby="roadmap-map-panel-state roadmap-map-panel-title"
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
    >
      <div className="roadmap-map-panel-head">
        <div className="roadmap-map-panel-text">
          <p className="roadmap-map-panel-state" id="roadmap-map-panel-state">
            <Mark state={node.state} /> {STATE_LABEL[node.state]}
          </p>
          <h3 className="roadmap-map-panel-title" id="roadmap-map-panel-title">
            {node.title}
            {node.bonus && <Tag>Bonus</Tag>}
          </h3>
          <p className="roadmap-step-meta">
            {category?.sourceUrl ? (
              <a href={category.sourceUrl} target="_blank" rel="noreferrer">
                {category.title}
              </a>
            ) : (
              category?.title
            )}
            {node.videoCount > 0 ? ` · ${node.videoCount} videos` : ""}
            {node.youHours > 0 ? ` · ${stepEstimate(node, view.speedFactor)}` : ""}
            {node.estimated ? " (partly estimated)" : ""}
            {due ? ` · ${due}` : ""}
            {node.realHours > 0 ? ` · timer ${formatHours(node.realHours)}` : ""}
            {node.state === "done" && node.doneOn ? ` · done ${formatDate(node.doneOn)}` : ""}
          </p>
        </div>
        <div className="roadmap-map-panel-act">
          <StepActions node={node} busy={busy} act={act} canStart={canStart} />
          {node.state === "available" && !canStart && (
            <span className="text-meta">{ACTIVE_LIMIT} steps are already in progress.</span>
          )}
          {node.opensWith && node.waitingOn.length === 0 && <span className="text-meta">Opens with {node.opensWith}.</span>}
          {node.sourceUrl && (
            <a className="roadmap-map-panel-link" href={node.sourceUrl} target="_blank" rel="noreferrer">
              Open link
            </a>
          )}
        </div>
        <IconButton label="Close step" className="roadmap-map-panel-close" icon={<CloseIcon />} onClick={close} />
      </div>

      {error && (
        <p className="book-error" role="alert">
          {error}
        </p>
      )}

      <div className="roadmap-map-panel-body">
        <StepNotes node={node} />
        <StepLinks node={node} />

        {prereqs.length > 0 && (
          <div className="roadmap-map-panel-after">
            <p className="text-label">Comes after</p>
            <ul className="roadmap-map-prereqs">
              {prereqs.map((p) => (
                <li key={p.clientId}>
                  <button type="button" onClick={() => goTo(p)}>
                    <Mark state={p.state} />
                    <span>
                      <span className="sr-only">{STATE_LABEL[p.state]}: </span>
                      {p.title}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

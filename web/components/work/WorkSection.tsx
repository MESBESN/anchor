"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { SegmentedControl } from "@/components/SegmentedControl";
import { DayNote } from "./DayNote";
import { GoalOutline, parentOf, type OutlineLine } from "./GoalOutline";
import { ProjectTree } from "./ProjectTree";
import { SigilText } from "./SigilText";
import type { ProjectRow, WorkGoalRow, WorkNoteRow } from "@/lib/db";
import {
  addDays,
  buildProjectViews,
  earliestVisibleDay,
  flattenTree,
  formatDayLong,
  formatWeekRange,
  forwardedLines,
  goalsForWeek,
  localDateString,
  noteFor,
  openLeaves,
  pruneToWeek,
  weekStart,
  type GoalNode,
  type ProjectView,
} from "@/lib/work";

/** One array, so a note with nothing to offer does not get a new one per render. */
const EMPTY_GOALS: GoalNode[] = [];

type WorkData = {
  today: string;
  projects: ProjectRow[];
  goals: WorkGoalRow[];
  notes: WorkNoteRow[];
};

type View = "week" | "day" | "projects";

type SaveState = "idle" | "saving" | "saved" | "failed";

/**
 * Work: the section that answers "what do I do when I sit down".
 *
 * Two tabs over one set of records — goals for the week, and the day you are
 * writing — so switching between them is a change of view, not a page load.
 * Both read the same in-memory copy, which is why clearing a goal from the
 * daily note is already true when you look at the weekly outline.
 *
 * Saving is explicit: one button, Ctrl+S, and a save on the way out of a day,
 * a week or a tab. What you type reaches nothing above the note until then,
 * which is what keeps typing free — and a save you pressed is one you know
 * happened, rather than a word in the corner you have to trust.
 */
export function WorkSection() {
  const [data, setData] = useState<WorkData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>("week");
  const [today] = useState(() => localDateString());
  const [friday, setFriday] = useState(() => weekStart(localDateString()));
  // Read by the outline handlers, which are made once and kept: without this
  // they would save into whichever week was on screen when they were built.
  const fridayRef = useRef(friday);
  fridayRef.current = friday;
  const [day, setDay] = useState(() => localDateString());
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [openProject, setOpenProject] = useState<string | null>(null);
  // Which project is asking twice before it goes. A second button rather than
  // a browser dialog: the page stays where it is and nothing is one stray
  // Enter away from deleted.
  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/work?date=${today}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load your work.");
      setData(await response.json());
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load your work.");
    }
  }, [today]);

  useEffect(() => {
    void load();
  }, [load]);

  const projects: ProjectView[] = useMemo(
    () => (data ? buildProjectViews({ projects: data.projects, goals: data.goals }) : []),
    [data],
  );
  const active = projects.filter((project) => !project.finished);

  // Which projects this week is about. A project earns its place by having a
  // goal placed in the week, or by being asked in — and asking one in is a
  // decision you make on purpose, not a list that shows up on its own.
  const [invited, setInvited] = useState<Set<string>>(new Set());
  useEffect(() => setInvited(new Set()), [friday]);

  const thisWeek = active.filter(
    (project) => goalsForWeek(project.goals, friday).size > 0 || invited.has(project.clientId),
  );
  const elsewhere = active.filter((project) => !thisWeek.includes(project));

  const dayProjects = active.filter(
    (project) => goalsForWeek(project.goals, weekStart(day)).size > 0,
  );

  const doneIds = useMemo(() => {
    const ids = new Set<string>();
    projects.forEach((project) =>
      flattenTree(project.goals).forEach((node) => {
        if (node.done) ids.add(node.clientId);
      }),
    );
    return ids;
  }, [projects]);

  // ---- saving ------------------------------------------------------------

  /**
   * Saving is a thing you do, not a thing that happens while you type.
   *
   * The autosave it replaces was correct and still cost something on every
   * keystroke — a state change at the top of the section, a debounce timer, a
   * request a beat after each pause — and none of that is worth carrying to
   * write a paragraph. What is typed now lives in refs, so a letter reaches
   * nothing above the note it was typed into: the section re-renders when the
   * work goes from saved to unsaved, and not again until it is saved.
   *
   * Nothing is silently dropped. Leaving the day, the week or the tab with
   * unsaved work saves it first, and the browser asks before a close that
   * would lose it.
   */
  const pendingNotes = useRef(new Map<string, { projectClientId: string | null; body: string }>());
  const pendingOutlines = useRef(
    new Map<string, { lines: OutlineLine[]; removed: string[]; week: string }>(),
  );
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const markDirty = useCallback(() => {
    if (dirtyRef.current) return;
    dirtyRef.current = true;
    setDirty(true);
  }, []);

  // The id a note is written under, minted once and kept, so a paragraph
  // written across several saves stays one row rather than one row per save.
  const noteIds = useRef(new Map<string, string>());
  const noteId = (key: string, existing: string | undefined): string => {
    const known = existing ?? noteIds.current.get(key);
    if (known) {
      noteIds.current.set(key, known);
      return known;
    }
    const minted = crypto.randomUUID();
    noteIds.current.set(key, minted);
    return minted;
  };

  const saveAll = useCallback(async (): Promise<boolean> => {
    const notes = [...pendingNotes.current.entries()];
    const outlines = [...pendingOutlines.current.entries()];
    if (notes.length === 0 && outlines.length === 0) return true;

    setSaveState("saving");
    try {
      for (const [key, note] of notes) {
        const noteDay = key.slice(0, 10);
        const existing = data ? noteFor(data.notes, note.projectClientId, noteDay) : null;
        const response = await fetch("/api/work/notes", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientId: noteId(key, existing?.client_id),
            projectClientId: note.projectClientId,
            localDate: noteDay,
            today,
            body: note.body,
          }),
        });
        if (!response.ok) throw new Error("save failed");
      }

      for (const [projectClientId, outline] of outlines) {
        const response = await fetch("/api/work/goals", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectClientId,
            week: outline.week,
            removed: outline.removed,
            goals: outline.lines.map((line, index) => ({
              clientId: line.clientId,
              parentClientId: parentOf(outline.lines, index),
              title: line.title,
              position: index,
              // A goal that already belongs to a week keeps it, or every save
              // re-stamps the outline with whichever week is on screen.
              weekStart: line.weekStart,
            })),
          }),
        });
        if (!response.ok) throw new Error("save failed");
      }

      pendingNotes.current.clear();
      pendingOutlines.current.clear();
      dirtyRef.current = false;
      setDirty(false);
      setSaveState("saved");
      await load();
      return true;
    } catch {
      setSaveState("failed");
      return false;
    }
  }, [data, load, today]);

  // Ctrl+S and Cmd+S. A save you have to reach for is a save you postpone,
  // and nobody typing into a page like this means Save Page As.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveAll();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [saveAll]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  /** Moving day, week or tab: what is written is kept, without being asked. */
  const go = (move: () => void) => {
    if (dirtyRef.current) void saveAll().then((ok) => ok && move());
    else move();
  };

  const draftKey = (dayValue: string, projectClientId: string | null) =>
    `${dayValue}:${projectClientId ?? ""}`;

  const bodyFor = (projectClientId: string | null): string => {
    const key = draftKey(day, projectClientId);
    const pending = pendingNotes.current.get(key);
    if (pending) return pending.body;
    return data ? (noteFor(data.notes, projectClientId, day)?.body ?? "") : "";
  };

  // Handlers are stable and write into refs: a keystroke sets no state above
  // the note it was typed into, which is the whole point of holding the text
  // down there.
  const noteHandlers = useRef(new Map<string, (body: string) => void>());
  const noteHandler = (projectClientId: string | null) => {
    const key = draftKey(day, projectClientId);
    const existing = noteHandlers.current.get(key);
    if (existing) return existing;
    const handler = (body: string) => {
      pendingNotes.current.set(key, { projectClientId, body });
      markDirty();
    };
    noteHandlers.current.set(key, handler);
    return handler;
  };

  const outlineHandlers = useRef(new Map<string, (l: OutlineLine[], r: string[]) => void>());
  const outlineHandler = (projectClientId: string) => {
    const existing = outlineHandlers.current.get(projectClientId);
    if (existing) return existing;
    const handler = (lines: OutlineLine[], removed: string[]) => {
      pendingOutlines.current.set(projectClientId, {
        lines: lines.filter((line) => line.title.trim()),
        removed,
        week: fridayRef.current,
      });
      markDirty();
    };
    outlineHandlers.current.set(projectClientId, handler);
    return handler;
  };

  const openGoalsByProject = useMemo(() => {
    const map = new Map<string, GoalNode[]>();
    projects.forEach((project) => map.set(project.clientId, openLeaves(project.goals)));
    return map;
  }, [projects]);

  const addProject = async () => {
    const name = window.prompt("What is the project called?")?.trim();
    if (!name) return;
    await fetch("/api/work/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId: crypto.randomUUID(), name }),
    });
    await load();
  };

  /**
   * Deleting a project and everything written under it. Finishing is the
   * ordinary end of one and is offered first; this exists for the project that
   * should never have been on the page, which until now could only be finished
   * and left sitting there.
   */
  const removeProject = async (clientId: string) => {
    await fetch("/api/work/projects", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId }),
    });
    setConfirmingDelete(null);
    await load();
  };

  const setFinished = async (clientId: string, finished: boolean) => {
    await fetch("/api/work/projects", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId, finished }),
    });
    await load();
  };

  if (error) return <p className="text-description">{error}</p>;
  if (!data) return <p className="text-description">Opening your work…</p>;

  const editable = day === today;
  const earliest = earliestVisibleDay(today);

  return (
    <div className="work">
      <div className="work-toolbar">
        <SegmentedControl
          label="Work"
          value={view}
          onChange={(next) => go(() => setView(next))}
          options={[
            { value: "week", label: "Weekly goals" },
            { value: "day", label: "Daily work" },
            { value: "projects", label: "Projects" },
          ]}
        />
        {/* One button, and a word that only says what is true. The page used
            to save itself and report it in the same corner; typing is quieter
            without a request behind every pause, and a save you pressed is a
            save you can trust happened. */}
        <div className="work-save-group">
          <span className={`work-save work-save-${dirty ? "dirty" : saveState}`} aria-live="polite">
            {dirty && saveState !== "saving" && "unsaved"}
            {saveState === "saving" && "saving"}
            {!dirty && saveState === "saved" && "saved"}
            {!dirty && saveState === "failed" && "not saved"}
          </span>
          <Button
            variant={dirty ? "primary" : "ghost"}
            disabled={!dirty || saveState === "saving"}
            onClick={() => void saveAll()}
          >
            Save
          </Button>
        </div>
      </div>

      {view === "week" && (
        <>
          <Stepper
            label={formatWeekRange(friday)}
            onBack={() => go(() => setFriday(addDays(friday, -7)))}
            onForward={() => go(() => setFriday(addDays(friday, 7)))}
            trailing={
              <a className="btn btn-ghost" href={`/api/work/export?week=${friday}&date=${today}`}>
                Export
              </a>
            }
          />

          {active.length === 0 && (
            <EmptyWork onAdd={addProject} message="No projects yet. One is enough to start." />
          )}

          {/* A project appears in a week because you put it there. Showing
              every project in every week made the same outline turn up
              wherever you looked, which is the opposite of a week meaning
              anything. */}
          {thisWeek.map((project) => (
            <section key={project.clientId} className="work-project">
              <header className="work-project-head">
                <h2 className="text-section-title">{project.name}</h2>
                <span className="work-count">
                  {project.doneLeafCount}/{project.leafCount}
                </span>
              </header>
              <GoalOutline
                key={`${project.clientId}:${friday}`}
                nodes={pruneToWeek(project.goals, friday)}
                doneIds={doneIds}
                friday={friday}
                emptyLabel="Write the first goal"
                onChange={outlineHandler(project.clientId)}
              />
            </section>
          ))}

          {elsewhere.length > 0 && (
            <div className="work-invite">
              <p className="work-hint">Not in this week:</p>
              <div className="work-invite-list">
                {elsewhere.map((project) => (
                  <Button
                    key={project.clientId}
                    variant="ghost"
                    onClick={() =>
                      setInvited((current) => new Set(current).add(project.clientId))
                    }
                  >
                    {project.name}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {view === "day" && (
        <>
          <Stepper
            label={formatDayLong(day)}
            onBack={day > earliest ? () => go(() => setDay(addDays(day, -1))) : undefined}
            onForward={day < today ? () => go(() => setDay(addDays(day, 1))) : undefined}
            trailing={
              day !== today ? (
                <Button variant="ghost" onClick={() => go(() => setDay(today))}>
                  Today
                </Button>
              ) : null
            }
          />

          {!editable && <p className="work-hint">This day is closed. Only today can be written.</p>}

          <GeneralNote body={bodyFor(null)} editable={editable} onChange={noteHandler(null)} />

          {/* Headers are drafted from the week the day belongs to, so the page
              only offers the projects you actually said this week was for. */}
          {dayProjects.map((project) => {
            const yesterday = data.notes.find(
              (n) =>
                (n.project_client_id ?? null) === project.clientId &&
                String(n.local_date).slice(0, 10) === addDays(day, -1),
            );
            const arriving = yesterday ? forwardedLines(yesterday.body) : [];

            return (
              <section key={project.clientId} className="work-project">
                <header className="work-project-head">
                  <h2 className="text-section-title">{project.name}</h2>
                  <span className="work-count">
                    {project.doneLeafCount}/{project.leafCount}
                  </span>
                </header>

                {arriving.length > 0 && (
                  <div className="work-arrivals">
                    <p className="work-arrivals-label">from yesterday</p>
                    <ul>
                      {arriving.map((line, index) => (
                        <li key={index}>{line}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <DayNote
                  body={bodyFor(project.clientId)}
                  editable={editable}
                  placeholder="What you did. # calls a goal, -> sends a line to tomorrow."
                  openGoals={openGoalsByProject.get(project.clientId) ?? EMPTY_GOALS}
                  onChange={noteHandler(project.clientId)}
                />
              </section>
            );
          })}

          {dayProjects.length === 0 &&
            (active.length === 0 ? (
              <EmptyWork onAdd={addProject} message="Projects become the headers on this page." />
            ) : (
              <p className="work-hint">
                No project is in this week yet. Put a goal in one and it becomes a header here.
              </p>
            ))}
        </>
      )}

      {view === "projects" && (
        <>
          <div className="work-toolbar">
            <p className="text-description">
              Kept until you finish them. Deleting one takes its goals and notes with it.
            </p>
            <Button variant="primary" onClick={addProject}>
              New project
            </Button>
          </div>

          {projects.map((project) => (
            <section key={project.clientId} className="work-project">
              <header className="work-project-head">
                <button
                  type="button"
                  className="work-project-toggle"
                  aria-expanded={openProject === project.clientId}
                  onClick={() =>
                    setOpenProject(openProject === project.clientId ? null : project.clientId)
                  }
                >
                  <h2 className="text-section-title">{project.name}</h2>
                </button>
                <span className="work-count">
                  {project.doneLeafCount}/{project.leafCount}
                </span>
                <Button variant="ghost" onClick={() => setFinished(project.clientId, !project.finished)}>
                  {project.finished ? "Reopen" : "Finish"}
                </Button>
                {confirmingDelete === project.clientId ? (
                  <>
                    <Button variant="danger-ghost" onClick={() => removeProject(project.clientId)}>
                      Delete for good
                    </Button>
                    <Button variant="ghost" onClick={() => setConfirmingDelete(null)}>
                      Keep it
                    </Button>
                  </>
                ) : (
                  <Button variant="ghost" onClick={() => setConfirmingDelete(project.clientId)}>
                    Delete
                  </Button>
                )}
              </header>

              {openProject === project.clientId && (
                <>
                  <ProjectTree nodes={project.goals} />
                  <a
                    className="btn btn-ghost"
                    href={`/api/work/export?scope=project&project=${project.clientId}&date=${today}`}
                  >
                    Export this project
                  </a>
                </>
              )}
            </section>
          ))}
        </>
      )}
    </div>
  );
}

function Stepper({
  label,
  onBack,
  onForward,
  trailing,
}: {
  label: string;
  onBack?: () => void;
  onForward?: () => void;
  trailing?: React.ReactNode;
}) {
  return (
    <div className="work-stepper">
      <Button variant="ghost" onClick={onBack} disabled={!onBack} aria-label="Back">
        ‹
      </Button>
      <span className="work-stepper-label">{label}</span>
      <Button variant="ghost" onClick={onForward} disabled={!onForward} aria-label="Forward">
        ›
      </Button>
      <span className="work-stepper-trailing">{trailing}</span>
    </div>
  );
}

/** Lines written before any project header. They belong to the day, not a project. */
function GeneralNote({
  body,
  editable,
  onChange,
}: {
  body: string;
  editable: boolean;
  onChange: (body: string) => void;
}) {
  if (!editable && !body.trim()) return null;
  return (
    <section className="work-project work-general">
      {editable ? (
        <DayNote
          body={body}
          editable
          placeholder="Anything that belongs to the day rather than a project."
          openGoals={[]}
          onChange={onChange}
        />
      ) : (
        <div className="day-note day-note-closed">
          <SigilText body={body} />
        </div>
      )}
    </section>
  );
}

function EmptyWork({ onAdd, message }: { onAdd: () => void; message: string }) {
  return (
    <div className="work-empty">
      <p className="text-description">{message}</p>
      <Button variant="primary" onClick={onAdd}>
        New project
      </Button>
    </div>
  );
}

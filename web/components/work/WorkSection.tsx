"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { SegmentedControl } from "@/components/SegmentedControl";
import { DayNote, callsAGoal } from "./DayNote";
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

const SAVE_DEBOUNCE_MS = 600;

/**
 * Work: the section that answers "what do I do when I sit down".
 *
 * Two tabs over one set of records — goals for the week, and the day you are
 * writing — so switching between them is a change of view, not a page load.
 * Both read the same in-memory copy, which is why clearing a goal from the
 * daily note is already true when you look at the weekly outline.
 *
 * Everything saves itself. There is no save button anywhere, and the only
 * report is one muted word: a spinner or a toast in a place you are typing is
 * an interruption dressed up as feedback.
 */
export function WorkSection() {
  const [data, setData] = useState<WorkData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>("week");
  const [today] = useState(() => localDateString());
  const [monday, setMonday] = useState(() => weekStart(localDateString()));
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
  useEffect(() => setInvited(new Set()), [monday]);

  const thisWeek = active.filter(
    (project) => goalsForWeek(project.goals, monday).size > 0 || invited.has(project.clientId),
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

  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  /**
   * Autosave, debounced per key.
   *
   * [reload] is off by default, and that is the difference between a page that
   * types and one that does not. Re-reading the whole section after every save
   * rebuilt every project tree and re-seeded every outline from the server
   * while the keyboard was still going, which turned each pause between words
   * into a stutter. The browser already holds what it just sent; it only needs
   * to ask again when the write could have changed something it cannot work
   * out for itself — a goal being cleared, most of all.
   */
  const save = useCallback(
    (key: string, run: () => Promise<Response>, reload = false) => {
      const existing = timers.current.get(key);
      if (existing) clearTimeout(existing);
      setSaveState((current) => (current === "saving" ? current : "saving"));
      timers.current.set(
        key,
        setTimeout(async () => {
          try {
            const response = await run();
            if (!response.ok) throw new Error("save failed");
            setSaveState("saved");
            if (reload) await load();
          } catch {
            setSaveState("failed");
          }
        }, SAVE_DEBOUNCE_MS),
      );
    },
    [load],
  );

  const saveOutline = useCallback(
    (projectClientId: string, lines: OutlineLine[], removed: string[]) => {
      save(`goals:${projectClientId}`, () =>
        fetch("/api/work/goals", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectClientId,
            week: monday,
            removed,
            goals: lines.map((line, index) => ({
              clientId: line.clientId,
              parentClientId: parentOf(lines, index),
              title: line.title,
              position: index,
              // A goal that already belongs to a week keeps it. Leaving this
              // off meant every save re-stamped the whole outline with
              // whichever week was on screen, so the same goals showed up in
              // every week at once.
              weekStart: line.weekStart,
            })),
          }),
        }),
        true,
      );
    },
    [monday, save],
  );

  // Local echo of what is being typed, so the textarea never waits on a fetch.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const draftKey = (projectClientId: string | null) => `${day}:${projectClientId ?? ""}`;

  const bodyFor = (projectClientId: string | null): string => {
    const key = draftKey(projectClientId);
    if (key in drafts) return drafts[key];
    return data ? (noteFor(data.notes, projectClientId, day)?.body ?? "") : "";
  };

  // The id a note is written under, minted once and kept. It used to be minted
  // per save and that was survivable only because the section re-read itself
  // afterwards and found the row; without that read, a fresh id per keystroke
  // would scatter one paragraph across a row per pause.
  const noteIds = useRef(new Map<string, string>());
  const noteId = (projectClientId: string | null, existing: string | undefined): string => {
    const key = draftKey(projectClientId);
    const known = existing ?? noteIds.current.get(key);
    if (known) {
      noteIds.current.set(key, known);
      return known;
    }
    const minted = crypto.randomUUID();
    noteIds.current.set(key, minted);
    return minted;
  };

  const saveNote = (projectClientId: string | null, body: string) => {
    setDrafts((current) => ({ ...current, [draftKey(projectClientId)]: body }));
    const existing = data ? noteFor(data.notes, projectClientId, day) : null;
    const clientId = noteId(projectClientId, existing?.client_id);
    save(
      `note:${draftKey(projectClientId)}`,
      () =>
        fetch("/api/work/notes", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientId,
            projectClientId,
            localDate: day,
            today,
            body,
          }),
        }),
      // Only a note that calls a goal changes something the browser cannot
      // work out for itself, so only that one is read back.
      callsAGoal(body),
    );
  };

  // The note is re-rendered on every keystroke, so its props have to hold
  // still: one stable handler per project, and the goal list it can offer
  // computed once per load rather than once per letter.
  const saveNoteRef = useRef(saveNote);
  saveNoteRef.current = saveNote;
  const noteHandlers = useRef(new Map<string, (body: string) => void>());
  const noteHandler = (projectClientId: string | null) => {
    const key = projectClientId ?? "";
    const existing = noteHandlers.current.get(key);
    if (existing) return existing;
    const handler = (body: string) => saveNoteRef.current(projectClientId, body);
    noteHandlers.current.set(key, handler);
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
          onChange={setView}
          options={[
            { value: "week", label: "Weekly goals" },
            { value: "day", label: "Daily work" },
            { value: "projects", label: "Projects" },
          ]}
        />
        <span className={`work-save work-save-${saveState}`} aria-live="polite">
          {saveState === "saving" && "saving"}
          {saveState === "saved" && "saved"}
          {saveState === "failed" && "not saved"}
        </span>
      </div>

      {view === "week" && (
        <>
          <Stepper
            label={formatWeekRange(monday)}
            onBack={() => setMonday(addDays(monday, -7))}
            onForward={() => setMonday(addDays(monday, 7))}
            trailing={
              <a className="btn btn-ghost" href={`/api/work/export?week=${monday}&date=${today}`}>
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
                key={`${project.clientId}:${monday}`}
                nodes={pruneToWeek(project.goals, monday)}
                doneIds={doneIds}
                emptyLabel="Write the first goal"
                onSave={(lines, removed) => saveOutline(project.clientId, lines, removed)}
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
            onBack={day > earliest ? () => setDay(addDays(day, -1)) : undefined}
            onForward={day < today ? () => setDay(addDays(day, 1)) : undefined}
            trailing={
              day !== today ? (
                <Button variant="ghost" onClick={() => setDay(today)}>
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

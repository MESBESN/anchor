import { Button } from "@/components/Button";
import { LockIcon } from "@/components/icons";
import { countLine, formatDate, Progress } from "@/components/goals/roadmapParts";
import { formatHours, type RoadmapView } from "@/lib/roadmap";
import type { LevelState, LevelView } from "@/lib/roadmapLevels";

const STATE_LABEL: Record<LevelState, string> = {
  closed: "Closed",
  upcoming: "Ahead",
  current: "Now",
  "content-done": "Steps done",
  complete: "Complete",
  open: "Still open",
  over: "Over",
  direction: "Direction",
};

export const levelDates = (level: LevelView) =>
  level.endDate ? `${formatDate(level.startDate)} – ${formatDate(level.endDate)}` : `From ${formatDate(level.startDate)}`;

/** Every level at once, in order, and which one is being looked at. */
export function LevelPath({
  levels,
  selected,
  onSelect,
}: {
  levels: LevelView[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  return (
    <nav className="level-path" aria-label="Levels">
      {/* Side by side reads as a path up to four; after that it runs down. */}
      <ol className={levels.length <= 4 ? "level-path-row" : undefined}>
        {levels.map((level, i) => (
          <li key={level.id} className={`level-stop level-stop-${level.state}`}>
            <span className="level-stop-mark" aria-hidden="true">
              {level.state === "complete" ? "✓" : level.state === "direction" ? (
                "→"
              ) : level.state === "closed" ? (
                <LockIcon size={14} />
              ) : (
                i + 1
              )}
            </span>
            <button
              type="button"
              className="level-stop-card"
              aria-pressed={level.id === selected}
              onClick={() => onSelect(level.id)}
            >
              <span className="level-stop-state">{STATE_LABEL[level.state]}</span>
              <span className="level-stop-title">{level.title}</span>
              <span className="level-stop-meta">{levelDates(level)}</span>
              {level.nodeCount + level.bonusCount > 0 && <span className="level-stop-meta">{countLine(level)}</span>}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Where a level stands, in a sentence. A level that ran over has not failed. */
function standing(level: LevelView, next: LevelView | undefined, today: string): string | null {
  const steps = `${level.left.length} ${level.left.length === 1 ? "step" : "steps"}`;
  const opens = next && next.endDate ? `, and ${next.title} opens` : "";
  switch (level.state) {
    case "closed":
      return null;
    case "upcoming":
      return `Begins on ${formatDate(level.startDate)}. It is already open, so any unlocked step can be started.`;
    case "current":
      if (level.nodeCount === 0) return `Nothing here has to be done. It ends once ${formatDate(level.endDate!)} is over.`;
      return level.endDate === today
        ? `Today is its last day, with ${steps} left.`
        : `${steps} left before ${formatDate(level.endDate!)} is over.`;
    case "content-done":
      return `Everything that had to be done is done. The level is complete once ${formatDate(level.endDate!)} is over${opens}.`;
    case "complete":
      return "Everything that had to be done is done, and its time is over.";
    case "open":
      return `Its dates have gone by and ${steps} ${level.left.length === 1 ? "is" : "are"} still open. Once ${
        level.left.length === 1 ? "it is" : "they are"
      } done the level is complete${opens}.`;
    case "over":
      return "Its dates have gone by.";
    case "direction":
      return level.direction ? null : "A direction rather than a plan: no steps and no end date.";
  }
}

/** What stands between here and a closed level, step by step. */
function InTheWay({
  view,
  level,
  today,
  showLevel,
}: {
  view: RoadmapView;
  level: LevelView;
  today: string;
  showLevel: (id: string) => void;
}) {
  const before = view.levels.filter((l) => level.waitingOn.includes(l.id));
  return (
    <div className="level-waiting">
      <p>
        Closed until {before.map((l) => l.title).join(" and ")} {before.length === 1 ? "is" : "are"} complete.
      </p>
      {before.map((l) => (
        <div key={l.id}>
          <p className="level-waiting-head">
            <button type="button" className="level-waiting-go" onClick={() => showLevel(l.id)}>
              {l.title}
            </button>
            <span className="text-meta">
              {l.endDate! >= today ? `runs until ${formatDate(l.endDate!)}` : "its dates have gone by"}
              {l.left.length > 0 ? `, ${l.left.length} still to do:` : ", and its steps are done"}
            </span>
          </p>
          {l.left.length > 0 && (
            <ul>
              {l.left.map((id) => (
                <li key={id}>{view.nodes.find((n) => n.clientId === id)?.title}</li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}

/** The level being looked at. */
export function LevelSummary({
  view,
  level,
  today,
  showLevel,
  onReplay,
}: {
  view: RoadmapView;
  level: LevelView;
  today: string;
  showLevel: (id: string) => void;
  onReplay: () => void;
}) {
  const moved = level.startDate !== level.originalStartDate || level.endDate !== level.originalEndDate;
  const sentence = standing(level, view.levels[view.levels.indexOf(level) + 1], today);
  return (
    <section className="level-summary" aria-label={level.title}>
      <div className="level-summary-head">
        <h3 className="level-summary-title">{level.title}</h3>
        {level.state === "complete" && (
          <Button variant="ghost" onClick={onReplay}>
            Replay the finish
          </Button>
        )}
      </div>
      {level.theme && <p className="level-summary-theme">{level.theme}</p>}
      {/* Exactly as written: every space and line break of it. */}
      {level.motto && (
        <blockquote className="level-motto">
          <p className="level-motto-line">{level.motto}</p>
          {level.mottoText && <p className="level-motto-text">{level.mottoText}</p>}
        </blockquote>
      )}
      {level.direction && <p className="level-summary-direction">{level.direction}</p>}
      {level.nodeCount > 0 && <Progress share={level.doneCount / level.nodeCount} />}
      {sentence && <p>{sentence}</p>}
      {level.state === "closed" && <InTheWay view={view} level={level} today={today} showLevel={showLevel} />}
      <p className="text-meta">
        {levelDates(level)}
        {moved && level.originalEndDate
          ? ` (was ${formatDate(level.originalStartDate)} – ${formatDate(level.originalEndDate)})`
          : moved
            ? ` (was from ${formatDate(level.originalStartDate)})`
            : ""}
        {level.weeklyHours !== null ? ` · ${level.weeklyHours} h/week` : ""}
        {level.nodeCount + level.bonusCount > 0 ? ` · ${countLine(level)}` : ""}
        {level.youHours > 0 ? ` · ${formatHours(level.doneYouHours)} of ${formatHours(level.youHours)}` : ""}
        {level.extraHours > 0 ? ` · ${formatHours(level.extraHours)} extra time` : ""}
      </p>
    </section>
  );
}

import { Button } from "@/components/Button";
import { Bar, formatDate } from "@/components/goals/roadmapParts";
import { formatHours } from "@/lib/roadmap";
import type { LevelState, LevelView } from "@/lib/roadmapLevels";

const STATE_LABEL: Record<LevelState, string> = {
  upcoming: "Ahead",
  current: "Now",
  "content-done": "Every step done",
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
              {level.state === "complete" ? "✓" : level.state === "direction" ? "→" : i + 1}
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
              {level.nodeCount > 0 && (
                <span className="level-stop-meta">
                  {level.doneCount} of {level.nodeCount} steps
                </span>
              )}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Where a level stands, in a sentence. A level that ran over has not failed. */
function standing(level: LevelView, today: string): string | null {
  const left = level.nodeCount - level.doneCount;
  const steps = `${left} ${left === 1 ? "step" : "steps"}`;
  switch (level.state) {
    case "upcoming":
      return level.nodeCount > 0
        ? `Begins on ${formatDate(level.startDate)}. Any unlocked step can be started before then.`
        : `Begins on ${formatDate(level.startDate)}. Its steps are not written yet.`;
    case "current":
      if (level.nodeCount === 0) return "Its steps are not written yet.";
      return level.endDate === today ? `Today is its last day, with ${steps} left.` : `${steps} left before ${formatDate(level.endDate!)} is over.`;
    case "content-done":
      return `Every step is done. The level is complete once ${formatDate(level.endDate!)} is over.`;
    case "complete":
      return "Every step is done and its time is over.";
    case "open":
      return `Its dates have gone by and ${steps} ${left === 1 ? "is" : "are"} still open. Finish them whenever you can, and the level completes then.`;
    case "over":
      return "Its dates have gone by.";
    case "direction":
      return level.direction ? null : "A direction rather than a plan: no steps and no end date.";
  }
}

/** The level being looked at. */
export function LevelSummary({ level, today, onReplay }: { level: LevelView; today: string; onReplay: () => void }) {
  const moved = level.startDate !== level.originalStartDate || level.endDate !== level.originalEndDate;
  const sentence = standing(level, today);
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
      {level.direction && <p className="level-summary-direction">{level.direction}</p>}
      {level.nodeCount > 0 && <Bar value={level.doneCount} total={level.nodeCount} />}
      {sentence && <p>{sentence}</p>}
      <p className="text-meta">
        {levelDates(level)}
        {moved && level.originalEndDate
          ? ` (was ${formatDate(level.originalStartDate)} – ${formatDate(level.originalEndDate)})`
          : moved
            ? ` (was from ${formatDate(level.originalStartDate)})`
            : ""}
        {level.weeklyHours !== null ? ` · ${level.weeklyHours} h/week` : ""}
        {level.nodeCount > 0 ? ` · ${formatHours(level.doneYouHours)} of ${formatHours(level.youHours)} done` : ""}
      </p>
    </section>
  );
}

import type { GoalCriterionRow, GoalStarredRow, GoalStepRow } from "@/lib/db";

// The rules Goals is made of, all of them derived and none of them stored.
//
// The ladder itself is content: fifty steps in seven groups, in
// content/goals/catalog.mjs. What the database holds is only what you have
// done against it, so everything below reads rows and answers a question --
// which group is open, how many steps are underway, whether this one has
// passed. No status is written anywhere, which is what makes it impossible
// for the status and the record to drift apart.
//
// Everything here is pure so the browser and the route handlers can both run
// it, and so the rules can be asserted directly by check-goals.

/** How many steps may be underway at once, across every open group. */
export const ACTIVE_LIMIT = 4;

export type StepSpec = {
  number: number;
  title: string;
  course?: string;
  done?: boolean;
  trains?: string[];
  material?: { text: string; note: string }[];
  materialNote?: string;
  approach?: string[];
  drills?: { cadence: "daily" | "weekly"; text: string }[];
  proof?: string[];
};

export type GroupSpec = {
  key: string;
  title: string;
  blurb: string;
  from: number;
  to: number;
};

export type GoalSpec = {
  slug: string;
  title: string;
  subtitle?: string;
  groups: GroupSpec[];
  steps: StepSpec[];
};

/**
 * The ladder off a goal row.
 *
 * It is seeded from content/goals as one document, so this is a read rather
 * than a query. A goal whose ladder has not been seeded yet answers with an
 * empty one instead of throwing: an account created before the seed ran
 * should show a goal with no steps, not a page that will not render.
 */
export function ladderFrom(row: {
  slug: string;
  title: string;
  subtitle: string | null;
  ladder: unknown;
}): GoalSpec {
  const doc = (row.ladder ?? {}) as { groups?: GroupSpec[]; steps?: StepSpec[] };
  return {
    slug: row.slug,
    title: row.title,
    subtitle: row.subtitle ?? undefined,
    groups: doc.groups ?? [],
    steps: doc.steps ?? [],
  };
}

// ---- a step's state ------------------------------------------------------

export type StepState = "done" | "active" | "passed" | "open" | "locked";

export type StepView = StepSpec & {
  state: StepState;
  /** Which of its proof criteria are met, by position in the authored list. */
  met: Set<number>;
  authored: boolean;
};

export type GroupView = GroupSpec & {
  steps: StepView[];
  passed: number;
  total: number;
  open: boolean;
};

/**
 * Whether a group can be entered.
 *
 * Groups unlock in order and steps inside them do not: any step in an open
 * group can be started, in any order. That split is the whole shape of the
 * section. Order between groups is real — you cannot do measure theory before
 * analysis — and order inside one is mostly an accident of which semester a
 * course happens to fall in.
 *
 * A group opens when every step in the one before it is done or passed. The
 * first group has nothing before it, so it is always open.
 */
export function groupIsOpen(groups: GroupView[], index: number): boolean {
  if (index === 0) return true;
  const before = groups[index - 1];
  return before.steps.every((step) => step.state === "done" || step.state === "passed");
}

export function stepStateOf(params: {
  spec: StepSpec;
  row: GoalStepRow | undefined;
  groupOpen: boolean;
}): StepState {
  // A step the ladder ships as already behind you. The Base is thirteen of
  // these: the ground is shown rather than hidden, because a quarter of the
  // road already walked is further than it feels.
  if (params.spec.done) return "done";
  if (params.row?.passed_at) return "passed";
  if (params.row?.placed) return "done";
  if (params.row?.started_at) return "active";
  return params.groupOpen ? "open" : "locked";
}

export function buildGoalView(params: {
  spec: GoalSpec;
  steps: GoalStepRow[];
  criteria: GoalCriterionRow[];
}): GroupView[] {
  const rows = new Map(params.steps.map((row) => [row.step_number, row]));
  const met = new Map<number, Set<number>>();
  for (const row of params.criteria) {
    const set = met.get(row.step_number) ?? new Set<number>();
    set.add(row.criterion_index);
    met.set(row.step_number, set);
  }

  const groups: GroupView[] = params.spec.groups.map((group) => ({
    ...group,
    steps: [],
    passed: 0,
    total: 0,
    open: false,
  }));

  // Two passes, because whether a step is locked depends on the group before
  // it being finished, and that cannot be known while still filling it in.
  groups.forEach((group, index) => {
    const specs = params.spec.steps.filter(
      (step) => step.number >= group.from && step.number <= group.to,
    );
    group.open = index === 0 || groups[index - 1].steps.every(
      (step) => step.state === "done" || step.state === "passed",
    );
    group.steps = specs.map((spec) => ({
      ...spec,
      state: stepStateOf({ spec, row: rows.get(spec.number), groupOpen: group.open }),
      met: met.get(spec.number) ?? new Set<number>(),
      authored: spec.trains !== undefined,
    }));
    group.total = group.steps.length;
    group.passed = group.steps.filter(
      (step) => step.state === "done" || step.state === "passed",
    ).length;
  });

  return groups;
}

export function activeSteps(groups: GroupView[]): StepView[] {
  return groups.flatMap((group) => group.steps).filter((step) => step.state === "active");
}

/**
 * Why a step cannot be started, or null when it can.
 *
 * The cap is not about difficulty. Four steps is already twelve recurring
 * drills, and a practice nobody does is worse than no practice: the list stops
 * meaning anything the moment it stops being true.
 */
export function blockedReason(groups: GroupView[], step: StepView): string | null {
  if (step.state !== "open") return null;
  const group = groups.find((g) => g.steps.some((s) => s.number === step.number));
  if (group && !group.open) return "This group has not opened yet.";
  if (activeSteps(groups).length >= ACTIVE_LIMIT) {
    return `Four steps at once is the limit. Finish one first.`;
  }
  return null;
}

/**
 * Whether every proof criterion is met, which is the only way a step passes.
 *
 * There is no override anywhere. A step with an unmet criterion stays open
 * however long it has been worked, because the criteria *are* the definition
 * of the step -- an escape hatch would quietly turn them into a suggestion.
 */
export function proofComplete(step: StepView): boolean {
  const total = step.proof?.length ?? 0;
  if (total === 0) return false;
  return step.met.size >= total;
}

// ---- placement -----------------------------------------------------------

/**
 * Where you stand when a goal begins.
 *
 * You walk the ladder and tick what is already true; the first unticked step
 * is where you are. Nothing clever happens here, and deliberately so — a
 * placement test would have to be authored per goal and would only ever be an
 * indirect way of asking the same question.
 *
 * The ticks are recorded as `placed` rather than `passed`, because a step you
 * claimed was never proved to anybody, including you.
 */
export function placementFrontier(groups: GroupView[]): StepView | null {
  const all = groups.flatMap((group) => group.steps);
  return all.find((step) => step.state !== "done" && step.state !== "passed") ?? null;
}

// ---- the starred set -----------------------------------------------------

/**
 * The problems that come back this week.
 *
 * Everything still standing, oldest star first. There is no spacing ladder
 * here and no ration: a starred problem is one you could not do, the list is
 * as long as your honesty made it, and shortening it artificially would be
 * choosing not to look.
 *
 * A star clears only when you produce the proof cold. Trying and failing again
 * counts an attempt and leaves it starred, which is what makes the count worth
 * reading — three attempts is the most useful sentence in the section.
 */
export function starredForWeek(starred: GoalStarredRow[]): GoalStarredRow[] {
  return starred
    .filter((row) => row.cleared_at === null && row.deleted_at === null)
    .sort((a, b) => {
      const left = a.last_tried_on ? String(a.last_tried_on).slice(0, 10) : "";
      const right = b.last_tried_on ? String(b.last_tried_on).slice(0, 10) : "";
      return left.localeCompare(right) || Number(a.seq) - Number(b.seq);
    });
}

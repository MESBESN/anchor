/**
 * The review schedule, as the phone computes it.
 *
 * This is a deliberate second implementation of app/review/Schedule.kt and
 * Replay.kt, and that is a cost worth naming: two copies of a rule can drift.
 * It exists because the website has to be usable on its own — before the phone
 * has synced, or when it is off — and a review that only ever arrives if a
 * particular device is awake is not a review system.
 *
 * What keeps the two honest is that neither stores schedule state. Both derive
 * it from the same append-only log of entries and ratings, and the ladder is
 * deterministic, so the same log gives the same answer on both sides. When the
 * phone does announce a pending entry, that announcement wins outright.
 */

export const FIRST_GAP = 3;
export const GROWTH = 1.5;
export const MAX_APPEARANCES = 20;

/**
 * Where a lesson came from. "lived" is one you paid for yourself; the other
 * two are borrowed -- watched happen to someone else, or read and agreed with.
 */
export type Source = "lived" | "witnessed" | "learned";

export const isBorrowed = (source: Source): boolean => source !== "lived";

/**
 * The widest rung a borrowed lesson may reach before it has any evidence of
 * having fired: gapAfter(4) is 12, so it keeps circling at roughly the same
 * spacing rather than drifting out to 93 and 140.
 *
 * A lesson you learned by making the mistake can be trusted to the ladder
 * straight away, because the mistake already welded it to a memory with a
 * consequence attached. A borrowed one has no such memory. Spacing it out on
 * schedule buys fluency -- you can recite it, it feels known -- while the
 * thing it was for still never happens differently. Holding it at rung 4 costs
 * a handful of extra appearances and buys the only signal that distinguishes
 * the two: whether it has ever actually fired.
 *
 * The hold is released by evidence, not by rating. Rate a lesson "part of me"
 * twenty times and it still will not climb until one review says the
 * situation came up and the lesson met it.
 */
export const HOLD_RUNG = 4;

/** Never more than one review an hour, so nothing can stack up while you are away. */
export const MIN_INTERVAL_MS = 60 * 60 * 1000;

/** Gap after an entry has been seen `appearances` times. gapAfter(1) is 3. */
export function gapAfter(appearances: number): number {
  if (appearances < 1) throw new Error(`appearances must be >= 1, was ${appearances}`);
  let gap = FIRST_GAP;
  for (let i = 1; i < appearances; i++) gap = Math.ceil(gap * GROWTH);
  return gap;
}

/** 3, 5, 8, 12, 18, 27, ... one rung per appearance before retirement. */
export function ladder(): number[] {
  return Array.from({ length: MAX_APPEARANCES - 1 }, (_, i) => gapAfter(i + 1));
}

/**
 * committedAt is the moment the entry joined the queue, which is not always
 * the moment it was written. A borrowed lesson is captured first and committed
 * later, once it has a precedent and an if-then; it takes its queue position
 * from the commit, so a quote saved months ago does not jump ahead of
 * everything written since. A lived entry commits as it is written, so for
 * those the two are the same instant. Null means still a candidate: captured,
 * not committed, and not in the queue at all.
 */
export type ReplayEntry = {
  clientId: string;
  createdAt: number;
  /**
   * Explicit null means still a candidate. Omitted means committed as it was
   * written, which is what every entry from before capture-and-commit existed
   * was. Both defaults fail toward the entry staying in the queue, which is
   * the only direction that cannot silently lose something you were relying
   * on seeing again.
   */
  committedAt?: number | null;
  source?: Source;
};

export type ReplayReview = {
  entryClientId: string;
  appearanceIndex: number;
  rating: number;
  ratedAt: number;
  /** True only when the situation came up and the lesson met it. */
  fired?: boolean | null;
};

export type EntryState = {
  appearances: number;
  scoreSum: number;
  dueAtCount: number;
  retired: boolean;
  source: Source;
  /** Has any review ever reported this firing? Releases the borrowed-lesson hold. */
  everFired: boolean;
};

/**
 * The gap to use next, given what the entry is and what it has proved.
 *
 * Identical to gapAfter for a lived lesson. For a borrowed one with no
 * evidence yet, the rung is clamped to HOLD_RUNG -- it still climbs 3, 5, 8
 * like anything else, then plateaus at 12 instead of walking out to the far
 * end of the ladder on nothing but agreement.
 */
export function effectiveGap(
  appearances: number,
  source: Source,
  everFired: boolean,
): number {
  const held = isBorrowed(source) && !everFired;
  return gapAfter(held ? Math.min(appearances, HOLD_RUNG) : appearances);
}

/**
 * A borrowed lesson that ran out its appearances without ever firing.
 *
 * This is retirement, but it is not the same retirement as a lesson that
 * became part of you, and reporting it as one would make the app lie in the
 * direction it is least useful to lie in. It means: you agreed with this
 * twenty times and it never once changed what you did.
 */
export const retiredUnfired = (state: EntryState): boolean =>
  state.retired && isBorrowed(state.source) && !state.everFired;

export type ReplayResult = {
  globalCount: number;
  entries: Map<string, EntryState>;
  lastRatedAt: number | null;
};

/**
 * Rebuilds the queue from the log. Entry creation and rating are interleaved in
 * time because both read the global counter: a new entry joins the queue due at
 * whatever the counter stood at when it was written, so replaying them out of
 * order would put new entries in the wrong place relative to repeats.
 */
export function replay(entries: ReplayEntry[], reviews: ReplayReview[]): ReplayResult {
  // Candidates are captured but not committed, so they are not in the queue
  // and must not shift anyone else's position by being replayed.
  const joinedAt = (e: ReplayEntry): number | null =>
    e.committedAt === null ? null : (e.committedAt ?? e.createdAt);

  const committed = entries
    .map((e) => ({ entry: e, at: joinedAt(e) }))
    .filter((c): c is { entry: ReplayEntry; at: number } => c.at !== null);
  const known = new Set(committed.map((c) => c.entry.clientId));
  const state = new Map<string, EntryState>();
  let globalCount = 0;
  let lastRatedAt: number | null = null;

  const events = [
    ...committed.map((c) => ({ at: c.at, order: 0, entry: c.entry, review: null as ReplayReview | null })),
    ...reviews
      .filter((r) => known.has(r.entryClientId))
      .map((r) => ({ at: r.ratedAt, order: 1, entry: null as ReplayEntry | null, review: r })),
  ].sort((a, b) => a.at - b.at || a.order - b.order);

  for (const event of events) {
    if (event.entry) {
      // The back of the line of entries still waiting for their first
      // appearance — one slot each, so a repeat coming back at
      // globalCount + gap lands among them rather than behind the lot.
      // Mirrors ReviewEngine.intakeSlot on the phone.
      let lastIntake = -1;
      for (const s of state.values()) {
        if (!s.retired && s.appearances === 0 && s.dueAtCount > lastIntake) lastIntake = s.dueAtCount;
      }
      state.set(event.entry.clientId, {
        appearances: 0,
        scoreSum: 0,
        dueAtCount: Math.max(globalCount, lastIntake + 1),
        retired: false,
        source: event.entry.source ?? "lived",
        everFired: false,
      });
      continue;
    }

    const review = event.review!;
    const current = state.get(review.entryClientId);
    if (!current) continue;
    // A log assembled from two devices can repeat an appearance. Counting it
    // twice would shift every later due position, so the first one stands.
    if (review.appearanceIndex <= current.appearances) continue;

    const appearances = current.appearances + 1;
    globalCount += 1;
    lastRatedAt = review.ratedAt;
    const retiring = appearances >= MAX_APPEARANCES;
    // Evidence only ever accumulates. One firing releases the hold for good --
    // a lesson that has proved it can fire does not have to keep proving it,
    // and asking it to would make the gate a chore rather than a threshold.
    const everFired = current.everFired || review.fired === true;

    state.set(review.entryClientId, {
      appearances,
      scoreSum: current.scoreSum + review.rating,
      retired: retiring,
      source: current.source,
      everFired,
      dueAtCount: retiring
        ? current.dueAtCount
        : globalCount + effectiveGap(appearances, current.source, everFired),
    });
  }

  return { globalCount, entries: state, lastRatedAt };
}

/**
 * The head of the queue: lowest due position, oldest first on a tie — exactly
 * the order the phone's `nextDue` query produces.
 */
export function nextDue(
  entries: ReplayEntry[],
  result: ReplayResult,
): { clientId: string; appearanceIndex: number } | null {
  // Ties break on when the entry joined the queue, not when it was written: a
  // quote captured a year ago and committed this morning is new to the queue,
  // however old its text is.
  const joined = (e: ReplayEntry) => e.committedAt ?? e.createdAt;


  const candidates = entries
    .map((entry) => ({ entry, state: result.entries.get(entry.clientId) }))
    .filter(
      (c): c is { entry: ReplayEntry; state: EntryState } =>
        c.state !== undefined && !c.state.retired && c.state.dueAtCount <= result.globalCount,
    )
    .sort(
      (a, b) => a.state.dueAtCount - b.state.dueAtCount || joined(a.entry) - joined(b.entry),
    );

  const head = candidates[0];
  if (!head) return null;
  return { clientId: head.entry.clientId, appearanceIndex: head.state.appearances + 1 };
}

/**
 * The earliest moment the next review may appear.
 *
 * Two clocks, not one: an hour since the last rating *and* an hour since the
 * last reminder was delivered. Gating on ratings alone makes the spacing a
 * consequence of how fast the queue turns over rather than a property of the
 * notifications, so anything that frees the pending slot releases the next one
 * at once. This mirrors Schedule.nextAllowedAfter on the phone — the rule has
 * to be identical on both surfaces or each will announce a review the other is
 * deliberately holding back.
 */
export function unlocksAt(result: ReplayResult, lastNotifiedAt: number | null = null): number | null {
  const last = Math.max(result.lastRatedAt ?? 0, lastNotifiedAt ?? 0);
  return last === 0 ? null : last + MIN_INTERVAL_MS;
}

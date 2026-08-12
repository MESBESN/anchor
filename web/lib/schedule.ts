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

export type ReplayEntry = { clientId: string; createdAt: number };
export type ReplayReview = {
  entryClientId: string;
  appearanceIndex: number;
  rating: number;
  ratedAt: number;
};

export type EntryState = {
  appearances: number;
  scoreSum: number;
  dueAtCount: number;
  retired: boolean;
};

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
  const known = new Set(entries.map((e) => e.clientId));
  const state = new Map<string, EntryState>();
  let globalCount = 0;
  let lastRatedAt: number | null = null;

  const events = [
    ...entries.map((e) => ({ at: e.createdAt, order: 0, entry: e, review: null as ReplayReview | null })),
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

    state.set(review.entryClientId, {
      appearances,
      scoreSum: current.scoreSum + review.rating,
      retired: retiring,
      dueAtCount: retiring ? current.dueAtCount : globalCount + gapAfter(appearances),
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
  const candidates = entries
    .map((entry) => ({ entry, state: result.entries.get(entry.clientId) }))
    .filter(
      (c): c is { entry: ReplayEntry; state: EntryState } =>
        c.state !== undefined && !c.state.retired && c.state.dueAtCount <= result.globalCount,
    )
    .sort(
      (a, b) => a.state.dueAtCount - b.state.dueAtCount || a.entry.createdAt - b.entry.createdAt,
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

import { entriesAfterSeq, getPendingReview, reviewsAfterSeq, type EntryRow } from "@/lib/db";
import { nextDue, replay, unlocksAt, type Source } from "@/lib/schedule";

export type DerivedQueue = {
  entry: EntryRow | null;
  appearanceIndex: number;
  unlocksAt: number | null;
  waiting: boolean;
};

const asMillis = (value: unknown): number =>
  value instanceof Date ? value.getTime() : new Date(String(value)).getTime();

/**
 * What the phone's queue would be showing right now, worked out from the log.
 *
 * Used when the phone has not announced anything — a fresh account, or a phone
 * that is off. It reads the same records the phone does and applies the same
 * ladder, so it lands on the same entry; if the phone later says otherwise, the
 * phone wins, because it may hold ratings that have not synced yet.
 */
export async function deriveQueue(userId: number, now = Date.now()): Promise<DerivedQueue> {
  const [entries, reviews, pending] = await Promise.all([
    entriesAfterSeq(userId, 0),
    reviewsAfterSeq(userId, 0),
    getPendingReview(userId),
  ]);

  const asReplayEntries = () =>
    entries.map((e) => ({
      clientId: e.client_id,
      createdAt: asMillis(e.created_at),
      committedAt: e.committed_at === null ? null : asMillis(e.committed_at),
      source: (e.source ?? "lived") as Source,
    }));

  const result = replay(
    asReplayEntries(),
    reviews.map((r) => ({
      entryClientId: r.entry_client_id,
      appearanceIndex: r.appearance_index,
      rating: r.rating,
      ratedAt: asMillis(r.created_at),
      fired: r.fired,
    })),
  );

  const unlock = unlocksAt(
    result,
    pending?.last_notified_at ? asMillis(pending.last_notified_at) : null,
  );
  // The hour between reviews is the whole point of the queue: it is what stops
  // a day away from turning into a wall of them on your return.
  if (unlock !== null && now < unlock) {
    return { entry: null, appearanceIndex: 0, unlocksAt: unlock, waiting: true };
  }

  const head = nextDue(asReplayEntries(), result);
  if (!head) return { entry: null, appearanceIndex: 0, unlocksAt: unlock, waiting: false };

  return {
    entry: entries.find((e) => e.client_id === head.clientId) ?? null,
    appearanceIndex: head.appearanceIndex,
    unlocksAt: unlock,
    waiting: false,
  };
}

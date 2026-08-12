package com.mesbesn.anchor.review

/**
 * Rebuilds the review schedule from the log of what happened.
 *
 * The server stores content and ratings, never schedule state — no appearance
 * counts, no due positions, no global counter. It does not need to: the ladder
 * is deterministic, so replaying the ratings in the order they were given
 * reproduces exactly the state the phone would have reached. That keeps the
 * whole system append-only, with nothing mutable to disagree about, and it
 * means a reinstall restores your real position rather than resetting every
 * lesson to its first appearance.
 *
 * This is deliberately a pure function over plain data: no Room, no Android,
 * no clock. It is the one piece of logic that can silently corrupt a real
 * schedule, so it has to be testable without a device.
 */
object Replay {

    data class InputEntry(
        val syncId: String,
        val createdAt: Long,
    )

    data class InputReview(
        val entrySyncId: String,
        val appearanceIndex: Int,
        val rating: Int,
        val ratedAt: Long,
    )

    data class EntryState(
        val appearances: Int = 0,
        val scoreSum: Int = 0,
        val dueAtCount: Long = 0,
        val retired: Boolean = false,
        val retiredAt: Long? = null,
    )

    data class Result(
        val globalCount: Long,
        val entries: Map<String, EntryState>,
        val lastRatedAt: Long?,
    )

    /**
     * Entry creation and rating are interleaved in time, because both read the
     * global counter: a new entry joins the queue due at whatever the counter
     * stood at when it was written. Replaying them out of order would put new
     * entries in the wrong place relative to repeats.
     */
    fun replay(entries: List<InputEntry>, reviews: List<InputReview>): Result {
        val known = entries.associateBy { it.syncId }
        val state = mutableMapOf<String, EntryState>()
        var globalCount = 0L
        var lastRatedAt: Long? = null

        val events = buildList<Event> {
            entries.forEach { add(Event.Created(it.createdAt, it.syncId)) }
            reviews
                // A review of an entry the server never sent would have nowhere
                // to land. Dropping it is right: the entry does not exist here.
                .filter { known.containsKey(it.entrySyncId) }
                .forEach { add(Event.Rated(it.ratedAt, it)) }
        }.sortedWith(compareBy({ it.at }, { it.order }))

        for (event in events) {
            when (event) {
                is Event.Created -> {
                    // The back of the line of entries still waiting for their
                    // first appearance — one slot each, so a repeat coming
                    // back at globalCount + gap lands among them rather than
                    // behind the lot. Mirrors ReviewEngine.intakeSlot.
                    val lastIntake = state.values
                        .filter { !it.retired && it.appearances == 0 }
                        .maxOfOrNull { it.dueAtCount }
                    state[event.syncId] = EntryState(
                        dueAtCount = maxOf(globalCount, (lastIntake ?: -1L) + 1L),
                    )
                }

                is Event.Rated -> {
                    val review = event.review
                    val current = state[review.entrySyncId] ?: continue
                    // Ratings are unique per appearance server-side, but a log
                    // assembled from two devices can still arrive with one
                    // repeated. Counting it twice would shift every later due
                    // position, so the first one stands.
                    if (review.appearanceIndex <= current.appearances) continue

                    val appearances = current.appearances + 1
                    globalCount += 1
                    lastRatedAt = review.ratedAt
                    val retiring = appearances >= Schedule.MAX_APPEARANCES

                    state[review.entrySyncId] = current.copy(
                        appearances = appearances,
                        scoreSum = current.scoreSum + review.rating,
                        retired = retiring,
                        retiredAt = if (retiring) review.ratedAt else current.retiredAt,
                        dueAtCount = if (retiring) {
                            current.dueAtCount
                        } else {
                            globalCount + Schedule.gapAfter(appearances)
                        },
                    )
                }
            }
        }

        return Result(globalCount = globalCount, entries = state, lastRatedAt = lastRatedAt)
    }

    private sealed interface Event {
        val at: Long

        /** Creations settle before ratings at the same instant, matching the live path. */
        val order: Int

        data class Created(override val at: Long, val syncId: String) : Event {
            override val order get() = 0
        }

        data class Rated(override val at: Long, val review: InputReview) : Event {
            override val order get() = 1
        }
    }
}

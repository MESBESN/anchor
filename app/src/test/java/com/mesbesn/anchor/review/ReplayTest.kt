package com.mesbesn.anchor.review

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Restore rebuilds a real schedule from the review log. If it is wrong, it is
 * wrong quietly — the app opens, everything looks fine, and every lesson is
 * simply due at the wrong time forever. So the bar here is that replay must
 * agree with the live engine's arithmetic exactly, not approximately.
 */
class ReplayTest {

    private fun entry(id: String, createdAt: Long) = Replay.InputEntry(id, createdAt)

    private fun review(entry: String, appearance: Int, rating: Int, at: Long) =
        Replay.InputReview(entry, appearance, rating, at)

    @Test
    fun `an entry never rated is due at the counter it was written at`() {
        val result = Replay.replay(listOf(entry("a", 100)), emptyList())

        assertEquals(0L, result.globalCount)
        assertEquals(0L, result.entries.getValue("a").dueAtCount)
        assertEquals(0, result.entries.getValue("a").appearances)
        assertNull(result.lastRatedAt)
    }

    @Test
    fun `one rating advances the counter and schedules three reviews out`() {
        val result = Replay.replay(
            entries = listOf(entry("a", 100)),
            reviews = listOf(review("a", 1, 2, 200)),
        )

        val state = result.entries.getValue("a")
        assertEquals(1L, result.globalCount)
        assertEquals(1, state.appearances)
        assertEquals(2, state.scoreSum)
        // globalCount after the rating, plus the first rung of the ladder.
        assertEquals(1L + 3L, state.dueAtCount)
        assertEquals(200L, result.lastRatedAt)
    }

    @Test
    fun `a later entry joins the queue behind the reviews already completed`() {
        val result = Replay.replay(
            entries = listOf(entry("a", 100), entry("b", 300)),
            reviews = listOf(review("a", 1, 1, 200)),
        )

        // "a" was written before any review, was rated once, and so has been
        // pushed out to the counter plus the first rung.
        assertEquals(1L + 3L, result.entries.getValue("a").dueAtCount)
        // "b" was written after that review, so it queues at 1 — not at 0,
        // which would have let it jump ahead of everything already waiting.
        assertEquals(1L, result.entries.getValue("b").dueAtCount)
        assertEquals(0, result.entries.getValue("b").appearances)
    }

    @Test
    fun `the twentieth rating retires the entry`() {
        val ratings = (1..Schedule.MAX_APPEARANCES).map { review("a", it, 3, 100L + it) }
        val result = Replay.replay(listOf(entry("a", 1)), ratings)

        val state = result.entries.getValue("a")
        assertTrue(state.retired)
        assertEquals(Schedule.MAX_APPEARANCES, state.appearances)
        assertEquals(3 * Schedule.MAX_APPEARANCES, state.scoreSum)
        assertEquals(100L + Schedule.MAX_APPEARANCES, state.retiredAt)
        assertEquals(Schedule.MAX_APPEARANCES.toLong(), result.globalCount)
    }

    @Test
    fun `a retired entry stops being rescheduled`() {
        val ratings = (1..Schedule.MAX_APPEARANCES).map { review("a", it, 2, 100L + it) }
        val result = Replay.replay(listOf(entry("a", 1)), ratings)

        val atRetirement = Replay.replay(
            listOf(entry("a", 1)),
            ratings.dropLast(1),
        ).entries.getValue("a").dueAtCount

        // The final rating retires it rather than pushing it further out, so
        // its due position is whatever it already was.
        assertEquals(atRetirement, result.entries.getValue("a").dueAtCount)
    }

    @Test
    fun `a duplicated appearance is counted once`() {
        // Two devices can both report the same appearance. Counting it twice
        // would shift every later due position for every entry.
        val result = Replay.replay(
            entries = listOf(entry("a", 1)),
            reviews = listOf(review("a", 1, 2, 100), review("a", 1, 3, 150)),
        )

        assertEquals(1L, result.globalCount)
        assertEquals(1, result.entries.getValue("a").appearances)
        assertEquals(2, result.entries.getValue("a").scoreSum)
    }

    @Test
    fun `ratings are replayed in the order they happened, not the order they arrived`() {
        val inOrder = Replay.replay(
            entries = listOf(entry("a", 1), entry("b", 2)),
            reviews = listOf(review("a", 1, 1, 100), review("b", 1, 1, 200)),
        )
        val shuffled = Replay.replay(
            entries = listOf(entry("b", 2), entry("a", 1)),
            reviews = listOf(review("b", 1, 1, 200), review("a", 1, 1, 100)),
        )

        assertEquals(inOrder, shuffled)
    }

    @Test
    fun `a review whose entry is missing is dropped rather than counted`() {
        val result = Replay.replay(
            entries = listOf(entry("a", 1)),
            reviews = listOf(review("ghost", 1, 3, 100)),
        )

        assertEquals(0L, result.globalCount)
        assertEquals(setOf("a"), result.entries.keys)
    }

    @Test
    fun `replay reproduces what the live engine would have computed`() {
        // Mirrors ReviewEngine.rate step by step over an interleaved history,
        // which is the property restore actually depends on.
        val entries = listOf(entry("a", 0), entry("b", 10), entry("c", 20))
        val reviews = listOf(
            review("a", 1, 1, 100),
            review("b", 1, 2, 200),
            review("a", 2, 2, 300),
            review("c", 1, 3, 400),
            review("b", 2, 3, 500),
        )

        var globalCount = 0L
        val expected = mutableMapOf<String, Replay.EntryState>()
        var cursor = 0
        val sortedEvents = entries.map { it.createdAt to it.syncId }.sortedBy { it.first }
        for ((_, syncId) in sortedEvents) {
            expected[syncId] = Replay.EntryState(dueAtCount = globalCount)
        }
        for (r in reviews.sortedBy { it.ratedAt }) {
            val current = expected.getValue(r.entrySyncId)
            val appearances = current.appearances + 1
            globalCount += 1
            val retiring = appearances >= Schedule.MAX_APPEARANCES
            expected[r.entrySyncId] = current.copy(
                appearances = appearances,
                scoreSum = current.scoreSum + r.rating,
                retired = retiring,
                dueAtCount = if (retiring) current.dueAtCount else globalCount + Schedule.gapAfter(appearances),
            )
            cursor++
        }

        val result = Replay.replay(entries, reviews)
        assertEquals(reviews.size, cursor)
        assertEquals(globalCount, result.globalCount)
        assertEquals(expected.toMap(), result.entries)
    }
}

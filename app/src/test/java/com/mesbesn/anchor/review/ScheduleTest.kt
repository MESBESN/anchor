package com.mesbesn.anchor.review

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ScheduleTest {

    @Test
    fun `ladder matches the documented sequence`() {
        // These exact numbers are in the README and are the app's promise about
        // how quickly a lesson comes back. If they ever change silently, every
        // existing entry's schedule changes with them.
        assertEquals(
            listOf(3, 5, 8, 12, 18, 27, 41, 62, 93, 140, 210, 315, 473, 710, 1065, 1598, 2397, 3596, 5394),
            Schedule.ladder(),
        )
    }

    @Test
    fun `first gap follows the first appearance`() {
        assertEquals(3, Schedule.gapAfter(1))
    }

    @Test
    fun `ladder has one rung for every appearance before retirement`() {
        assertEquals(Schedule.MAX_APPEARANCES - 1, Schedule.ladder().size)
    }

    @Test
    fun `gaps grow strictly, so a lesson never comes back sooner than last time`() {
        Schedule.ladder().zipWithNext { a, b -> assertTrue("$b should exceed $a", b > a) }
    }

    @Test(expected = IllegalArgumentException::class)
    fun `zero appearances is not a thing`() {
        Schedule.gapAfter(0)
    }
}

/**
 * The spacing rule, which has to stay identical to the TypeScript copy in
 * web/lib/schedule.ts — web/scripts/check-schedule.mjs asserts the other half.
 */
class NextAllowedTest {

    private val hour = Schedule.MIN_INTERVAL_MILLIS

    @Test
    fun `nothing rated or shown yet leaves the queue free`() {
        assertEquals(null, Schedule.nextAllowedAfter(null, null))
    }

    @Test
    fun `an hour after the last rating`() {
        assertEquals(1000L + hour, Schedule.nextAllowedAfter(1000L, null))
    }

    @Test
    fun `an hour after the last notification, even with no rating since`() {
        // The gap that was open before: freeing the pending slot without a
        // rating used to release the next review at once.
        assertEquals(5000L + hour, Schedule.nextAllowedAfter(null, 5000L))
    }

    @Test
    fun `the later of the two clocks wins`() {
        assertEquals(9000L + hour, Schedule.nextAllowedAfter(9000L, 4000L))
        assertEquals(9000L + hour, Schedule.nextAllowedAfter(4000L, 9000L))
    }
}

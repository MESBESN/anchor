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

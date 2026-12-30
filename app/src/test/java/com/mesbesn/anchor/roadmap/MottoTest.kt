package com.mesbesn.anchor.roadmap

import java.time.LocalDate
import java.time.LocalDateTime
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MottoTest {

    private val from = LocalDate.of(2030, 1, 1)
    private val to = LocalDate.of(2030, 1, 20)

    /** Every hour it shows on one day, walked the way the alarm walks it. */
    private fun hoursOn(day: LocalDate): List<Int> =
        generateSequence(nextMottoAt(day.atStartOfDay(), from, to)) { nextMottoAt(it, from, to) }
            .takeWhile { it.toLocalDate() == day }
            .map { it.hour }
            .toList()

    @Test
    fun `two hours apart in the first week, then three, then four`() {
        val two = listOf(9, 11, 13, 15, 17, 19, 21)
        val three = listOf(9, 12, 15, 18, 21)
        val four = listOf(9, 13, 17, 21)
        assertEquals(two, hoursOn(from))
        assertEquals(two, hoursOn(from.plusDays(6)))
        assertEquals(three, hoursOn(from.plusDays(7)))
        assertEquals(three, hoursOn(from.plusDays(13)))
        assertEquals(four, hoursOn(from.plusDays(14)))
        assertEquals(four, hoursOn(to))
    }

    @Test
    fun `it waits for the first day and stops after the last`() {
        assertEquals(from.atTime(9, 0), nextMottoAt(LocalDateTime.of(2029, 12, 1, 15, 0), from, to))
        assertEquals(from.plusDays(1).atTime(9, 0), nextMottoAt(from.atTime(21, 0), from, to))
        assertNull(nextMottoAt(to.atTime(21, 0), from, to))
        assertNull(nextMottoAt(to.plusDays(5).atTime(10, 0), from, to))
    }

    @Test
    fun `an alarm that arrives late at night or after the level shows nothing`() {
        assertTrue(mottoWanted(from.atTime(11, 20), from, to))
        assertFalse(mottoWanted(from.plusDays(1).atTime(2, 0), from, to))
        assertFalse(mottoWanted(from.atTime(23, 0), from, to))
        assertFalse(mottoWanted(to.plusDays(1).atTime(9, 0), from, to))
    }
}

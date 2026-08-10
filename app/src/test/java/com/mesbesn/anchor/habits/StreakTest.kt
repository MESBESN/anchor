package com.mesbesn.anchor.habits

import com.mesbesn.anchor.habits.HabitRepository.Companion.streakLength
import com.mesbesn.anchor.habits.isValidTime
import org.junit.Assert.assertEquals
import org.junit.Test

class StreakTest {

    @Test
    fun `no completions is no streak`() {
        assertEquals(0, streakLength(emptySet(), "2026-08-10"))
    }

    @Test
    fun `today alone is a streak of one`() {
        assertEquals(1, streakLength(setOf("2026-08-10"), "2026-08-10"))
    }

    @Test
    fun `consecutive days count back from today`() {
        val dates = setOf("2026-08-10", "2026-08-09", "2026-08-08")
        assertEquals(3, streakLength(dates, "2026-08-10"))
    }

    @Test
    fun `a streak is not broken merely because today is still young`() {
        // Yesterday done, today not yet. Reporting zero here would make every
        // morning look like a failure before the day has started.
        val dates = setOf("2026-08-09", "2026-08-08")
        assertEquals(2, streakLength(dates, "2026-08-10"))
    }

    @Test
    fun `a missed day ends the streak`() {
        val dates = setOf("2026-08-10", "2026-08-09", "2026-08-07", "2026-08-06")
        assertEquals(2, streakLength(dates, "2026-08-10"))
    }

    @Test
    fun `a gap of two days means no current streak at all`() {
        assertEquals(0, streakLength(setOf("2026-08-07"), "2026-08-10"))
    }

    @Test
    fun `streaks cross a month boundary`() {
        val dates = setOf("2026-08-01", "2026-07-31", "2026-07-30")
        assertEquals(3, streakLength(dates, "2026-08-01"))
    }
}

class TimeTest {

    @Test
    fun `accepts a 24-hour wall clock`() {
        assertEquals(true, isValidTime("07:30"))
        assertEquals(true, isValidTime("00:00"))
        assertEquals(true, isValidTime("23:59"))
    }

    @Test
    fun `rejects anything that is not one`() {
        assertEquals(false, isValidTime("7:30"))
        assertEquals(false, isValidTime("24:00"))
        assertEquals(false, isValidTime("12:60"))
        assertEquals(false, isValidTime("noon"))
        assertEquals(false, isValidTime(""))
    }
}

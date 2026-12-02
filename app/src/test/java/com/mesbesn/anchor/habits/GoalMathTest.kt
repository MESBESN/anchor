package com.mesbesn.anchor.habits

import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Same numbers as web/scripts/check-habit-goal.mjs, so the phone and the website agree. */
class GoalMathTest {

    private val book = HabitGoal(daily = 10, unit = "pages", total = 320, base = 40, startedOn = "2026-12-01", planFrom = "2026-12-01")

    private fun days(from: Int, to: Int, amount: Int? = 10): Map<String, Int?> =
        (from..to).associate { "2026-12-%02d".format(it) to amount }

    @Test
    fun onTrackNeedsNothingSpecial() {
        val s = GoalMath.status(book, days(1, 9), "2026-12-10")
        assertEquals(130, s.progress)
        assertEquals(LocalDate.parse("2026-12-28"), s.planned)
        assertEquals(LocalDate.parse("2026-12-28"), s.projected)
        assertNull(s.catchUp)
        assertFalse(s.offPlan)
        assertNull(GoalMath.nudge(book, s))
        assertEquals("130 / 320 pages · done ~Dec 28", GoalMath.progressLine(book, s))
        assertEquals("10 pages today · 130 / 320", GoalMath.reminder(book, s))
    }

    @Test
    fun behindAsksForTheCatchUp() {
        val s = GoalMath.status(book, days(1, 7), "2026-12-10")
        assertEquals(110, s.progress)
        assertEquals(30, s.catchUp)
        assertEquals(LocalDate.parse("2026-12-30"), s.projected)
        assertEquals("30 pages today keeps you on track for Dec 28", GoalMath.nudge(book, s))

        val partly = GoalMath.status(book, days(1, 7) + ("2026-12-10" to 12), "2026-12-10")
        assertEquals("18 more pages today keeps you on track for Dec 28", GoalMath.nudge(book, partly))
        assertTrue(partly.doneToday)
    }

    @Test
    fun farBehindSaysSoPlainly() {
        val s = GoalMath.status(book, days(1, 1), "2026-12-10")
        assertTrue(s.offPlan)
        assertNull(s.catchUp)
        assertEquals("Behind plan · at 10 a day, done ~Jan 5", GoalMath.nudge(book, s))
    }

    @Test
    fun changingTheDailyAmountRedrawsThePlan() {
        val faster = book.copy(daily = 20, planFrom = "2026-12-08")
        val logs = days(1, 7) + days(8, 9, 20)
        val s = GoalMath.status(faster, logs, "2026-12-10")
        assertEquals(150, s.progress)
        assertEquals(LocalDate.parse("2026-12-18"), s.planned)
        assertNull(s.catchUp)
    }

    @Test
    fun theFinishLine() {
        val short = book.copy(total = 50)
        val s = GoalMath.status(short, days(1, 1), "2026-12-01")
        assertTrue(s.reached)
        assertEquals("50 / 50 pages · finish line reached", GoalMath.progressLine(short, s))
        val done = GoalMath.status(short.copy(doneOn = "2026-12-01"), days(1, 1), "2026-12-01")
        assertFalse(done.reached)
        assertEquals("50 / 50 pages · finished Dec 1", GoalMath.progressLine(short.copy(doneOn = "2026-12-01"), done))
    }

    @Test
    fun plainTicksAndSmallDays() {
        val logs = mapOf("2026-12-01" to null, "2026-12-02" to 4, "2026-12-03" to 10)
        assertEquals(setOf("2026-12-01", "2026-12-03"), GoalMath.doneDays(logs, 10))
        val s = GoalMath.status(book, logs + ("2026-12-04" to 4), "2026-12-04")
        assertEquals(40 + 10 + 4 + 10 + 4, s.progress)
        assertFalse(s.doneToday)
        assertEquals("12 pages today keeps you on track · 68 / 320", GoalMath.reminder(book, s))
    }

    @Test
    fun noFinishLine() {
        val open = book.copy(total = null, base = 0)
        val s = GoalMath.status(open, days(1, 3), "2026-12-04")
        assertEquals("30 pages so far", GoalMath.progressLine(open, s))
        assertNull(GoalMath.nudge(open, s))
    }

    @Test
    fun aNextRunStartsTomorrowWhenTodayIsLogged() {
        assertEquals("2026-12-11", GoalMath.nextRunStart(true, "2026-12-10"))
        assertEquals("2026-12-10", GoalMath.nextRunStart(false, "2026-12-10"))
        val next = book.copy(base = 0, startedOn = "2026-12-11", planFrom = "2026-12-11")
        val s = GoalMath.status(next, days(1, 10), "2026-12-10")
        assertEquals(0, s.progress)
        assertTrue(s.doneToday)
        assertEquals(LocalDate.parse("2027-01-11"), s.planned)
    }
}

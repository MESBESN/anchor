package com.mesbesn.anchor.calendar

import com.mesbesn.anchor.data.CalendarSlot
import com.mesbesn.anchor.data.Project
import com.mesbesn.anchor.data.WorkGoal
import com.mesbesn.anchor.work.ProjectView
import com.mesbesn.anchor.work.WorkRepository
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.assertNull
import org.junit.Test

/** The same answers as the website's check-calendar.mjs. */
class CalendarMathTest {

    @Test
    fun `the week runs Friday to Thursday`() {
        // 2026-10-30 is a Friday.
        assertEquals("2026-10-30", WorkRepository.weekStart("2026-10-30"))
        assertEquals("2026-10-30", WorkRepository.weekStart("2026-11-05")) // Thursday, same week
        assertEquals("2026-10-30", WorkRepository.weekStart("2026-11-02")) // Monday, same week
        assertEquals("2026-11-06", WorkRepository.weekStart("2026-11-06")) // next Friday
        assertEquals("2026-10-23", WorkRepository.weekStart("2026-10-29")) // the Thursday before
        assertEquals("2027-01-01", WorkRepository.weekStart("2027-01-01")) // across a year
    }

    @Test
    fun `fifteen hours from nine to midnight`() {
        assertEquals(15, HOURS.size)
        assertEquals(9, HOURS.first())
        assertEquals(23, HOURS.last())
        assertEquals("09:00 – 10:00", hourRange(9))
        assertEquals("23:00 – 24:00", hourRange(23))
    }

    @Test
    fun `a slot is named by its day and hour`() {
        assertEquals("2026-10-30@09", slotId("2026-10-30", 9))
        assertEquals("2026-10-30@23", slotId("2026-10-30", 23))
        assertEquals("2026-10-30@day", slotId("2026-10-30", null))
    }

    @Test
    fun `habits land in their hour and outside the day go with the day`() {
        assertEquals(9, habitHour("09:00"))
        assertEquals(14, habitHour("14:45"))
        assertEquals(23, habitHour("23:59"))
        assertNull(habitHour("07:30"))
        assertNull(habitHour("00:15"))
    }

    @Test
    fun `the week's goals are this week's and carried leaves`() {
        fun goal(id: String, title: String, week: String?, parent: String? = "g1", cleared: Boolean = false, position: Int = 0) =
            WorkGoal(
                clientId = id,
                projectClientId = "p1",
                parentClientId = parent,
                title = title,
                weekStart = week,
                clearedAt = if (cleared) 1L else null,
                position = position,
                createdAt = 0L,
            )
        val goals = listOf(
            goal("g1", "Main", null, parent = null),
            goal("g2", "This week", "2026-10-30", position = 0),
            goal("g3", "Left open last week", "2026-10-23", position = 1),
            goal("g4", "Done last week", "2026-10-23", cleared = true, position = 2),
            goal("g5", "Next week", "2026-11-06", position = 3),
        )
        val tree = WorkRepository.pruneToWeek(WorkRepository.buildTree(goals), "2026-10-30")
        val projects = listOf(
            ProjectView(Project(clientId = "p1", name = "Anchor", createdAt = 0L), tree, leafCount = 0, doneLeafCount = 0),
            ProjectView(Project(clientId = "p3", name = "Quiet", createdAt = 0L), emptyList(), leafCount = 0, doneLeafCount = 0),
        )
        assertEquals(
            listOf(
                WeekProject(
                    "Anchor",
                    listOf(
                        WeekGoal("This week", done = false, carried = false),
                        WeekGoal("Left open last week", done = false, carried = true),
                    ),
                ),
            ),
            weekGoals(projects, "2026-10-30"),
        )
    }

    @Test
    fun `day progress counts planned hours and their ticks, not the day line`() {
        fun slot(date: String, hour: Int?, plan: String, done: Boolean = false) =
            CalendarSlot(syncId = slotId(date, hour), localDate = date, hour = hour, plan = plan, actual = "", updatedAt = 0, dirty = false, done = done)
        val day = "2026-10-30"
        val slots = listOf(
            slot(day, 9, "Write", done = true),
            slot(day, 10, "Read"),
            slot(day, 11, "  "), // no plan: not counted
            slot(day, null, "Errands"), // the day line: a note, not a plan
            slot("2026-10-31", 9, "Other day", done = true),
        )
        assertEquals(DayProgress(planned = 2, done = 1), dayProgress(slots, day))
        assertFalse(dayProgress(slots, day).complete)
        assertTrue(dayProgress(slots, "2026-10-31").complete)
        assertFalse(dayProgress(emptyList(), day).complete) // nothing planned is not a finished day
    }

    @Test
    fun `morning summary lists planned hours in order, the day line last (check-calendar asserts the same)`() {
        fun slot(hour: Int?, plan: String) =
            CalendarSlot(syncId = slotId("2027-01-01", hour), localDate = "2027-01-01", hour = hour, plan = plan, actual = "", updatedAt = 0, dirty = false)
        assertNull(morningSummary(emptyList()))
        assertNull(morningSummary(listOf(slot(9, "  "))))
        assertEquals(
            MorningSummary("3 things today", "09:00 Lecture · 14:00 Lesson · 19:00 Gym", 3),
            morningSummary(listOf(slot(19, "Gym"), slot(9, "Lecture\nroom 4"), slot(14, "Lesson"), slot(10, ""))),
        )
        assertEquals(MorningSummary("2 things today", "11:00 Call · Pack", 2), morningSummary(listOf(slot(null, "Pack"), slot(11, "Call"))))
        assertEquals("09:00 " + "x".repeat(39) + "…", morningSummary(listOf(slot(9, "x".repeat(60))))!!.body)
        assertEquals("1 thing today", morningSummary(listOf(slot(9, "Run")))!!.title)
        assertEquals(450, DEFAULT_MORNING_MINUTE)
        assertEquals("07:30", formatMinute(450))
    }
}

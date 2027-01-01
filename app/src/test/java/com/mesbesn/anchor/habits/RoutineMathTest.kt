package com.mesbesn.anchor.habits

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Same numbers as web/scripts/check-routines.mjs, so the phone and the website agree. */
class RoutineMathTest {

    private fun step(id: String) = RoutineLine(id, RoutineItemKind.STEP)
    private fun habit(id: String, habit: String) = RoutineLine(id, RoutineItemKind.HABIT, habitId = habit)
    private fun nest(id: String, child: String) = RoutineLine(id, RoutineItemKind.ROUTINE, childId = child)

    // m: two steps, a habit, the nested routine c, and a stopped habit.
    // c: a step, two habits (h1 again), and m — a loop that slipped in.
    private val world = RoutineWorld(
        routines = mapOf(
            "m" to RoutineShape("m", false, listOf(step("s1"), step("s2"), habit("i1", "h1"), nest("i2", "c"), habit("i3", "h3"))),
            "c" to RoutineShape("c", false, listOf(step("s3"), habit("i4", "h2"), habit("i5", "h1"), nest("i6", "m"))),
            "e" to RoutineShape("e", false, emptyList()),
        ),
        stepDays = mapOf(
            "s1" to setOf("2026-12-08", "2026-12-09", "2026-12-10"),
            "s2" to setOf("2026-12-09", "2026-12-10"),
            "s3" to setOf("2026-12-10"),
        ),
        habitDays = mapOf(
            "h1" to setOf("2026-12-09", "2026-12-10"),
            "h2" to setOf("2026-12-10"),
        ),
        activeHabits = setOf("h1", "h2"),
    )

    @Test
    fun leavesFlattenNestingOnceEach() {
        assertEquals(listOf("s:s1", "s:s2", "h:h1", "s:s3", "h:h2"), RoutineMath.leaves(world, "m").map { it.key })
        assertEquals(5, RoutineMath.leaves(world, "c").size)
    }

    @Test
    fun doneWhenEveryLineIsDone() {
        assertTrue(RoutineMath.isDone(world, "m", "2026-12-10"))
        assertEquals(0, RoutineMath.stepsLeft(world, "m", "2026-12-10"))
        assertFalse(RoutineMath.isDone(world, "m", "2026-12-09"))
        assertEquals(2, RoutineMath.stepsLeft(world, "m", "2026-12-09"))
    }

    @Test
    fun emptyIsNeverDone() {
        assertFalse(RoutineMath.isDone(world, "e", "2026-12-10"))
        assertEquals(0, RoutineMath.stepsLeft(world, "e", "2026-12-10"))
        assertEquals("Empty", RoutineMath.leftLabel(0, 0))
    }

    @Test
    fun nestingNeverLoops() {
        val children = mapOf("m" to listOf("c"), "c" to emptyList(), "x" to listOf("m"))
        assertTrue(RoutineMath.wouldCycle(children, "c", "m"))
        assertTrue(RoutineMath.wouldCycle(children, "m", "m"))
        assertFalse(RoutineMath.wouldCycle(children, "x", "c"))
        assertTrue(RoutineMath.wouldCycle(children, "c", "x"))
    }

    @Test
    fun streaks() {
        assertEquals(3, RoutineMath.streak(world.stepDays["s1"]!!, "2026-12-10"))
        assertEquals(2, RoutineMath.streak(world.stepDays["s2"]!!, "2026-12-10"))
        assertEquals(1, RoutineMath.streak(world.stepDays["s3"]!!, "2026-12-10"))
        assertEquals(3, RoutineMath.routineStreak(setOf("2026-12-08", "2026-12-09"), true, "2026-12-10"))
        assertEquals(2, RoutineMath.routineStreak(setOf("2026-12-08", "2026-12-09", "2026-12-10"), false, "2026-12-10"))
        assertEquals(0, RoutineMath.routineStreak(setOf("2026-12-07"), false, "2026-12-10"))
    }

    @Test
    fun milestonesAndFlame() {
        assertEquals(listOf(false, true, true, true, false, true), listOf(6, 7, 30, 100, 150, 200).map(RoutineMath::isMilestone))
        assertEquals(listOf(0, 1, 1, 2, 2, 3, 3, 4), listOf(0, 1, 6, 7, 29, 30, 99, 100).map(RoutineMath::flameTier))
    }

    @Test
    fun words() {
        assertEquals("Done", RoutineMath.leftLabel(0, 5))
        assertEquals("1 step left", RoutineMath.leftLabel(1, 5))
        assertEquals("3 steps left", RoutineMath.leftLabel(3, 5))
        assertEquals("All done.", RoutineMath.reminderText(emptyList()))
        assertEquals("1 step left · Water", RoutineMath.reminderText(listOf("Water")))
        assertEquals("2 steps left · Water, Stretch", RoutineMath.reminderText(listOf("Water", "Stretch")))
        assertEquals("5 steps left · a, b, c +2", RoutineMath.reminderText(listOf("a", "b", "c", "d", "e")))
    }
}

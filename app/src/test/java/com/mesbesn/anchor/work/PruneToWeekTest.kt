package com.mesbesn.anchor.work

import com.mesbesn.anchor.data.WorkGoal
import org.junit.Assert.assertEquals
import org.junit.Test

class PruneToWeekTest {

    private fun goal(id: String, week: String?, cleared: Boolean = false, parent: String? = null) = WorkGoal(
        clientId = id,
        projectClientId = "p",
        parentClientId = parent,
        title = id,
        weekStart = week,
        clearedAt = if (cleared) 1L else null,
        createdAt = 0L,
    )

    private fun ids(goals: List<WorkGoal>, monday: String): Set<String> =
        WorkRepository.flatten(WorkRepository.pruneToWeek(WorkRepository.buildTree(goals), monday))
            .map { it.clientId }
            .toSet()

    @Test
    fun openGoalFromEarlierWeekIsCarried() {
        val goals = listOf(goal("old-open", "2026-09-07"), goal("this-week", "2026-09-14"))
        assertEquals(setOf("old-open", "this-week"), ids(goals, "2026-09-14"))
    }

    @Test
    fun clearedGoalFromEarlierWeekIsNotCarried() {
        val goals = listOf(goal("old-done", "2026-09-07", cleared = true))
        assertEquals(emptySet<String>(), ids(goals, "2026-09-14"))
    }

    @Test
    fun futureGoalStaysInItsOwnWeek() {
        val goals = listOf(goal("later", "2026-09-21"))
        assertEquals(emptySet<String>(), ids(goals, "2026-09-14"))
    }

    @Test
    fun carriedLeafBringsItsParent() {
        val goals = listOf(goal("parent", null), goal("child", "2026-09-07", parent = "parent"))
        assertEquals(setOf("parent", "child"), ids(goals, "2026-09-14"))
    }
}

package com.mesbesn.anchor.work

import android.content.Context
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.data.Project
import com.mesbesn.anchor.data.WorkGoal
import com.mesbesn.anchor.data.WorkNote
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.temporal.TemporalAdjusters
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine

/**
 * A goal and everything under it.
 *
 * [done] is derived on the way back up and stored nowhere: a leaf is done when
 * it was called with a #, and a parent is done when its last leaf is. The
 * website computes it the same way for the same reason — a second copy of the
 * truth is a second thing to disagree with.
 */
data class GoalNode(
    val goal: WorkGoal,
    val depth: Int,
    val children: List<GoalNode>,
    val done: Boolean,
    val leafCount: Int,
    val doneLeafCount: Int,
) {
    val title: String get() = goal.title
    val clientId: String get() = goal.clientId
}

data class ProjectView(
    val project: Project,
    val goals: List<GoalNode>,
    val leafCount: Int,
    val doneLeafCount: Int,
) {
    val name: String get() = project.name
    val finished: Boolean get() = project.finishedAt != null
}

/** One day of the week strip: whether anything was written or cleared. */
data class WorkDay(
    val date: String,
    val label: String,
    val worked: Boolean,
    val isToday: Boolean,
)

data class WorkView(
    val friday: String,
    val days: List<WorkDay> = emptyList(),
    val projects: List<ProjectView> = emptyList(),
) {
    /** Projects with something placed in this week — the rest are elsewhere. */
    val thisWeek: List<ProjectView> get() = projects.filter { it.goals.isNotEmpty() }
    val cleared: Int get() = thisWeek.sumOf { it.doneLeafCount }
    val total: Int get() = thisWeek.sumOf { it.leafCount }
}

/**
 * Reads the Work section. There is no writing half, and that is the design:
 * Work is composed on the website, where a keyboard is, and the phone is what
 * you look at when you sit down. A screen that could edit it would need the
 * outline editor, the sigil parser and a conflict story, to serve a moment
 * that does not happen.
 */
class WorkRepository private constructor(context: Context) {

    private val dao = AnchorDatabase.get(context).dao()

    fun week(friday: String): Flow<WorkView> =
        combine(
            dao.allProjects(),
            dao.allWorkGoals(),
            dao.workNotesSince(friday),
        ) { projects, goals, notes ->
            build(friday, projects, goals, notes)
        }

    private fun build(
        friday: String,
        projects: List<Project>,
        goals: List<WorkGoal>,
        notes: List<WorkNote>,
    ): WorkView {
        val today = todayLocalDate()
        val weekGoals = goals.filter { it.projectClientId.isNotEmpty() }

        val views = projects
            .filter { it.finishedAt == null }
            .map { project ->
                val mine = weekGoals.filter { it.projectClientId == project.clientId }
                // Pruned to the week on screen, ancestors kept for context: a
                // subgoal read without the goal it serves is a to-do item,
                // which is the thing this section is deliberately not.
                val tree = pruneToWeek(buildTree(mine), friday)
                val leaves = flatten(tree).filter { it.children.isEmpty() }
                ProjectView(
                    project = project,
                    goals = tree,
                    leafCount = leaves.size,
                    doneLeafCount = leaves.count { it.done },
                )
            }
            .sortedBy { it.project.position }

        val written = notes.filter { it.body.isNotBlank() }.map { it.localDate }.toSet()
        val clearedOn = goals.mapNotNull { it.clearedOn }.toSet()
        val days = (0..6).map { offset ->
            val date = LocalDate.parse(friday).plusDays(offset.toLong()).toString()
            WorkDay(
                date = date,
                label = LocalDate.parse(date).format(DAY_LABEL),
                worked = date in written || date in clearedOn,
                isToday = date == today,
            )
        }

        return WorkView(friday = friday, days = days, projects = views)
    }

    companion object {
        private val DAY_LABEL = DateTimeFormatter.ofPattern("EEEEE")

        @Volatile
        private var instance: WorkRepository? = null

        fun get(context: Context): WorkRepository =
            instance ?: synchronized(this) {
                instance ?: WorkRepository(context.applicationContext).also { instance = it }
            }

        /** ISO date as this device reckons it. A day belongs to where you stand. */
        fun todayLocalDate(): String = LocalDate.now().toString()

        /** Friday of the week a date falls in. Weeks run Friday to Thursday and are named by their Friday. */
        fun weekStart(date: String): String =
            LocalDate.parse(date).with(TemporalAdjusters.previousOrSame(DayOfWeek.FRIDAY)).toString()

        fun shiftWeeks(friday: String, weeks: Long): String =
            LocalDate.parse(friday).plusWeeks(weeks).toString()

        /** "12 – 18 Aug", naming one month when the week does not straddle two. */
        fun weekLabel(friday: String): String {
            val start = LocalDate.parse(friday)
            val end = start.plusDays(6)
            val month = DateTimeFormatter.ofPattern("MMM")
            return if (start.month == end.month) {
                "${start.dayOfMonth} – ${end.dayOfMonth} ${end.format(month)}"
            } else {
                "${start.dayOfMonth} ${start.format(month)} – ${end.dayOfMonth} ${end.format(month)}"
            }
        }

        fun buildTree(goals: List<WorkGoal>): List<GoalNode> {
            val byParent = goals.groupBy { it.parentClientId }
            fun node(goal: WorkGoal, depth: Int): GoalNode {
                val children = (byParent[goal.clientId] ?: emptyList())
                    .sortedWith(compareBy({ it.position }, { it.title }))
                    .map { node(it, depth + 1) }
                if (children.isEmpty()) {
                    return GoalNode(
                        goal = goal,
                        depth = depth,
                        children = emptyList(),
                        done = goal.clearedAt != null,
                        leafCount = 1,
                        doneLeafCount = if (goal.clearedAt != null) 1 else 0,
                    )
                }
                val leaves = children.sumOf { it.leafCount }
                val doneLeaves = children.sumOf { it.doneLeafCount }
                return GoalNode(
                    goal = goal,
                    depth = depth,
                    children = children,
                    done = leaves > 0 && doneLeaves == leaves,
                    leafCount = leaves,
                    doneLeafCount = doneLeaves,
                )
            }

            // A goal whose parent is missing — tombstoned, or not pulled yet —
            // is drawn as a root rather than dropped. Losing it silently would
            // be worse than showing it one indent too far left.
            val known = goals.map { it.clientId }.toSet()
            return goals
                .filter { it.parentClientId == null || it.parentClientId !in known }
                .sortedWith(compareBy({ it.position }, { it.title }))
                .map { node(it, 0) }
        }

        fun flatten(nodes: List<GoalNode>): List<GoalNode> =
            nodes.flatMap { listOf(it) + flatten(it.children) }

        /**
         * True when a goal is in this week because it was left open in an
         * earlier one. Same rule as isCarried on the website: dates are ISO
         * strings, so comparing them as text compares them as days.
         */
        fun isCarried(node: GoalNode, friday: String): Boolean {
            val week = node.goal.weekStart ?: return false
            return week < friday && !node.done
        }

        /**
         * Goals placed in this week or carried into it from an earlier one,
         * plus the ancestors they hang from. This used to keep only the goals
         * placed in the exact week, so an open goal from last week vanished
         * from the phone while the website still showed it.
         */
        fun pruneToWeek(nodes: List<GoalNode>, friday: String): List<GoalNode> {
            val keep = mutableSetOf<String>()
            fun walk(node: GoalNode, ancestors: List<GoalNode>) {
                if (node.goal.weekStart == friday || isCarried(node, friday)) {
                    keep.add(node.clientId)
                    ancestors.forEach { keep.add(it.clientId) }
                }
                node.children.forEach { walk(it, ancestors + node) }
            }
            nodes.forEach { walk(it, emptyList()) }

            fun prune(list: List<GoalNode>): List<GoalNode> =
                list.filter { it.clientId in keep }
                    .map { it.copy(children = prune(it.children)) }
            return prune(nodes)
        }
    }
}

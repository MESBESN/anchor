package com.mesbesn.anchor.calendar

import com.mesbesn.anchor.data.CalendarSlot
import com.mesbesn.anchor.roadmap.RoadmapView
import com.mesbesn.anchor.work.ProjectView
import com.mesbesn.anchor.work.WorkRepository
import java.time.LocalDate

/*
 * The calendar's rules, the same ones as the website's lib/calendar.ts and
 * asserted on the same answers (CalendarMathTest.kt, check-calendar.mjs). The
 * day runs 09:00 to midnight, an hour a slot, with one line under it for the
 * day as a whole. Weeks run Friday to Thursday, like Work and Money.
 */

const val FIRST_HOUR = 9
const val LAST_HOUR = 23
val HOURS: List<Int> = (FIRST_HOUR..LAST_HOUR).toList()

/** Long enough for a paragraph; the website refuses anything longer. */
const val MAX_TEXT = 2000

private fun pad(n: Int) = n.toString().padStart(2, '0')

/** The slot's name and its syncId: "2026-10-30@09", or "2026-10-30@day" for the day line. */
fun slotId(localDate: String, hour: Int?): String = "$localDate@${hour?.let(::pad) ?: "day"}"

/** "09:00 – 10:00". The last one ends at 24:00, the end of today. */
fun hourRange(hour: Int): String = "${pad(hour)}:00 – ${pad(hour + 1)}:00"

/** The hour a habit's time falls in, or null when it is outside the day and goes with the day line. */
fun habitHour(atTime: String): Int? {
    if (!Regex("""^\d{2}:\d{2}""").containsMatchIn(atTime)) return null
    val hour = atTime.take(2).toInt()
    return hour.takeIf { it in FIRST_HOUR..LAST_HOUR }
}

/** How much of a day's plan happened: hours with a plan, and how many of them are ticked. */
data class DayProgress(val planned: Int, val done: Int) {
    val complete: Boolean get() = planned > 0 && done == planned
}

/** Counts the hours only, not the day line: it is a note, not a plan to tick. */
fun dayProgress(slots: Collection<CalendarSlot>, date: String): DayProgress {
    val planned = slots.filter { it.localDate == date && it.hour != null && it.plan.isNotBlank() }
    return DayProgress(planned.size, planned.count { it.done })
}

data class WeekGoal(val title: String, val done: Boolean, val carried: Boolean)
data class WeekProject(val name: String, val goals: List<WeekGoal>)

/**
 * The week's Work goals, project by project: the leaves placed in this week or
 * carried in. [projects] is already pruned to the week (WorkRepository.week)
 * and has no finished projects in it.
 */
fun weekGoals(projects: List<ProjectView>, friday: String): List<WeekProject> =
    projects
        .map { project ->
            WeekProject(
                name = project.name,
                goals = WorkRepository.flatten(project.goals)
                    .filter { it.children.isEmpty() }
                    .map { WeekGoal(it.title, it.done, WorkRepository.isCarried(it, friday)) },
            )
        }
        .filter { it.goals.isNotEmpty() }

data class WeekStep(val roadmap: String, val title: String)
data class WeekDeadline(val roadmap: String, val title: String, val date: String, val left: Int)
data class WeekRoadmap(val active: List<WeekStep> = emptyList(), val deadlines: List<WeekDeadline> = emptyList())

/** The steps in progress, and categories due inside the week with steps still open. */
fun weekRoadmap(roadmaps: List<RoadmapView>, friday: String): WeekRoadmap {
    val last = LocalDate.parse(friday).plusDays(6).toString()
    return WeekRoadmap(
        active = roadmaps.flatMap { r -> r.active.map { WeekStep(r.roadmap.title, it.title) } },
        deadlines = roadmaps
            .flatMap { r ->
                r.categories
                    .filter { it.category.deadline in friday..last && it.doneCount < it.steps.size }
                    .map { WeekDeadline(r.roadmap.title, it.title, it.category.deadline, it.steps.size - it.doneCount) }
            }
            .sortedBy { it.date },
    )
}

// ---- the morning summary ---------------------------------------------------
// One notification a morning with today's plan; nothing on a day with nothing
// planned. The same text as morningSummary in the website's lib/calendar.ts.

/** 07:30, as minutes after midnight. */
const val DEFAULT_MORNING_MINUTE = 7 * 60 + 30

data class MorningSummary(val title: String, val body: String, val count: Int)

private fun shortPlan(plan: String): String {
    val line = plan.trim().lineSequence().first().trim()
    return if (line.length > 40) line.take(39).trimEnd() + "…" else line
}

/** "3 things today" and "09:00 Lecture · 14:00 Lesson · 19:00 Gym"; the day line last, without a time. */
fun morningSummary(slots: List<CalendarSlot>): MorningSummary? {
    val planned = slots.filter { it.plan.isNotBlank() }
    val items = planned.filter { it.hour != null }.sortedBy { it.hour }.map { "${pad(it.hour!!)}:00 ${shortPlan(it.plan)}" } +
        planned.filter { it.hour == null }.map { shortPlan(it.plan) }
    if (items.isEmpty()) return null
    val count = items.size
    return MorningSummary(if (count == 1) "1 thing today" else "$count things today", items.joinToString(" · "), count)
}

fun formatMinute(minute: Int): String = "${pad(minute / 60)}:${pad(minute % 60)}"

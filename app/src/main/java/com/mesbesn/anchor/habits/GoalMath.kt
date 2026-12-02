package com.mesbesn.anchor.habits

import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale

/**
 * A habit with a goal: a daily amount ("10 pages") and, usually, a finish line
 * ("320 pages"). It lives on the habit's version, so changing 10 pages to 15
 * leaves a trace like any other edit.
 *
 * [startedOn] is the first day this run counts (a "next one" starts a new run
 * on the same habit). [base] is what was already done before it, the 40 pages
 * read before the habit existed. [planFrom] is the day the current plan was
 * drawn: the finish date the catch-up nudge defends is worked out from there,
 * so changing the daily amount redraws the plan instead of declaring you
 * suddenly behind. [doneOn] is set once the finish line is celebrated.
 */
data class HabitGoal(
    val daily: Int,
    val unit: String,
    val total: Int?,
    val base: Int,
    val startedOn: String,
    val planFrom: String,
    val doneOn: String? = null,
)

data class GoalStatus(
    val progress: Int,
    val loggedToday: Int,
    val doneToday: Boolean,
    /** Reached the finish line and not yet celebrated. */
    val reached: Boolean,
    /** At the daily amount from today, the day the finish line falls on. */
    val projected: LocalDate?,
    /** The finish date the current plan promised. */
    val planned: LocalDate?,
    /** How much today needs in all to stay on the plan, when that is more than the daily amount. */
    val catchUp: Int?,
    /** Too far behind (or past the planned date) for one day to catch up. */
    val offPlan: Boolean,
)

/**
 * The arithmetic of a goal, shared word for word with web/lib/habitGoal.ts.
 *
 * Logs are one amount per day; a null amount (a plain tick from somewhere that
 * does not know about amounts) counts as the daily amount.
 */
object GoalMath {

    /** One good day can make up this many days of the daily amount; more than that is off plan. */
    private const val CATCH_UP_DAYS = 3

    fun amount(logged: Int?, daily: Int): Int = logged ?: daily

    /** Days that count toward the streak: the daily amount reached. */
    fun doneDays(logs: Map<String, Int?>, daily: Int): Set<String> =
        logs.filter { (_, a) -> amount(a, daily) >= daily }.keys

    fun status(goal: HabitGoal, logs: Map<String, Int?>, today: String): GoalStatus {
        val daily = goal.daily.coerceAtLeast(1)
        val counted = logs.filterKeys { it >= goal.startedOn }
        val progress = goal.base + counted.values.sumOf { amount(it, daily) }
        val loggedToday = logs[today]?.let { amount(it, daily) } ?: if (today in logs) daily else 0
        val doneToday = loggedToday >= daily
        val total = goal.total
        if (total == null || goal.doneOn != null || progress >= total) {
            return GoalStatus(progress, loggedToday, doneToday, total != null && goal.doneOn == null && progress >= total, null, null, null, false)
        }

        val t = LocalDate.parse(today)
        val start = LocalDate.parse(goal.startedOn)
        val remaining = total - progress

        val projected = if (t < start) {
            start.plusDays(ceilDiv(remaining, daily) - 1L)
        } else {
            val afterToday = remaining - (daily - loggedToday).coerceAtLeast(0)
            if (afterToday <= 0) t else t.plusDays(ceilDiv(afterToday, daily).toLong())
        }

        val anchor = maxOf(start, LocalDate.parse(goal.planFrom))
        val anchorDay = anchor.toString()
        val beforeAnchor = goal.base + counted.filterKeys { it < anchorDay }.values.sumOf { amount(it, daily) }
        val planned = anchor.plusDays(ceilDiv((total - beforeAnchor).coerceAtLeast(1), daily) - 1L)

        var catchUp: Int? = null
        var offPlan = false
        if (t > planned) {
            offPlan = true
        } else if (t >= anchor) {
            val days = ChronoUnit.DAYS.between(anchor, t).toInt() + 1
            val expected = minOf(total, beforeAnchor + daily * days)
            val need = expected - (progress - loggedToday)
            if (need > daily * CATCH_UP_DAYS) offPlan = true
            else if (need > daily) catchUp = need
        }
        return GoalStatus(progress, loggedToday, doneToday, false, projected, planned, catchUp, offPlan)
    }

    // ---- words -----------------------------------------------------------------

    private val DAY = DateTimeFormatter.ofPattern("MMM d", Locale.ENGLISH)

    fun day(date: LocalDate): String = DAY.format(date)

    /** "120 / 320 pages · done ~Jan 14", or "120 pages so far" with no finish line. */
    fun progressLine(goal: HabitGoal, s: GoalStatus): String {
        val total = goal.total ?: return "${s.progress} ${goal.unit} so far"
        val head = "${s.progress} / $total ${goal.unit}"
        return when {
            goal.doneOn != null -> "$head · finished ${day(LocalDate.parse(goal.doneOn))}"
            s.reached -> "$head · finish line reached"
            s.projected != null -> "$head · done ~${day(s.projected)}"
            else -> head
        }
    }

    /** The nudge under it, or null on a day that needs nothing special. */
    fun nudge(goal: HabitGoal, s: GoalStatus): String? {
        if (goal.total == null || s.reached || goal.doneOn != null) return null
        val catchUp = s.catchUp
        return when {
            catchUp != null && s.loggedToday < catchUp -> {
                val more = catchUp - s.loggedToday
                val words = if (s.loggedToday > 0) "$more more ${goal.unit}" else "$more ${goal.unit}"
                "$words today keeps you on track for ${day(s.planned!!)}"
            }
            s.offPlan && s.projected != null -> "Behind plan · at ${goal.daily} a day, done ~${day(s.projected)}"
            s.loggedToday in 1 until goal.daily -> "${s.loggedToday} / ${goal.daily} ${goal.unit} today"
            else -> null
        }
    }

    /** What the reminder says: what today asks for, and where you stand. */
    fun reminder(goal: HabitGoal, s: GoalStatus): String {
        val ask = s.catchUp?.takeIf { s.loggedToday < it }?.let { "${it - s.loggedToday} ${goal.unit} today keeps you on track" }
            ?: "${(goal.daily - s.loggedToday).coerceAtLeast(1)} ${goal.unit} today"
        val where = goal.total?.let { "${s.progress} / $it" } ?: "${s.progress} so far"
        return "$ask · $where"
    }

    /** Where a new run starts: today, unless today already has a log, which belongs to the run just finished. */
    fun nextRunStart(loggedToday: Boolean, today: String): String =
        if (loggedToday) LocalDate.parse(today).plusDays(1).toString() else today

    private fun ceilDiv(a: Int, b: Int): Int = (a + b - 1) / b
}

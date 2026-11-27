package com.mesbesn.anchor.money

import com.mesbesn.anchor.data.JarGoal
import com.mesbesn.anchor.data.JarWeekLimit
import com.mesbesn.anchor.data.MoneyEntry
import java.time.LocalDate

/** Everything the Jar screen draws, computed in one place from what is stored. */
data class JarUi(
    /** False until the first goal is saved: the Jar has not started counting. */
    val started: Boolean,
    val balance: Long,
    val streak: Int,
    /** The week that closed most recently, if any has. */
    val lastWeek: JarWeek?,
    /** The week you are in, still open. */
    val week: Budget,
    val path: List<GoalProgress>,
    val shelf: List<JarGoal>,
    val fastFoodWeek: Long,
    /** The goal fast food is measured against: the first one not yet claimed. */
    val nextGoal: JarGoal?,
) {
    companion object {
        val EMPTY = JarUi(false, 0, 0, null, Budget(DEFAULT_WEEKLY_BUDGET, 0, 0, 7), emptyList(), emptyList(), 0, null)

        fun from(
            entries: List<MoneyEntry>,
            goals: List<JarGoal>,
            claimed: List<JarGoal>,
            limits: List<JarWeekLimit>,
            start: String?,
            weekly: Long,
            monthly: Long,
            today: LocalDate,
        ): JarUi {
            val known = limits.associate { it.weekStart to it.limitMinor }
            val state = start?.let {
                jarState(
                    entries = entries,
                    start = LocalDate.parse(it),
                    today = today,
                    claims = claimed.map { g -> JarClaim(claimDay(g.claimedAt!!), g.claimedPriceMinor ?: g.price) },
                    limitFor = { week -> known[week.toString()] ?: weekLimit(entries, weekly, monthly, week) },
                )
            }
            val balance = state?.balance ?: 0L
            return JarUi(
                started = start != null,
                balance = balance,
                streak = state?.streak ?: 0,
                lastWeek = state?.weeks?.lastOrNull(),
                week = budgetFor(entries, weekLimit(entries, weekly, monthly, today), today),
                path = goalPath(goals, balance),
                shelf = claimed,
                fastFoodWeek = fastFoodThisWeek(entries, today),
                nextGoal = nextGoal(goals),
            )
        }
    }
}

package com.mesbesn.anchor.money

import com.mesbesn.anchor.data.JarGoal
import com.mesbesn.anchor.data.MoneyEntry
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/*
 * The Jar, as arithmetic. Nothing here touches the database, so all of it is
 * checked by JarMathTest.
 *
 *  - Every closed week (Friday to Thursday, as the budget runs) adds what it
 *    did not spend of its limit, and takes away what it overspent. The Jar
 *    never goes below zero.
 *  - Claiming a goal takes its price out, on the day you claim it. Its margin
 *    stays in: that part is savings on top of the thing you bought.
 *  - The three goals stack. Slot 1 unlocks at its price + 300 ₺; slot 2 at
 *    that plus its own price + 500 ₺; slot 3 at that plus its price + 1.000 ₺.
 */

/** Fast food, junk: the spending the Jar exists to redirect. A spend category like any other. */
const val FAST_FOOD = "Fast food"

/** The margin each slot adds on top of its price, in minor units: +300, +500, +1.000 ₺. */
fun slotMargin(slot: Int): Long = when (slot) {
    1 -> 30_000L
    2 -> 50_000L
    else -> 100_000L
}

/** What a goal costs now: the shop's latest price once known, else the one you typed. */
val JarGoal.price: Long get() = currentPriceMinor ?: priceMinor

val JarGoal.isClaimed: Boolean get() = claimedAt != null

/** One closed week: what it was allowed, what it spent, and what that did to the Jar. */
data class JarWeek(val start: LocalDate, val limit: Long, val spent: Long) {
    /** Positive under the limit, negative over it. */
    val delta: Long get() = limit - spent
}

/** A claim as the Jar sees it: a price leaving on a day. */
data class JarClaim(val day: LocalDate, val amount: Long)

data class JarState(
    val balance: Long,
    /** Closed weeks, oldest first. */
    val weeks: List<JarWeek>,
    /** Closed weeks in a row, ending with the last one, that stayed within their limit. */
    val streak: Int,
)

/**
 * The Jar on [today], from the week [start] falls in.
 *
 * [limitFor] gives each closed week its limit (the one written when it
 * closed, else what it would be now). Weeks and claims are applied in the
 * order they happened: a week counts on the day after it ends, a claim on its
 * own day, so a claim made this week comes after every closed week.
 */
fun jarState(
    entries: List<MoneyEntry>,
    start: LocalDate,
    today: LocalDate,
    claims: List<JarClaim>,
    limitFor: (LocalDate) -> Long,
): JarState {
    val weeks = closedWeeks(start, today).map { week ->
        val last = week.plusDays(6).toString()
        val spent = entries
            .filter { it.isSpend && it.localDate >= week.toString() && it.localDate <= last }
            .sumOf { it.amountMinor }
        JarWeek(week, limitFor(week), spent)
    }

    // (day it lands, change): a week lands the day after its Thursday.
    val events = weeks.map { it.start.plusDays(7) to it.delta } + claims.map { it.day to -it.amount }
    var balance = 0L
    events.sortedBy { it.first }.forEach { (_, change) -> balance = (balance + change).coerceAtLeast(0) }

    val streak = weeks.asReversed().takeWhile { it.delta >= 0 }.size
    return JarState(balance, weeks, streak)
}

/** The start of every week from the one holding [start] that has fully ended by [today]. */
fun closedWeeks(start: LocalDate, today: LocalDate): List<LocalDate> {
    val current = weekStart(today)
    return generateSequence(weekStart(start)) { it.plusDays(7) }.takeWhile { it < current }.toList()
}

/** Where a goal stands on the path. */
enum class GoalStatus { LOCKED, UNLOCKED, CLAIMED }

data class GoalProgress(
    val goal: JarGoal,
    val margin: Long,
    /** What the Jar must hold for this goal; for a claimed one, what it took. */
    val threshold: Long,
    val status: GoalStatus,
    /** 0..1 toward [threshold]; 1 once unlocked or claimed. */
    val fraction: Float,
)

/**
 * The live goals in slot order, each with the amount the Jar needs before it
 * unlocks.
 *
 * Stacked: every unclaimed goal's threshold includes the ones before it. A
 * goal already claimed has left its price behind and kept its margin in, so
 * only its margin stays in the stack. Example, 2.800 / 1.000 / 4.000 ₺:
 * 3.100, 4.600, 9.600. Claim the first and the rest become 1.800 and 6.800.
 */
fun goalPath(goals: List<JarGoal>, balance: Long): List<GoalProgress> {
    var running = 0L
    return goals.sortedBy { it.slot }.map { goal ->
        val margin = slotMargin(goal.slot)
        if (goal.isClaimed) {
            running += margin
            GoalProgress(goal, margin, goal.claimedPriceMinor ?: goal.price, GoalStatus.CLAIMED, 1f)
        } else {
            running += goal.price + margin
            val unlocked = balance >= running
            GoalProgress(
                goal = goal,
                margin = margin,
                threshold = running,
                status = if (unlocked) GoalStatus.UNLOCKED else GoalStatus.LOCKED,
                fraction = if (unlocked) 1f else (balance.toFloat() / running.coerceAtLeast(1)).coerceIn(0f, 1f),
            )
        }
    }
}

/** What fast food cost in the week holding [today]. */
fun fastFoodThisWeek(entries: List<MoneyEntry>, today: LocalDate): Long {
    val start = weekStart(today).toString()
    val end = weekStart(today).plusDays(6).toString()
    return entries.filter { it.isSpend && it.category == FAST_FOOD && it.localDate in start..end }.sumOf { it.amountMinor }
}

/** The goal fast food is measured against: the first one not yet claimed. */
fun nextGoal(goals: List<JarGoal>): JarGoal? = goals.filter { !it.isClaimed }.minByOrNull { it.slot }

/** [amount] as a whole percentage of [goal]'s price, at least 1 for any spend. */
fun shareOf(amount: Long, goal: JarGoal): Int =
    if (amount <= 0) 0 else maxOf(1, Math.round(amount * 100.0 / goal.price.coerceAtLeast(1)).toInt())

/** A claim's day, read where you are standing. */
fun claimDay(at: Long): LocalDate = Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault()).toLocalDate()

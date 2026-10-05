package com.mesbesn.anchor.money

import com.mesbesn.anchor.data.BONUS
import com.mesbesn.anchor.data.CASHBACK
import com.mesbesn.anchor.data.Card
import com.mesbesn.anchor.data.Interval
import com.mesbesn.anchor.data.MoneyEntry
import com.mesbesn.anchor.data.Subscription
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.time.temporal.ChronoUnit

// ponytail: one currency, set here. Per-entry currencies if you ever hold another.
const val CURRENCY = "₺"

/** 123456 -> "1.234,56 ₺". Always two decimals, so a column of them lines up. */
fun formatMoney(minor: Long): String {
    val sign = if (minor < 0) "-" else ""
    val abs = kotlin.math.abs(minor)
    val whole = (abs / 100).toString().reversed().chunked(3).joinToString(".").reversed()
    return "$sign$whole,${(abs % 100).toString().padStart(2, '0')} $CURRENCY"
}

/** "12", "12.5" or "12,50" -> minor units. Null for anything else, zero included. */
fun parseMinor(text: String): Long? {
    val clean = text.trim().replace(',', '.')
    if (!Regex("^\\d{1,9}(\\.\\d{1,2})?$").matches(clean)) return null
    val (whole, frac) = clean.split('.').let { it[0] to it.getOrElse(1) { "" }.padEnd(2, '0') }
    return (whole.toLong() * 100 + frac.toLong()).takeIf { it > 0 }
}

fun endDate(sub: Subscription): LocalDate? =
    sub.endedAt?.let { Instant.ofEpochMilli(it).atZone(ZoneId.systemDefault()).toLocalDate() }

/**
 * The days in [month] on which [sub] is paid.
 *
 * Monthly and yearly follow the start day and clamp to a short month, so a
 * subscription begun on the 31st lands on the 30th or the 28th instead of
 * vanishing. Nothing is paid before its start date or on/after the day it was
 * ended.
 */
fun paymentsIn(sub: Subscription, month: YearMonth): List<LocalDate> {
    val start = LocalDate.parse(sub.startDate)
    val end = endDate(sub)
    val days = when (Interval.valueOf(sub.interval)) {
        Interval.WEEKLY -> (1..month.lengthOfMonth()).map { month.atDay(it) }
            .filter { ChronoUnit.DAYS.between(start, it).let { n -> n >= 0 && n % 7 == 0L } }
        Interval.MONTHLY -> listOf(month.atDay(minOf(start.dayOfMonth, month.lengthOfMonth())))
        Interval.YEARLY ->
            if (month.monthValue == start.monthValue) listOf(month.atDay(minOf(start.dayOfMonth, month.lengthOfMonth())))
            else emptyList()
    }
    return days.filter { !it.isBefore(start) && (end == null || it.isBefore(end)) }
}

/** The first payment on or after [from], or null once the subscription has ended. */
fun nextPayment(sub: Subscription, from: LocalDate): LocalDate? {
    var month = YearMonth.from(from)
    // A yearly one is at most a year away; a month past that means it ended.
    repeat(14) {
        paymentsIn(sub, month).firstOrNull { !it.isBefore(from) }?.let { return it }
        month = month.plusMonths(1)
    }
    return null
}

/**
 * Money is edited on the phone and on the website, and the newer edit wins on
 * both ends. Equal times keep what is already here, which is also what makes a
 * row that just came back from the server a no-op.
 */
fun remoteWins(localUpdatedAt: Long, remoteUpdatedAt: Long): Boolean = remoteUpdatedAt > localUpdatedAt

/** 1250 -> "12.50": an amount back into the text a field would hold, so editing starts from what was typed. */
fun minorToInput(minor: Long): String = "${minor / 100}.${(minor % 100).toString().padStart(2, '0')}"

data class MonthSummary(val income: Long, val spent: Long, val subscriptions: Long) {
    val net: Long get() = income - spent

    /** Net once the subscriptions due this month are paid. They are due, not noted, so they stay out of [spent]. */
    val afterSubscriptions: Long get() = net - subscriptions
}

/** Where a month's money went (or came from), biggest first. */
fun breakdown(entries: List<MoneyEntry>, month: YearMonth, income: Boolean, by: (MoneyEntry) -> String): List<Pair<String, Long>> =
    entries.filter { it.inMonth(month) && it.income == income }
        .groupBy(by)
        .map { (key, rows) -> key to rows.sumOf { it.amountMinor } }
        .sortedByDescending { it.second }

/** The weekly limit until one is set: 3000 TL. */
const val DEFAULT_WEEKLY_BUDGET = 300_000L

/**
 * A week's spending against its limit. Weeks run Saturday to Friday ([WEEK_STARTS_ON]).
 *
 * [todayLeft] spreads what the week had left at the start of today over the
 * days remaining (today included), then takes today's spending off. Overspend
 * one day and every later day's allowance shrinks, instead of the week just
 * reading "over". It goes negative rather than stopping at zero: overspending
 * should stay visible. Income never raises the limit.
 */
data class Budget(val limit: Long, val spentWeek: Long, val spentToday: Long, val daysLeft: Int) {
    val weekLeft: Long get() = limit - spentWeek
    val todayLeft: Long get() = (limit - (spentWeek - spentToday)) / daysLeft - spentToday
}

/** The budget week begins on this day and includes it. Saturday, so it runs Saturday to Friday. */
val WEEK_STARTS_ON: DayOfWeek = DayOfWeek.SATURDAY

/** The first day of the budget week that [date] falls in. */
fun weekStart(date: LocalDate): LocalDate =
    date.minusDays(((date.dayOfWeek.value - WEEK_STARTS_ON.value + 7) % 7).toLong())

fun budgetFor(entries: List<MoneyEntry>, limit: Long, today: LocalDate): Budget {
    val start = weekStart(today)
    val week = entries.filter { !it.income && it.localDate >= start.toString() && it.localDate <= start.plusDays(6).toString() }
    return Budget(
        limit = limit,
        spentWeek = week.sumOf { it.amountMinor },
        spentToday = week.filter { it.localDate == today.toString() }.sumOf { it.amountMinor },
        // Days since the week began: 0 on the start day, 6 on the day before the next one.
        daysLeft = 7 - java.time.temporal.ChronoUnit.DAYS.between(start, today).toInt(),
    )
}

/** One day of a week's spending: what was spent, in the order the entries come. */
data class DayReport(val date: LocalDate, val entries: List<MoneyEntry>) {
    val total: Long get() = entries.sumOf { it.amountMinor }
}

/**
 * The seven days of the week beginning [start], each with its spending. Income
 * is left out: this answers "where did the week's money go". Days with nothing
 * are kept, empty, so the week always reads as seven.
 */
fun weekReport(entries: List<MoneyEntry>, start: LocalDate): List<DayReport> =
    (0L..6L).map { offset ->
        val day = start.plusDays(offset)
        DayReport(day, entries.filter { !it.income && it.localDate == day.toString() })
    }

private fun MoneyEntry.inMonth(month: YearMonth) = localDate.startsWith(month.toString())

fun summarize(entries: List<MoneyEntry>, subs: List<Subscription>, month: YearMonth): MonthSummary {
    val mine = entries.filter { it.inMonth(month) }
    return MonthSummary(
        income = mine.filter { it.income }.sumOf { it.amountMinor },
        spent = mine.filter { !it.income }.sumOf { it.amountMinor },
        subscriptions = subs.sumOf { it.amountMinor * paymentsIn(it, month).size },
    )
}

/**
 * What a card did this month: spent on it, the cashback its percentage
 * implies, and the cashback/bonus income you actually noted against it.
 * The two differ on purpose -- the first is a promise, the second is money.
 */
data class CardSummary(val card: Card, val spent: Long, val expected: Long, val received: Long)

fun cardSummaries(cards: List<Card>, entries: List<MoneyEntry>, month: YearMonth): List<CardSummary> =
    cards.map { card ->
        val mine = entries.filter { it.inMonth(month) && it.account == card.name }
        val spent = mine.filter { !it.income }.sumOf { it.amountMinor }
        CardSummary(
            card = card,
            spent = spent,
            expected = Math.round(spent * card.cashbackPercent / 100.0),
            received = mine.filter { it.income && (it.category == CASHBACK || it.category == BONUS) }
                .sumOf { it.amountMinor },
        )
    }

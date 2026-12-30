package com.mesbesn.anchor.money

import com.mesbesn.anchor.data.Account
import com.mesbesn.anchor.data.AccountKind
import com.mesbesn.anchor.data.BONUS
import com.mesbesn.anchor.data.CASHBACK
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

/**
 * Spending is what leaves you: not income, and not a transfer, which only
 * moves money between two of your own accounts. Every budget and breakdown
 * here counts this and nothing else.
 */
val MoneyEntry.isSpend: Boolean get() = !income && toAccount == null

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

/** 1250 -> "12.50": an amount back into the text a field would hold, so editing starts from what was typed. Keeps a minus sign. */
fun minorToInput(minor: Long): String {
    val abs = kotlin.math.abs(minor)
    return "${if (minor < 0) "-" else ""}${abs / 100}.${(abs % 100).toString().padStart(2, '0')}"
}

/** An account balance as typed: like [parseMinor], but zero and a leading minus (a card's debt) are allowed. */
fun parseSignedMinor(text: String): Long? {
    val t = text.trim()
    val negative = t.startsWith("-")
    val body = if (negative) t.drop(1).trim() else t
    if (Regex("^0+([.,]0{0,2})?$").matches(body)) return 0
    val minor = parseMinor(body) ?: return null
    return if (negative) -minor else minor
}

data class MonthSummary(val income: Long, val spent: Long, val subscriptions: Long) {
    val net: Long get() = income - spent

    /** Net once the subscriptions due this month are paid. They are due, not noted, so they stay out of [spent]. */
    val afterSubscriptions: Long get() = net - subscriptions
}

/** Where a month's money went (or came from), biggest first. */
fun breakdown(entries: List<MoneyEntry>, month: YearMonth, income: Boolean, by: (MoneyEntry) -> String): List<Pair<String, Long>> =
    entries.filter { it.inMonth(month) && (if (income) it.income else it.isSpend) }
        .groupBy(by)
        .map { (key, rows) -> key to rows.sumOf { it.amountMinor } }
        .sortedByDescending { it.second }

/** The weekly limit until one is set: 3000 TL. */
const val DEFAULT_WEEKLY_BUDGET = 300_000L

/**
 * A week's spending against its limit. Weeks run Friday to Thursday ([WEEK_STARTS_ON]).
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

/** The budget week begins on this day and includes it. Friday, so it runs Friday to Thursday. */
val WEEK_STARTS_ON: DayOfWeek = DayOfWeek.FRIDAY

/** The first day of the budget week that [date] falls in. */
fun weekStart(date: LocalDate): LocalDate =
    date.minusDays(((date.dayOfWeek.value - WEEK_STARTS_ON.value + 7) % 7).toLong())

fun budgetFor(entries: List<MoneyEntry>, limit: Long, today: LocalDate): Budget {
    val start = weekStart(today)
    val week = entries.filter { it.isSpend && it.localDate >= start.toString() && it.localDate <= start.plusDays(6).toString() }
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
        DayReport(day, entries.filter { it.isSpend && it.localDate == day.toString() })
    }

private fun MoneyEntry.inMonth(month: YearMonth) = localDate.startsWith(month.toString())

fun summarize(entries: List<MoneyEntry>, subs: List<Subscription>, month: YearMonth): MonthSummary {
    val mine = entries.filter { it.inMonth(month) }
    return MonthSummary(
        income = mine.filter { it.income }.sumOf { it.amountMinor },
        spent = mine.filter { it.isSpend }.sumOf { it.amountMinor },
        subscriptions = subs.sumOf { it.amountMinor * paymentsIn(it, month).size },
    )
}

/**
 * What a card did this month: spent on it, the cashback its percentage
 * implies, and the cashback/bonus income you actually noted against it.
 * The two differ on purpose -- the first is a promise, the second is money.
 */
data class CardSummary(val card: Account, val spent: Long, val expected: Long, val received: Long)

fun cardSummaries(accounts: List<Account>, entries: List<MoneyEntry>, month: YearMonth): List<CardSummary> =
    accounts.filter { it.kind == AccountKind.CARD.name }.map { card ->
        val mine = entries.filter { it.inMonth(month) && it.account == card.name }
        val spent = mine.filter { it.isSpend }.sumOf { it.amountMinor }
        CardSummary(
            card = card,
            spent = spent,
            expected = Math.round(spent * card.cashbackPercent / 100.0),
            received = mine.filter { it.income && (it.category == CASHBACK || it.category == BONUS) }
                .sumOf { it.amountMinor },
        )
    }

/**
 * What this week may cost.
 *
 * With no monthly budget (0) it is the weekly one, as set. With one, the month
 * decides: what the month has left when the week begins is shared evenly over
 * the month's remaining days, and the week gets its days' worth. Overspend this
 * week and next week starts from less; underspend and it starts from more.
 *
 * A week that straddles two months takes each month's share for its own days.
 * Fixed for the week once it begins: spending inside the week moves "left
 * today", not the limit. Never below zero. Mirrored by weekLimit in the
 * website's lib/money.ts; check-money.mjs asserts the same numbers as the tests.
 */
fun weekLimit(entries: List<MoneyEntry>, weekly: Long, monthly: Long, today: LocalDate): Long {
    if (monthly <= 0) return weekly
    val start = weekStart(today)
    val days = (0L..6L).map { start.plusDays(it) }
    return days.groupBy { YearMonth.from(it) }.entries.sumOf { (month, ours) ->
        val from = if (YearMonth.from(start) == month) start else month.atDay(1)
        val daysLeft = month.lengthOfMonth() - from.dayOfMonth + 1
        val spentBefore = entries
            .filter { it.isSpend && it.inMonth(month) && it.localDate < start.toString() }
            .sumOf { it.amountMinor }
        (monthly - spentBefore).coerceAtLeast(0) * ours.size / daysLeft
    }
}

/** One account's money; [kind] is null for a name entries use that is no live account. */
data class Balance(val name: String, val kind: AccountKind?, val balance: Long)

/**
 * Every account's balance: its opening amount, plus income, minus spending,
 * with transfers moving money from one to the other. A name an entry uses that
 * is no live account still gets a row, so no money goes missing from the total.
 */
fun balances(accounts: List<Account>, entries: List<MoneyEntry>): List<Balance> {
    val byName = LinkedHashMap<String, Balance>()
    accounts.forEach { byName[it.name] = Balance(it.name, runCatching { AccountKind.valueOf(it.kind) }.getOrNull(), it.openingMinor) }
    fun move(name: String, by: Long) {
        val b = byName[name] ?: Balance(name, null, 0)
        byName[name] = b.copy(balance = b.balance + by)
    }
    entries.forEach {
        val to = it.toAccount
        if (to != null) {
            move(it.account, -it.amountMinor)
            move(to, it.amountMinor)
        } else {
            move(it.account, if (it.income) it.amountMinor else -it.amountMinor)
        }
    }
    return byName.values.toList()
}

/** A month's spending, one number per day of the month. */
fun spendByDay(entries: List<MoneyEntry>, month: YearMonth): List<Long> {
    val days = LongArray(month.lengthOfMonth())
    entries.filter { it.isSpend && it.inMonth(month) }.forEach { days[it.localDate.substring(8, 10).toInt() - 1] += it.amountMinor }
    return days.toList()
}

/**
 * Everything you hold, at the end of each day of [month]: the accounts' opening
 * amounts plus all income less all spending up to that day. Transfers cancel
 * out. Stops at [lastDay] (today, for the month you are in).
 */
fun worthByDay(accounts: List<Account>, entries: List<MoneyEntry>, month: YearMonth, lastDay: Int = month.lengthOfMonth()): List<Long> {
    fun net(e: MoneyEntry) = if (e.toAccount != null) 0L else if (e.income) e.amountMinor else -e.amountMinor
    var running = accounts.sumOf { it.openingMinor }
    val daily = LongArray(month.lengthOfMonth())
    val first = month.atDay(1).toString()
    entries.forEach {
        if (it.localDate < first) running += net(it)
        else if (it.inMonth(month)) daily[it.localDate.substring(8, 10).toInt() - 1] += net(it)
    }
    return daily.take(lastDay).map { running += it; running }
}

/** One movement on an account: what it changed the balance by, and the balance it left. */
data class AccountMove(val entry: MoneyEntry, val change: Long, val after: Long)

/**
 * One account's whole history, newest first. [entries] come newest first, as
 * they are listed everywhere. The first row's [AccountMove.after] is the
 * balance now, the same figure [balances] gives; with no rows it is the
 * opening amount.
 */
fun accountMoves(name: String, opening: Long, entries: List<MoneyEntry>): List<AccountMove> {
    var after = opening
    return entries.filter { it.account == name || it.toAccount == name }
        .asReversed()
        .map { e ->
            val arrives = if (e.toAccount != null) e.toAccount == name else e.income
            val change = if (arrives) e.amountMinor else -e.amountMinor
            after += change
            AccountMove(e, change, after)
        }
        .asReversed()
}

/** What an account held at the end of each day of [month], from its [accountMoves]. Stops at [lastDay]. */
fun accountByDay(moves: List<AccountMove>, opening: Long, month: YearMonth, lastDay: Int = month.lengthOfMonth()): List<Long> =
    (1..lastDay).map { d ->
        val day = month.atDay(d).toString()
        moves.firstOrNull { it.entry.localDate <= day }?.after ?: opening
    }

data class MonthTotal(val month: YearMonth, val income: Long, val spent: Long)

/** Income and spending for each of [months], in the order given. */
fun monthTotals(entries: List<MoneyEntry>, months: List<YearMonth>): List<MonthTotal> =
    months.map { month ->
        val mine = entries.filter { it.inMonth(month) }
        MonthTotal(month, mine.filter { it.income }.sumOf { it.amountMinor }, mine.filter { it.isSpend }.sumOf { it.amountMinor })
    }

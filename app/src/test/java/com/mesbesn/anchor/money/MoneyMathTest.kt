package com.mesbesn.anchor.money

import com.mesbesn.anchor.data.Card
import com.mesbesn.anchor.data.MoneyEntry
import com.mesbesn.anchor.data.Subscription
import java.time.LocalDate
import java.time.YearMonth
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class MoneyMathTest {

    private fun sub(interval: String, start: String, endedAt: Long? = null, amount: Long = 10_000) =
        Subscription(name = "x", amountMinor = amount, interval = interval, startDate = start, account = "Cash", endedAt = endedAt)

    private fun entry(minor: Long, income: Boolean, date: String, category: String = "Misc", account: String = "Cash") =
        MoneyEntry(amountMinor = minor, income = income, category = category, account = account, note = null, localDate = date, createdAt = 0)

    @Test
    fun `parse accepts comma and dot and rejects junk`() {
        assertEquals(1250L, parseMinor("12,50"))
        assertEquals(1250L, parseMinor("12.5"))
        assertEquals(1200L, parseMinor("12"))
        assertNull(parseMinor("0"))
        assertNull(parseMinor("-5"))
        assertNull(parseMinor("1.234,50"))
        assertNull(parseMinor(""))
    }

    @Test
    fun `format groups thousands and pads cents`() {
        assertEquals("0,05 $CURRENCY", formatMoney(5))
        assertEquals("1.234,50 $CURRENCY", formatMoney(123_450))
        assertEquals("-12,00 $CURRENCY", formatMoney(-1200))
    }

    @Test
    fun `monthly on the 31st clamps to a short month`() {
        val s = sub("MONTHLY", "2026-01-31")
        assertEquals(listOf(LocalDate.of(2026, 2, 28)), paymentsIn(s, YearMonth.of(2026, 2)))
        assertEquals(listOf(LocalDate.of(2026, 4, 30)), paymentsIn(s, YearMonth.of(2026, 4)))
        assertEquals(listOf(LocalDate.of(2026, 3, 31)), paymentsIn(s, YearMonth.of(2026, 3)))
    }

    @Test
    fun `nothing is paid before the start date`() {
        val s = sub("MONTHLY", "2026-06-15")
        assertEquals(emptyList<LocalDate>(), paymentsIn(s, YearMonth.of(2026, 5)))
        assertEquals(listOf(LocalDate.of(2026, 6, 15)), paymentsIn(s, YearMonth.of(2026, 6)))
    }

    @Test
    fun `weekly lands every seven days from the start`() {
        val s = sub("WEEKLY", "2026-10-02") // a Friday
        assertEquals(
            listOf(2, 9, 16, 23, 30).map { LocalDate.of(2026, 10, it) },
            paymentsIn(s, YearMonth.of(2026, 10)),
        )
    }

    @Test
    fun `yearly only shows in its own month, and clamps a leap day`() {
        val s = sub("YEARLY", "2024-02-29")
        assertEquals(emptyList<LocalDate>(), paymentsIn(s, YearMonth.of(2026, 3)))
        assertEquals(listOf(LocalDate.of(2026, 2, 28)), paymentsIn(s, YearMonth.of(2026, 2)))
        assertEquals(listOf(LocalDate.of(2028, 2, 29)), paymentsIn(s, YearMonth.of(2028, 2)))
    }

    @Test
    fun `next payment looks across a month boundary and gives up when ended`() {
        val s = sub("MONTHLY", "2026-01-05")
        assertEquals(LocalDate.of(2026, 11, 5), nextPayment(s, LocalDate.of(2026, 10, 20)))
        assertEquals(LocalDate.of(2026, 10, 5), nextPayment(s, LocalDate.of(2026, 10, 5)))

        val ended = sub("MONTHLY", "2026-01-05", endedAt = 1_000L) // 1970: ended long before start
        assertNull(nextPayment(ended, LocalDate.of(2026, 10, 1)))
    }

    @Test
    fun `month summary separates income, spend and subscriptions`() {
        val entries = listOf(
            entry(500_000, true, "2026-10-01"),
            entry(12_000, false, "2026-10-03"),
            entry(3_000, false, "2026-10-09"),
            entry(99_999, false, "2026-09-30"), // another month
        )
        val s = summarize(entries, listOf(sub("MONTHLY", "2026-01-05", amount = 25_000)), YearMonth.of(2026, 10))
        assertEquals(500_000L, s.income)
        assertEquals(15_000L, s.spent)
        assertEquals(25_000L, s.subscriptions)
        assertEquals(485_000L, s.net)
    }

    @Test
    fun `card summary promises percent of spend and counts cashback actually received`() {
        val card = Card(name = "Visa", cashbackPercent = 2.5)
        val entries = listOf(
            entry(40_000, false, "2026-10-02", account = "Visa"),
            entry(10_000, false, "2026-10-05", account = "Cash"), // not this card
            entry(750, true, "2026-10-06", category = "Cashback", account = "Visa"),
            entry(5_000, true, "2026-10-07", category = "Salary", account = "Visa"), // not cashback
        )
        val c = cardSummaries(listOf(card), entries, YearMonth.of(2026, 10)).single()
        assertEquals(40_000L, c.spent)
        assertEquals(1_000L, c.expected)
        assertEquals(750L, c.received)
    }

    @Test
    fun `minorToInput round-trips through parseMinor`() {
        listOf(5L, 100L, 1250L, 123_456L).forEach { assertEquals(it, parseMinor(minorToInput(it))) }
    }

    // The budget week runs Saturday to Friday. 2026-10-03 is a Saturday.
    private val saturday = LocalDate.of(2026, 10, 3)

    @Test
    fun `budget on Saturday spreads the week over seven days`() {
        val b = budgetFor(emptyList(), 300_000, saturday)
        assertEquals(7, b.daysLeft)
        assertEquals(300_000L, b.weekLeft)
        assertEquals(42_857L, b.todayLeft)
    }

    @Test
    fun `spending today lowers today but not the later days' share`() {
        val b = budgetFor(listOf(entry(10_000, false, "2026-10-03")), 300_000, saturday)
        assertEquals(290_000L, b.weekLeft)
        assertEquals(42_857L - 10_000, b.todayLeft)
    }

    @Test
    fun `yesterday's overspend shrinks today's allowance`() {
        val sunday = saturday.plusDays(1)
        val b = budgetFor(listOf(entry(120_000, false, "2026-10-03")), 300_000, sunday)
        assertEquals(6, b.daysLeft)
        assertEquals(30_000L, b.todayLeft) // (300_000 - 120_000) / 6
    }

    @Test
    fun `friday has one day left, the previous week and income do not count`() {
        val friday = saturday.plusDays(6)
        val entries = listOf(
            entry(50_000, false, "2026-10-02"), // the Friday before: last week
            entry(999_999, true, "2026-10-06"), // income
            entry(100_000, false, "2026-10-08"),
        )
        val b = budgetFor(entries, 300_000, friday)
        assertEquals(1, b.daysLeft)
        assertEquals(100_000L, b.spentWeek)
        assertEquals(200_000L, b.todayLeft)
    }

    @Test
    fun `the week turns over on Saturday, not Monday`() {
        // Friday and the Monday after it are the same week; the next Saturday is a new one.
        val entries = listOf(entry(70_000, false, "2026-10-05")) // a Monday
        assertEquals(70_000L, budgetFor(entries, 300_000, LocalDate.of(2026, 10, 9)).spentWeek) // Friday
        assertEquals(5, budgetFor(entries, 300_000, LocalDate.of(2026, 10, 5)).daysLeft) // Monday: Mon..Fri
        assertEquals(0L, budgetFor(entries, 300_000, LocalDate.of(2026, 10, 10)).spentWeek) // next Saturday
        assertEquals(7, budgetFor(entries, 300_000, LocalDate.of(2026, 10, 10)).daysLeft)
    }

    @Test
    fun `the week report has seven days, spending only, grouped by day`() {
        val entries = listOf(
            entry(28_550, false, "2026-10-03", category = "Food"),
            entry(5_000, false, "2026-10-03", category = "Transport"),
            entry(94_000, false, "2026-10-05", category = "Shopping"),
            entry(999_999, true, "2026-10-04", category = "Salary"), // income: left out
            entry(7_000, false, "2026-10-10", category = "Food"), // next week: left out
            entry(1_000, false, "2026-10-02", category = "Food"), // last week: left out
        )
        val days = weekReport(entries, weekStart(LocalDate.of(2026, 10, 6)))
        assertEquals(7, days.size)
        assertEquals(LocalDate.of(2026, 10, 3), days.first().date)
        assertEquals(LocalDate.of(2026, 10, 9), days.last().date)
        assertEquals(listOf(33_550L, 0L, 94_000L, 0L, 0L, 0L, 0L), days.map { it.total })
        assertEquals(listOf("Food", "Transport"), days[0].entries.map { it.category })
        assertEquals(budgetFor(entries, 300_000, LocalDate.of(2026, 10, 6)).spentWeek, days.sumOf { it.total })
    }

    @Test
    fun `over budget goes negative instead of stopping at zero`() {
        val b = budgetFor(listOf(entry(350_000, false, "2026-10-03")), 300_000, saturday)
        assertEquals(-50_000L, b.weekLeft)
        assertEquals(true, b.todayLeft < 0)
    }

    @Test
    fun `breakdown groups a month's spending, biggest first, and ignores income`() {
        val entries = listOf(
            entry(1_000, false, "2026-10-01", category = "Food"),
            entry(5_000, false, "2026-10-02", category = "Bills"),
            entry(2_000, false, "2026-10-03", category = "Food"),
            entry(9_000, true, "2026-10-03", category = "Salary"),
            entry(7_000, false, "2026-09-30", category = "Food"),
        )
        assertEquals(listOf("Bills" to 5_000L, "Food" to 3_000L), breakdown(entries, YearMonth.of(2026, 10), income = false) { it.category })
    }

    @Test
    fun `after subscriptions takes them off the net`() {
        val s = summarize(listOf(entry(100_000, true, "2026-10-01")), listOf(sub("MONTHLY", "2026-01-05", amount = 25_000)), YearMonth.of(2026, 10))
        assertEquals(75_000L, s.afterSubscriptions)
    }

    @Test
    fun `the newer edit wins, in either direction, and a tie keeps what is here`() {
        assertEquals(true, remoteWins(localUpdatedAt = 1_000, remoteUpdatedAt = 2_000))
        assertEquals(false, remoteWins(localUpdatedAt = 2_000, remoteUpdatedAt = 1_000))
        // The row this phone just pushed comes straight back with the same time: no-op.
        assertEquals(false, remoteWins(localUpdatedAt = 2_000, remoteUpdatedAt = 2_000))
        // A row that predates sync has time 0 on a fresh phone and always yields.
        assertEquals(true, remoteWins(localUpdatedAt = 0, remoteUpdatedAt = 1))
    }
}

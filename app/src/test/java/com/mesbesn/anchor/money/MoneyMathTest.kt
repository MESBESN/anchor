package com.mesbesn.anchor.money

import com.mesbesn.anchor.data.Account
import com.mesbesn.anchor.data.AccountKind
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

    private fun transfer(minor: Long, date: String, from: String, to: String) =
        MoneyEntry(amountMinor = minor, income = false, category = "Transfer", account = from, toAccount = to, note = null, localDate = date, createdAt = 0)

    private fun account(name: String, kind: AccountKind, opening: Long = 0, percent: Double = 0.0) =
        Account(name = name, kind = kind.name, openingMinor = opening, cashbackPercent = percent)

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
            transfer(70_000, "2026-10-04", "Bank", "Cash"), // moves money, spends none
        )
        val s = summarize(entries, listOf(sub("MONTHLY", "2026-01-05", amount = 25_000)), YearMonth.of(2026, 10))
        assertEquals(500_000L, s.income)
        assertEquals(15_000L, s.spent)
        assertEquals(25_000L, s.subscriptions)
        assertEquals(485_000L, s.net)
    }

    @Test
    fun `card summary promises percent of spend and counts cashback actually received`() {
        val card = account("Visa", AccountKind.CARD, percent = 2.5)
        val entries = listOf(
            entry(40_000, false, "2026-10-02", account = "Visa"),
            entry(10_000, false, "2026-10-05", account = "Cash"), // not this card
            entry(750, true, "2026-10-06", category = "Cashback", account = "Visa"),
            entry(5_000, true, "2026-10-07", category = "Salary", account = "Visa"), // not cashback
            transfer(40_000, "2026-10-08", "Bank", "Visa"), // paying it off is not spending on it
        )
        // Only card accounts get a cashback summary.
        val c = cardSummaries(listOf(card, account("Bank", AccountKind.BANK)), entries, YearMonth.of(2026, 10)).single()
        assertEquals(40_000L, c.spent)
        assertEquals(1_000L, c.expected)
        assertEquals(750L, c.received)
    }

    @Test
    fun `minorToInput round-trips through parseMinor`() {
        listOf(5L, 100L, 1250L, 123_456L).forEach { assertEquals(it, parseMinor(minorToInput(it))) }
    }

    // The budget week runs Friday to Thursday. 2026-10-02 is a Friday.
    private val friday = LocalDate.of(2026, 10, 2)

    @Test
    fun `budget on Friday spreads the week over seven days`() {
        val b = budgetFor(emptyList(), 300_000, friday)
        assertEquals(7, b.daysLeft)
        assertEquals(300_000L, b.weekLeft)
        assertEquals(42_857L, b.todayLeft)
    }

    @Test
    fun `spending today lowers today but not the later days' share`() {
        val b = budgetFor(listOf(entry(10_000, false, "2026-10-02")), 300_000, friday)
        assertEquals(290_000L, b.weekLeft)
        assertEquals(42_857L - 10_000, b.todayLeft)
    }

    @Test
    fun `yesterday's overspend shrinks today's allowance`() {
        val saturday = friday.plusDays(1)
        val b = budgetFor(listOf(entry(120_000, false, "2026-10-02")), 300_000, saturday)
        assertEquals(6, b.daysLeft)
        assertEquals(30_000L, b.todayLeft) // (300_000 - 120_000) / 6
    }

    @Test
    fun `thursday has one day left, the previous week and income do not count`() {
        val thursday = friday.plusDays(6)
        val entries = listOf(
            entry(50_000, false, "2026-10-01"), // the Thursday before: last week
            entry(999_999, true, "2026-10-05"), // income
            entry(100_000, false, "2026-10-07"),
        )
        val b = budgetFor(entries, 300_000, thursday)
        assertEquals(1, b.daysLeft)
        assertEquals(100_000L, b.spentWeek)
        assertEquals(200_000L, b.todayLeft)
    }

    @Test
    fun `the week turns over on Friday, not Monday`() {
        // Thursday and the Monday before it are the same week; the next Friday is a new one.
        val entries = listOf(entry(70_000, false, "2026-10-05")) // a Monday
        assertEquals(70_000L, budgetFor(entries, 300_000, LocalDate.of(2026, 10, 8)).spentWeek) // Thursday
        assertEquals(4, budgetFor(entries, 300_000, LocalDate.of(2026, 10, 5)).daysLeft) // Monday: Mon..Thu
        assertEquals(0L, budgetFor(entries, 300_000, LocalDate.of(2026, 10, 9)).spentWeek) // next Friday
        assertEquals(7, budgetFor(entries, 300_000, LocalDate.of(2026, 10, 9)).daysLeft)
    }

    @Test
    fun `the week report has seven days, spending only, grouped by day`() {
        val entries = listOf(
            entry(28_550, false, "2026-10-02", category = "Food"),
            entry(5_000, false, "2026-10-02", category = "Transport"),
            entry(94_000, false, "2026-10-04", category = "Shopping"),
            entry(999_999, true, "2026-10-03", category = "Salary"), // income: left out
            entry(7_000, false, "2026-10-09", category = "Food"), // next week: left out
            entry(1_000, false, "2026-10-01", category = "Food"), // last week: left out
            transfer(60_000, "2026-10-03", "Bank", "Cash"), // a transfer: left out
        )
        val days = weekReport(entries, weekStart(LocalDate.of(2026, 10, 6)))
        assertEquals(7, days.size)
        assertEquals(LocalDate.of(2026, 10, 2), days.first().date)
        assertEquals(LocalDate.of(2026, 10, 8), days.last().date)
        assertEquals(listOf(33_550L, 0L, 94_000L, 0L, 0L, 0L, 0L), days.map { it.total })
        assertEquals(listOf("Food", "Transport"), days[0].entries.map { it.category })
        assertEquals(budgetFor(entries, 300_000, LocalDate.of(2026, 10, 6)).spentWeek, days.sumOf { it.total })
    }

    @Test
    fun `over budget goes negative instead of stopping at zero`() {
        val b = budgetFor(listOf(entry(350_000, false, "2026-10-02")), 300_000, friday)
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
            transfer(8_000, "2026-10-03", "Bank", "Cash"),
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

    // The week's limit from a monthly budget. October 2026 has 31 days. The
    // same numbers are asserted in the website's check-money.mjs.

    @Test
    fun `no monthly budget leaves the weekly one as set`() {
        assertEquals(300_000L, weekLimit(listOf(entry(999_999, false, "2026-10-01")), 300_000, 0, LocalDate.of(2026, 10, 5)))
    }

    @Test
    fun `a week inside the month gets its days' share of what the month had left`() {
        val entries = listOf(
            entry(100_000, false, "2026-10-01"),
            transfer(50_000, "2026-10-01", "Bank", "Cash"), // not spending
            entry(500_000, true, "2026-10-01"), // income never raises a budget
            entry(80_000, false, "2026-10-04"), // inside the week: moves "left today", not the limit
        )
        assertEquals(700_000L, weekLimit(entries, 300_000, 3_100_000, LocalDate.of(2026, 10, 5))) // 3_000_000 * 7 / 30
    }

    @Test
    fun `a week straddling two months takes each month's share for its own days`() {
        val straddle = listOf(entry(2_000_000, false, "2026-09-10"))
        assertEquals(LocalDate.of(2026, 9, 25), weekStart(LocalDate.of(2026, 10, 1)))
        assertEquals(1_000_000L + 96_774L, weekLimit(straddle, 300_000, 3_000_000, LocalDate.of(2026, 10, 1)))
    }

    @Test
    fun `a blown month gives the rest of it nothing, never a negative limit`() {
        assertEquals(0L, weekLimit(listOf(entry(4_000_000, false, "2026-10-01")), 300_000, 3_000_000, LocalDate.of(2026, 10, 5)))
    }

    @Test
    fun `balances follow income, spending and transfers, and keep names no account has`() {
        val accounts = listOf(
            account("Cash", AccountKind.CASH, 50_000),
            account("Bank A", AccountKind.BANK, 1_000_000),
            account("Card", AccountKind.CARD, -150_000),
        )
        val entries = listOf(
            entry(500_000, true, "2026-10-01", account = "Bank A"),
            entry(20_000, false, "2026-10-02", account = "Cash"),
            transfer(100_000, "2026-10-02", "Bank A", "Cash"),
            entry(30_000, false, "2026-10-03", account = "Card"),
            transfer(150_000, "2026-10-04", "Bank A", "Card"),
            entry(5_000, false, "2026-10-04", account = "Old"),
        )
        assertEquals(
            listOf(
                Balance("Cash", AccountKind.CASH, 130_000),
                Balance("Bank A", AccountKind.BANK, 1_250_000),
                Balance("Card", AccountKind.CARD, -30_000),
                Balance("Old", null, -5_000),
            ),
            balances(accounts, entries),
        )

        val worth = worthByDay(
            accounts,
            listOf(
                entry(100_000, true, "2026-09-30"),
                entry(10_000, false, "2026-10-02"),
                transfer(40_000, "2026-10-02", "Bank A", "Cash"),
                entry(5_000, true, "2026-10-03"),
            ),
            YearMonth.of(2026, 10),
            3,
        )
        assertEquals(listOf(1_000_000L, 990_000L, 995_000L), worth)

        val daily = spendByDay(listOf(entry(10_000, false, "2026-10-02"), transfer(9_000, "2026-10-02", "Bank A", "Cash")), YearMonth.of(2026, 10))
        assertEquals(31, daily.size)
        assertEquals(10_000L, daily[1])
        assertEquals(
            listOf(MonthTotal(YearMonth.of(2026, 9), 7_000, 0), MonthTotal(YearMonth.of(2026, 10), 0, 2_000)),
            monthTotals(
                listOf(entry(7_000, true, "2026-09-03"), entry(2_000, false, "2026-10-01"), transfer(1, "2026-10-01", "A", "B")),
                listOf(YearMonth.of(2026, 9), YearMonth.of(2026, 10)),
            ),
        )
    }

    @Test
    fun `an account's history is newest first, each with the balance it left`() {
        val entries = listOf(
            transfer(150_000, "2026-10-04", "Bank A", "Card"),
            entry(20_000, false, "2026-10-02", account = "Cash"),
            transfer(100_000, "2026-10-02", "Bank A", "Cash"),
            entry(500_000, true, "2026-09-30", account = "Bank A"),
        )
        val bank = accountMoves("Bank A", 1_000_000, entries)
        assertEquals(listOf(-150_000L to 1_250_000L, -100_000L to 1_400_000L, 500_000L to 1_500_000L), bank.map { it.change to it.after })
        assertEquals(listOf(-20_000L to 130_000L, 100_000L to 150_000L), accountMoves("Cash", 50_000, entries).map { it.change to it.after })
        assertEquals(listOf(0L), accountMoves("Card", -150_000, entries).map { it.after })
        assertEquals(emptyList<AccountMove>(), accountMoves("Unused", 5, entries))
        assertEquals(bank.first().after, balances(listOf(account("Bank A", AccountKind.BANK, 1_000_000)), entries).first().balance)
        assertEquals(listOf(1_500_000L, 1_400_000L, 1_400_000L, 1_250_000L), accountByDay(bank, 1_000_000, YearMonth.of(2026, 10), 4))
        assertEquals(1_000_000L, accountByDay(bank, 1_000_000, YearMonth.of(2026, 9))[28])
        assertEquals(listOf(5L, 5L), accountByDay(emptyList(), 5, YearMonth.of(2026, 10), 2))
    }

    @Test
    fun `signed amounts allow zero and a card's debt`() {
        assertEquals(-150_000L, parseSignedMinor("-1500"))
        assertEquals(0L, parseSignedMinor("0"))
        assertEquals(0L, parseSignedMinor("0,00"))
        assertEquals(1250L, parseSignedMinor("12,5"))
        listOf("", "abc", "--5", "1.234,50").forEach { assertNull(it, parseSignedMinor(it)) }
        listOf(-150_000L, -5L, 0L, 1250L).forEach { assertEquals(it, parseSignedMinor(minorToInput(it))) }
    }
}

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
}

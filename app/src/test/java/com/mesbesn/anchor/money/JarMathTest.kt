package com.mesbesn.anchor.money

import com.mesbesn.anchor.data.JarGoal
import com.mesbesn.anchor.data.MoneyEntry
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * The Jar's arithmetic. Weeks run Friday to Thursday: 2026-11-06, -13, -20
 * and -27 are Fridays, so on Friday the 27th three weeks have closed.
 */
class JarMathTest {

    private val tl = 100L
    private val limit = 3_000 * tl

    private fun spend(lira: Long, date: String, category: String = "Food") =
        MoneyEntry(amountMinor = lira * tl, income = false, category = category, account = "Cash", note = null, localDate = date, createdAt = 0)

    private fun income(lira: Long, date: String) =
        MoneyEntry(amountMinor = lira * tl, income = true, category = "Salary", account = "Cash", note = null, localDate = date, createdAt = 0)

    private fun goal(slot: Int, lira: Long, claimed: Boolean = false, current: Long? = null) =
        JarGoal(
            id = slot.toLong(),
            slot = slot,
            name = "g$slot",
            priceMinor = lira * tl,
            link = null,
            photoPath = null,
            createdAt = 0,
            currentPriceMinor = current?.let { it * tl },
            claimedAt = if (claimed) 1 else null,
            claimedPriceMinor = if (claimed) lira * tl else null,
        )

    private fun state(entries: List<MoneyEntry>, start: String, today: String, claims: List<JarClaim> = emptyList()) =
        jarState(entries, LocalDate.parse(start), LocalDate.parse(today), claims) { limit }

    @Test
    fun `margins are 300, 500 and 1000 by slot`() {
        assertEquals(300 * tl, slotMargin(1))
        assertEquals(500 * tl, slotMargin(2))
        assertEquals(1_000 * tl, slotMargin(3))
    }

    @Test
    fun `thresholds stack in slot order`() {
        val path = goalPath(listOf(goal(3, 4_000), goal(1, 2_800), goal(2, 1_000)), balance = 0)
        assertEquals(listOf(1, 2, 3), path.map { it.goal.slot })
        assertEquals(listOf(3_100 * tl, 4_600 * tl, 9_600 * tl), path.map { it.threshold })
    }

    @Test
    fun `a claimed goal leaves only its margin in the stack`() {
        val path = goalPath(listOf(goal(1, 2_800, claimed = true), goal(2, 1_000), goal(3, 4_000)), balance = 620 * tl)
        assertEquals(GoalStatus.CLAIMED, path[0].status)
        assertEquals(1_800 * tl, path[1].threshold)
        assertEquals(6_800 * tl, path[2].threshold)
    }

    @Test
    fun `a goal unlocks exactly at its threshold`() {
        val below = goalPath(listOf(goal(1, 2_800)), balance = 3_099 * tl).single()
        val at = goalPath(listOf(goal(1, 2_800)), balance = 3_100 * tl).single()
        assertEquals(GoalStatus.LOCKED, below.status)
        assertEquals(GoalStatus.UNLOCKED, at.status)
        assertEquals(1f, at.fraction)
    }

    @Test
    fun `a dropped price counts and brings the threshold down`() {
        val path = goalPath(listOf(goal(1, 2_800, current = 2_380)), balance = 2_700 * tl)
        assertEquals(2_680 * tl, path.single().threshold)
        assertEquals(GoalStatus.UNLOCKED, path.single().status)
    }

    @Test
    fun `closed weeks add what was left and take what was overspent`() {
        val entries = listOf(
            spend(2_380, "2026-11-08"), // week of the 6th: +620
            spend(3_400, "2026-11-15"), // week of the 13th: -400
            spend(1_000, "2026-11-21"), // week of the 20th: +2000
            income(50_000, "2026-11-10"), // income never fills the Jar
        )
        val jar = state(entries, start = "2026-11-06", today = "2026-11-27")
        assertEquals(listOf(620 * tl, -400 * tl, 2_000 * tl), jar.weeks.map { it.delta })
        assertEquals(2_220 * tl, jar.balance)
        assertEquals(1, jar.streak)
    }

    @Test
    fun `the jar never goes below zero`() {
        val entries = listOf(spend(3_500, "2026-11-07"), spend(2_380, "2026-11-14"))
        val jar = state(entries, start = "2026-11-06", today = "2026-11-20")
        // -500 stops at 0, then +620: not 120.
        assertEquals(620 * tl, jar.balance)
    }

    @Test
    fun `the open week does not count until it closes`() {
        val entries = listOf(spend(100, "2026-11-27"))
        assertEquals(0, state(entries, start = "2026-11-27", today = "2026-11-29").weeks.size)
        // On the Friday after, it has closed: 3000 - 100.
        assertEquals(2_900 * tl, state(entries, start = "2026-11-27", today = "2026-12-04").balance)
    }

    @Test
    fun `starting mid-week banks the whole week`() {
        val jar = state(listOf(spend(500, "2026-11-07")), start = "2026-11-11", today = "2026-11-13")
        assertEquals(LocalDate.parse("2026-11-06"), jar.weeks.single().start)
        assertEquals(2_500 * tl, jar.balance)
    }

    @Test
    fun `a claim comes out on its day, between the weeks around it`() {
        // +3000 lands on the 13th, the claim takes 2800 on the 15th, then the
        // week of the 13th overspends by 500: 200 - 500 stops at 0.
        val entries = listOf(spend(3_500, "2026-11-14"))
        val jar = state(entries, start = "2026-11-06", today = "2026-11-20", claims = listOf(JarClaim(LocalDate.parse("2026-11-15"), 2_800 * tl)))
        assertEquals(0, jar.balance)
        assertEquals(0, jar.streak)
    }

    @Test
    fun `streak counts the latest weeks under the limit`() {
        val entries = listOf(spend(3_100, "2026-11-07"), spend(100, "2026-11-14"), spend(3_000, "2026-11-21"))
        assertEquals(2, state(entries, start = "2026-11-06", today = "2026-11-27").streak)
    }

    @Test
    fun `fast food this week and its share of the next goal`() {
        val entries = listOf(
            spend(185, "2026-11-27", FAST_FOOD),
            spend(300, "2026-11-28", FAST_FOOD),
            spend(999, "2026-11-28", "Food"),
            spend(400, "2026-11-26", FAST_FOOD), // last week
        )
        assertEquals(485 * tl, fastFoodThisWeek(entries, LocalDate.parse("2026-11-29")))
        val goals = listOf(goal(1, 2_800, claimed = true), goal(2, 1_000))
        val next = nextGoal(goals)!!
        assertEquals(2, next.slot)
        assertEquals(19, shareOf(185 * tl, next))
        assertEquals(1, shareOf(1, next))
        assertNull(nextGoal(listOf(goal(1, 10, claimed = true))))
    }
}

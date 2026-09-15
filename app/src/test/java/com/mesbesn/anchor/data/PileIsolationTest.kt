package com.mesbesn.anchor.data

import java.io.File
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The pile must never reach the queue.
 *
 * A candidate is something written down and not taken on -- a sentence you
 * agreed with rather than a mistake you paid for. If one reached the
 * scheduler, the app would start reviewing you on a lesson you never agreed
 * to learn, and nothing about the screen would look wrong: it would be a
 * perfectly ordinary review of a quote you once liked.
 *
 * That makes it exactly the class of bug worth spending a strange test on.
 *
 * It reads the DAO source rather than running queries, which is unusual and
 * deliberate. Room's @Query annotations are not retained at runtime, and the
 * alternative -- an in-memory database -- would be an instrumentation test
 * that does not run in this suite. The thing actually at risk is a query
 * written or edited without the filter, and that is a property of the source,
 * so the source is what is checked.
 */
class PileIsolationTest {

    private val dao: String by lazy {
        val path = "src/main/java/com/mesbesn/anchor/data/AnchorDao.kt"
        val file = File(path).takeIf { it.exists() } ?: File("app/$path")
        file.readText()
    }

    /** Every query the queue selects through has to exclude candidates. */
    @Test
    fun `queue queries filter out candidates`() {
        val guarded = listOf(
            // The head of the queue.
            "nextDue",
            // The badge, which would otherwise promise a review that never came.
            "dueCount",
            // The back of the intake line, which decides where a new entry lands.
            "lastIntakeSlot",
            // Everything the entry lists are built from.
            "allEntries",
        )

        for (name in guarded) {
            val at = dao.indexOf("fun $name")
            assertTrue("$name is missing from the dao", at > 0)

            // The annotation sits above the declaration; take the block
            // between the previous @Query and the function.
            val queryAt = dao.lastIndexOf("@Query", at)
            assertTrue("$name has no @Query", queryAt > 0)
            val sql = dao.substring(queryAt, at)

            assertTrue(
                "$name feeds the review queue and does not filter on committedAt. " +
                    "A candidate reaching the scheduler is the app reviewing you on " +
                    "something you never took on.",
                sql.contains("committedAt IS NOT NULL"),
            )
        }
    }

    /** And the pile itself has to be the other side of exactly that line. */
    @Test
    fun `the pile is only candidates`() {
        val at = dao.indexOf("fun pile")
        assertTrue("the pile query is missing", at > 0)
        val sql = dao.substring(dao.lastIndexOf("@Query", at), at)
        assertTrue(
            "the pile must select candidates only",
            sql.contains("committedAt IS NULL"),
        )
    }
}

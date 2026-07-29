package com.mesbesn.anchor.review

import kotlin.math.ceil

/**
 * The review schedule is measured in *reviews completed*, not wall-clock time.
 *
 * Every entry reappears after a gap counted in "how many other reviews have
 * happened since I last saw it". The gap starts at [FIRST_GAP] and grows by
 * [GROWTH] each round, rounded up to a whole number:
 *
 *     3, 5, 8, 12, 18, 27, 41, 62, 93, 140, 210, 315, 473, 710, ...
 *
 * After [MAX_APPEARANCES] appearances an entry retires.
 */
object Schedule {

    const val FIRST_GAP = 3
    const val GROWTH = 1.5
    const val MAX_APPEARANCES = 20

    /** Minimum wall-clock spacing between two review notifications. */
    const val MIN_INTERVAL_MILLIS = 60L * 60L * 1000L

    /**
     * Gap to use after an entry has been seen [appearances] times.
     * `gapAfter(1)` is the gap following the very first showing.
     */
    fun gapAfter(appearances: Int): Int {
        require(appearances >= 1) { "appearances must be >= 1, was $appearances" }
        var gap = FIRST_GAP
        repeat(appearances - 1) {
            gap = ceil(gap * GROWTH).toInt()
        }
        return gap
    }

    /**
     * The full ladder of gaps an entry walks through before retiring.
     * Fixed for the life of the app, so it is worked out once.
     */
    private val ladder: List<Int> by lazy { (1 until MAX_APPEARANCES).map { gapAfter(it) } }

    fun ladder(): List<Int> = ladder

    /**
     * The earliest moment the next review may be shown.
     *
     * Two clocks have to have run out, not one. An hour has to have passed
     * since the last rating *and* an hour since the last notification was
     * pushed. Gating on the rating alone is not enough: it makes the spacing a
     * consequence of how quickly the queue happens to turn over rather than a
     * property of the notifications themselves, so anything that clears the
     * pending slot lets the next one out immediately. Measuring from the push
     * as well makes "never more than one an hour" true by construction.
     *
     * Null means nothing has been shown or rated yet, so the queue is free.
     */
    fun nextAllowedAfter(lastRatedAt: Long?, lastNotifiedAt: Long?): Long? {
        val last = listOfNotNull(lastRatedAt, lastNotifiedAt).maxOrNull() ?: return null
        return last + MIN_INTERVAL_MILLIS
    }
}

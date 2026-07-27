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

    /** The full ladder of gaps an entry walks through before retiring. */
    fun ladder(): List<Int> = (1 until MAX_APPEARANCES).map { gapAfter(it) }
}

package com.mesbesn.anchor.data

import androidx.compose.runtime.Immutable
import androidx.room.Entity
import androidx.room.PrimaryKey

/**
 * Single-row table holding the state of the global review queue.
 *
 * The queue is strictly serialised: at most one entry is pending at a time and
 * nothing new is shown until the pending one has been rated.
 */
@Immutable
@Entity(tableName = "app_state")
data class AppState(
    @PrimaryKey val id: Int = SINGLETON_ID,

    /** Total reviews completed. This is the clock the whole schedule runs on. */
    val globalCount: Long = 0,

    /** The entry currently waiting to be rated, if any. */
    val pendingEntryId: Long? = null,
    val pendingShownAt: Long? = null,

    /** When the last rating was given; the next review unlocks one hour later. */
    val lastRatedAt: Long? = null,

    /**
     * When the last review notification was pushed. The next one is held until
     * an hour after this, independently of when the rating came in, so two
     * reviews can never land back to back.
     */
    val lastNotifiedAt: Long? = null,

    /** An entry that just retired and is awaiting its closing reflection. */
    val pendingRetirementId: Long? = null,
) {
    companion object {
        const val SINGLETON_ID = 0
    }
}

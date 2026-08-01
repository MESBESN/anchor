package com.mesbesn.anchor.data

import androidx.room.Entity
import androidx.room.PrimaryKey

/**
 * Single-row table holding the state of the global review queue.
 *
 * The queue is strictly serialised: at most one entry is pending at a time and
 * nothing new is shown until the pending one has been rated.
 */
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

    /** An entry that just retired and is awaiting its closing reflection. */
    val pendingRetirementId: Long? = null,

    /** Present on-disk from other in-progress work on this app; unused here. */
    val lastNotifiedAt: Long? = null,
) {
    companion object {
        const val SINGLETON_ID = 0
    }
}

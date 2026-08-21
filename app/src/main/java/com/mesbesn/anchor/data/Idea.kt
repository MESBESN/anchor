package com.mesbesn.anchor.data

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * An idea, as the phone holds it.
 *
 * Like the Work tables, every row here is a copy and the phone never derives
 * anything from it — but for a different reason. Work is read-only because it
 * is written elsewhere; this is read-only because the schedule is *computed*
 * elsewhere. [nextAvailableAt] arrives already worked out by the server.
 *
 * That is a deliberate departure from how entries work. The entry queue is
 * replayed on both sides from the same append-only log, which costs a second
 * implementation of the ladder in Kotlin and has already drifted once. An
 * idea's schedule is a single timestamp that moves only when you finish a
 * test, so there is nothing to gain by recomputing it here and a whole class
 * of disagreement to avoid by not.
 *
 * The videos are not stored at all. Watching them is the website's half of
 * the feature, and the phone only needs to know whether the watching is
 * finished, which [nextAvailableAt] already says.
 */
@Entity(tableName = "ideas", indices = [Index("clientId", unique = true)])
data class Idea(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: String,
    val title: String,
    @ColumnInfo(defaultValue = "0") val position: Int = 0,
    val notes: String,

    /**
     * When the next test may be taken, or null while the idea is still locked
     * behind its videos. Epoch millis, computed by the server: a duration from
     * the last completed test rather than a calendar day, so a flight or a
     * clock change cannot move a review.
     */
    @ColumnInfo(defaultValue = "NULL") val nextAvailableAt: Long? = null,

    /** How many videos the playlist holds, and how many are ticked off. */
    @ColumnInfo(defaultValue = "0") val videoCount: Int = 0,
    @ColumnInfo(defaultValue = "0") val watchedCount: Int = 0,

    @ColumnInfo(defaultValue = "0") val testsTaken: Int = 0,
    @ColumnInfo(defaultValue = "NULL") val lastScore: Int? = null,

    /**
     * Set when a notification has been raised for this idea becoming ready,
     * and cleared when it is taken. Without it the hourly heartbeat would
     * announce the same idea every hour until you sat the test.
     */
    @ColumnInfo(defaultValue = "NULL") val notifiedFor: Long? = null,
) {
    /** Locked behind its videos rather than behind a wait. */
    val watching: Boolean get() = nextAvailableAt == null

    fun availableAt(now: Long): Boolean = nextAvailableAt != null && now >= nextAvailableAt
}

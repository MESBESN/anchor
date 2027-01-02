package com.mesbesn.anchor.data

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * One lesson, paired with the quote that captures it. Entries are permanent:
 * there is no edit and no delete, like a real journal.
 */
@Entity(
    tableName = "entries",
    indices = [Index("retired", "dueAtCount"), Index("createdAt")],
)
data class Entry(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,

    /** Required. The lesson in your own words. */
    val lesson: String,

    /** Required. The quote that captures it. */
    val quote: String,

    /** Optional context, shown on reveal but never required. */
    val quoteAuthor: String? = null,
    val whatHappened: String? = null,
    val whatIFelt: String? = null,

    val createdAt: Long,

    /** How many times this has been shown and rated. 0..20 */
    @ColumnInfo(defaultValue = "0") val appearances: Int = 0,

    /**
     * The value of the global review counter at which this becomes due.
     * A brand new entry is due immediately (set to the counter at creation),
     * so new and repeating entries compete in one single ordered queue.
     */
    val dueAtCount: Long,

    /** Sum of every 1/2/3 rating given so far. 1 = hit hard, 3 = internalized. */
    @ColumnInfo(defaultValue = "0") val scoreSum: Int = 0,

    @ColumnInfo(defaultValue = "0") val retired: Boolean = false,
    val retiredAt: Long? = null,

    /** The closing reflection written when the entry retired. */
    val retirementNote: String? = null,

    /**
     * Stable identity used by the optional website sync (null for entries
     * created before sync existed, or while sync is unconfigured). Generated
     * once, locally, and shared as-is with the server — never reassigned.
     */
    val syncId: String? = null,

    /**
     * True when this arrived from the website rather than being written here.
     * The push watermark is a local-id high-water mark, and a pulled entry
     * gets a fresh local id above it — so without this flag the phone would
     * push every entry it just pulled straight back to the server it came
     * from. Harmless, since the server dedupes, but pointless traffic on
     * every single sync.
     */
    @ColumnInfo(defaultValue = "0") val remote: Boolean = false,

    /**
     * When this stopped being a candidate and became a lesson you took on.
     *
     * Null means it is in the pile: written down, not committed to. The pile
     * is where borrowed lessons wait -- a sentence you agree with rather than
     * a mistake you paid for -- and it is deliberately silent. No schedule, no
     * reminders, no count of how far behind you are, because the failure mode
     * of learning from other people is hoarding, and a pile that nags is one
     * you empty carelessly to make it stop.
     *
     * Everything the phone wrote itself is committed the moment it is written:
     * you do not write your own lesson down tentatively. So this is null only
     * for rows that arrived from the website's pile.
     *
     * Every query that feeds the queue filters on it. A candidate that reached
     * the scheduler would be the app reviewing you on something you never
     * agreed to learn.
     */
    @ColumnInfo(defaultValue = "0") val committedAt: Long? = 0,

    // ---- the photo (migration 24) ------------------------------------------
    // The one part of an entry that changes after writing, from either side:
    // the newer photo wins by [photoUpdatedAt]. See photos/EntryPhotos.kt.

    /** Private blob path of the full photo on the server; null until uploaded. */
    val photoPath: String? = null,
    val photoThumbPath: String? = null,
    val photoWidth: Int? = null,
    val photoHeight: Int? = null,
    /** JSON array of "#rrggbb": dominant, vibrant, muted, dark, light. */
    val photoPalette: String? = null,
    val photoUpdatedAt: Long? = null,
    /** The photo on this phone's disk (the cache, or the file picked here). */
    val photoLocal: String? = null,
    val photoThumbLocal: String? = null,
    /** Picked here and not uploaded yet. */
    @ColumnInfo(defaultValue = "0") val photoDirty: Boolean = false,
) {
    val hasPhoto: Boolean get() = photoLocal != null || photoPath != null
}

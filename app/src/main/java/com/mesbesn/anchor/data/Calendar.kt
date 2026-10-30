package com.mesbesn.anchor.data

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * One hour of the calendar, or the line for the day as a whole ([hour] null).
 *
 * [syncId] is the slot's own name, the date and the hour ("2026-10-30@09",
 * "2026-10-30@day"; see CalendarMath.slotId), not a random uuid: the phone and
 * the website writing the same hour have to land on the same row. Both sides
 * edit it, so it settles like money: [updatedAt] is when this side last
 * changed it, the newer edit wins, and [dirty] marks a change not yet pushed.
 * Clearing a slot is writing it empty, so there is no tombstone.
 */
@Entity(tableName = "calendar_slots", indices = [Index("syncId", unique = true), Index("localDate")])
data class CalendarSlot(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val syncId: String,
    val localDate: String,
    /** 9 to 23. */
    val hour: Int?,
    /** What the hour is for. For the day line, the whole note. */
    val plan: String,
    /** What actually happened, filled in after. Always empty for the day line. */
    val actual: String,
    val updatedAt: Long,
    val dirty: Boolean,
    /** The one-tap tick: the plan happened as planned. Only an hour with a plan can be done. */
    @ColumnInfo(defaultValue = "0") val done: Boolean = false,
)

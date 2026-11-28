package com.mesbesn.anchor.data

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import java.util.UUID

/*
 * The Jar: what the weeks you stayed under your limit saved, and the three
 * things it is saving for.
 *
 * Both tables carry the same sync columns as Money (syncId, updatedAt,
 * deletedAt, dirty) and are shared with the website through JarSync.
 */

/**
 * One thing you want, in one of the three slots of the path.
 *
 * [slot] (1, 2 or 3) fixes its margin: the Jar has to hold the price plus
 * 300, 500 or 1.000 ₺ before it unlocks, and the thresholds stack in slot
 * order (see JarMath). [photoPath] is a file in the app's own storage.
 *
 * [priceMinor] is what you typed. [currentPriceMinor] is what the shop shows
 * now, once something watches the link; when set it is the price that counts.
 *
 * A goal is live until it is retired by a reset ([retiredAt]). Claiming it
 * ([claimedAt], at [claimedPriceMinor]) takes that price out of the Jar and
 * puts it on the trophy shelf.
 */
@Entity(tableName = "jar_goals", indices = [Index("syncId", unique = true)])
data class JarGoal(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val slot: Int,
    val name: String,
    val priceMinor: Long,
    val link: String?,
    val photoPath: String?,
    val createdAt: Long,
    /** The photo's address on the server once uploaded; null while only this phone has it. */
    val photoUrl: String? = null,
    val currentPriceMinor: Long? = null,
    val claimedAt: Long? = null,
    val claimedPriceMinor: Long? = null,
    val retiredAt: Long? = null,
    val syncId: String = UUID.randomUUID().toString(),
    val updatedAt: Long = System.currentTimeMillis(),
    val deletedAt: Long? = null,
    @ColumnInfo(defaultValue = "1") val dirty: Boolean = true,
)

/**
 * The limit a closed week ran on, written when the week closes.
 *
 * Kept so that changing your budget later moves the weeks to come, not the
 * Jar you already filled. What the week spent is still read from the entries,
 * so a late entry for a closed week counts as it should.
 */
@Entity(tableName = "jar_weeks", indices = [Index("weekStart", unique = true), Index("syncId", unique = true)])
data class JarWeekLimit(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val weekStart: String,
    val limitMinor: Long,
    val syncId: String = UUID.randomUUID().toString(),
    val updatedAt: Long = System.currentTimeMillis(),
    @ColumnInfo(defaultValue = "1") val dirty: Boolean = true,
)

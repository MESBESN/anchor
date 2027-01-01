package com.mesbesn.anchor.data

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

/**
 * A routine: a named run of things done together ("Morning", "Night").
 *
 * Its lines live in [RoutineItem]. Edits settle by last-write-wins on
 * [updatedAt] like notes, and removal is a tombstone ([deletedAt]) so a phone
 * that was offline learns of it instead of bringing it back. Shared with the
 * website through [com.mesbesn.anchor.habits.RoutineSync].
 */
@Entity(tableName = "routines", indices = [Index("syncId", unique = true)])
data class Routine(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val syncId: String,
    val name: String,
    /** "morning", "night" or "any". */
    val timeOfDay: String = "any",
    /** Local wall-clock "HH:MM" for its one reminder, or none. */
    val remindAt: String? = null,
    val position: Int = 0,
    val archivedAt: Long? = null,
    val createdAt: Long,
    val updatedAt: Long,
    val deletedAt: Long? = null,
    val dirty: Boolean = true,
)

/**
 * One line of a routine: a plain check step (with its own [title]), one of
 * your habits ([habitSyncId]), or another routine ([childRoutineSyncId]).
 */
@Entity(
    tableName = "routine_items",
    indices = [Index("syncId", unique = true), Index("routineSyncId")],
)
data class RoutineItem(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val syncId: String,
    val routineSyncId: String,
    val position: Int = 0,
    /** "step", "habit" or "routine". */
    val kind: String,
    val title: String? = null,
    val habitSyncId: String? = null,
    val childRoutineSyncId: String? = null,
    val createdAt: Long,
    val updatedAt: Long,
    val deletedAt: Long? = null,
    val dirty: Boolean = true,
)

/**
 * A step ticked, or a routine finished, on a day. [targetSyncId] is the step
 * line's syncId or the routine's. One row per (target, day), revived rather
 * than duplicated, with a tombstone for an undo, like a habit's completion.
 *
 * A routine's row is written when the routine becomes done (and taken back
 * when it stops being), so its streak keeps what was true on each day even
 * after lines are added later.
 */
@Entity(
    tableName = "routine_checks",
    indices = [Index("syncId", unique = true), Index(value = ["targetSyncId", "localDate"], unique = true)],
)
data class RoutineCheck(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val syncId: String,
    val targetSyncId: String,
    /** "step" or "routine". */
    val kind: String,
    /** ISO yyyy-MM-dd, as the device reckoned the day. */
    val localDate: String,
    val createdAt: Long,
    val updatedAt: Long,
    val deletedAt: Long? = null,
    val dirty: Boolean = true,
)

@Dao
interface RoutineDao {
    @Query("SELECT * FROM routines WHERE deletedAt IS NULL ORDER BY position, createdAt")
    fun routines(): Flow<List<Routine>>

    @Query("SELECT * FROM routines WHERE deletedAt IS NULL ORDER BY position, createdAt")
    suspend fun routinesNow(): List<Routine>

    @Query("SELECT * FROM routine_items WHERE deletedAt IS NULL ORDER BY position, createdAt")
    fun items(): Flow<List<RoutineItem>>

    @Query("SELECT * FROM routine_items WHERE deletedAt IS NULL ORDER BY position, createdAt")
    suspend fun itemsNow(): List<RoutineItem>

    @Query("SELECT * FROM routine_checks WHERE deletedAt IS NULL")
    fun checks(): Flow<List<RoutineCheck>>

    @Query("SELECT * FROM routine_checks WHERE deletedAt IS NULL")
    suspend fun checksNow(): List<RoutineCheck>

    @Query("SELECT * FROM routines WHERE syncId = :syncId LIMIT 1")
    suspend fun routine(syncId: String): Routine?

    @Query("SELECT * FROM routine_items WHERE syncId = :syncId LIMIT 1")
    suspend fun item(syncId: String): RoutineItem?

    @Query("SELECT * FROM routine_checks WHERE targetSyncId = :target AND localDate = :date LIMIT 1")
    suspend fun check(target: String, date: String): RoutineCheck?

    @Insert(onConflict = OnConflictStrategy.ABORT)
    suspend fun insert(routine: Routine): Long

    @Insert(onConflict = OnConflictStrategy.ABORT)
    suspend fun insert(item: RoutineItem): Long

    @Insert(onConflict = OnConflictStrategy.ABORT)
    suspend fun insert(check: RoutineCheck): Long

    @Update suspend fun update(routine: Routine)
    @Update suspend fun update(item: RoutineItem)
    @Update suspend fun update(check: RoutineCheck)

    // Sync (habits/RoutineSync.kt).
    @Query("SELECT * FROM routines WHERE dirty = 1") suspend fun dirtyRoutines(): List<Routine>
    @Query("SELECT * FROM routine_items WHERE dirty = 1") suspend fun dirtyItems(): List<RoutineItem>
    @Query("SELECT * FROM routine_checks WHERE dirty = 1") suspend fun dirtyChecks(): List<RoutineCheck>

    /** Cleared only if nothing changed the row while it was on its way up. */
    @Query("UPDATE routines SET dirty = 0 WHERE id = :id AND updatedAt = :updatedAt")
    suspend fun markRoutineSynced(id: Long, updatedAt: Long)

    @Query("UPDATE routine_items SET dirty = 0 WHERE id = :id AND updatedAt = :updatedAt")
    suspend fun markItemSynced(id: Long, updatedAt: Long)

    @Query("UPDATE routine_checks SET dirty = 0 WHERE id = :id AND updatedAt = :updatedAt")
    suspend fun markCheckSynced(id: Long, updatedAt: Long)
}

package com.mesbesn.anchor.data

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface AnchorDao {

    // ---- entries -------------------------------------------------------

    @Insert
    suspend fun insert(entry: Entry): Long

    @Update
    suspend fun update(entry: Entry)

    @Query("SELECT * FROM entries WHERE id = :id")
    suspend fun entry(id: Long): Entry?

    @Query("SELECT * FROM entries WHERE id = :id")
    fun entryFlow(id: Long): Flow<Entry?>

    @Query("SELECT * FROM entries ORDER BY createdAt DESC")
    fun allEntries(): Flow<List<Entry>>

    /**
     * The head of the queue: the entry whose due position is lowest, oldest
     * first on a tie. New entries and repeats compete on equal terms here.
     */
    @Query(
        """
        SELECT * FROM entries
        WHERE retired = 0 AND dueAtCount <= :globalCount
        ORDER BY dueAtCount ASC, createdAt ASC
        LIMIT 1
        """
    )
    suspend fun nextDue(globalCount: Long): Entry?

    @Query("SELECT COUNT(*) FROM entries WHERE retired = 0 AND dueAtCount <= :globalCount")
    fun dueCount(globalCount: Long): Flow<Int>

    // ---- sync ------------------------------------------------------------
    // Local ids are assigned in insertion order, so "id > watermark" is a
    // cheap, exact stand-in for "not pushed to the server yet".

    @Query("SELECT * FROM entries WHERE id > :afterId ORDER BY id ASC")
    suspend fun entriesAfter(afterId: Long): List<Entry>

    @Query("SELECT * FROM reviews WHERE id > :afterId ORDER BY id ASC")
    suspend fun reviewsAfter(afterId: Long): List<Review>

    @Query("SELECT * FROM entries WHERE syncId = :syncId LIMIT 1")
    suspend fun entryBySyncId(syncId: String): Entry?

    // ---- reviews -------------------------------------------------------

    @Insert
    suspend fun insert(review: Review): Long

    @Update
    suspend fun update(review: Review)

    @Query("SELECT * FROM reviews WHERE entryId = :entryId ORDER BY appearanceIndex ASC")
    fun reviewsFor(entryId: Long): Flow<List<Review>>

    // ---- app state -----------------------------------------------------

    @Query("SELECT * FROM app_state WHERE id = ${AppState.SINGLETON_ID}")
    suspend fun state(): AppState?

    @Query("SELECT * FROM app_state WHERE id = ${AppState.SINGLETON_ID}")
    fun stateFlow(): Flow<AppState?>

    @androidx.room.Upsert
    suspend fun put(state: AppState)
}

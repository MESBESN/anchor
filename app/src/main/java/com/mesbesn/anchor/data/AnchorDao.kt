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
     * first on a tie. New entries and repeats compete on equal terms here,
     * which only works because every unseen entry holds a position of its own
     * — see `ReviewEngine.intakeSlot`. When they shared one, a repeat could
     * never be the lowest and the queue only ever showed first appearances.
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

    /**
     * The last slot handed out to an entry that has never been shown.
     *
     * Entries waiting for their first appearance form a line, one slot each,
     * and this is the back of it. Null when nobody is waiting. See
     * `ReviewEngine.intakeSlot`.
     */
    @Query("SELECT MAX(dueAtCount) FROM entries WHERE retired = 0 AND appearances = 0")
    suspend fun lastIntakeSlot(): Long?

    // ---- sync ------------------------------------------------------------
    // Local ids are assigned in insertion order, so "id > watermark" is a
    // cheap, exact stand-in for "not pushed to the server yet" — as long as
    // rows that arrived *from* the server are excluded, since those get fresh
    // local ids above the watermark despite already being there.

    @Query("SELECT * FROM entries WHERE id > :afterId AND remote = 0 ORDER BY id ASC")
    suspend fun entriesAfter(afterId: Long): List<Entry>

    @Query("SELECT * FROM reviews WHERE id > :afterId AND remote = 0 ORDER BY id ASC")
    suspend fun reviewsAfter(afterId: Long): List<Review>

    @Query("SELECT * FROM entries WHERE syncId = :syncId LIMIT 1")
    suspend fun entryBySyncId(syncId: String): Entry?

    @Query("SELECT * FROM reviews WHERE entryId = :entryId AND appearanceIndex = :appearance LIMIT 1")
    suspend fun reviewForAppearance(entryId: Long, appearance: Int): Review?

    @Query("SELECT COUNT(*) FROM entries")
    suspend fun entryCount(): Int

    // ---- habits ------------------------------------------------------------

    @Insert
    suspend fun insert(habit: Habit): Long

    @Insert
    suspend fun insert(version: HabitVersion): Long

    @Insert
    suspend fun insert(completion: HabitCompletion): Long

    @Update
    suspend fun update(habit: Habit)

    @Update
    suspend fun update(completion: HabitCompletion)

    @Query("SELECT * FROM habits ORDER BY createdAt ASC")
    fun allHabits(): Flow<List<Habit>>

    @Query("SELECT * FROM habits WHERE syncId = :syncId LIMIT 1")
    suspend fun habitBySyncId(syncId: String): Habit?

    @Query("SELECT * FROM habits WHERE id = :id")
    suspend fun habit(id: Long): Habit?

    @Query("SELECT * FROM habit_versions ORDER BY major ASC, minor ASC, patch ASC")
    fun allHabitVersions(): Flow<List<HabitVersion>>

    @Query("SELECT * FROM habit_versions WHERE habitSyncId = :habitSyncId ORDER BY major DESC, minor DESC, patch DESC")
    suspend fun versionsFor(habitSyncId: String): List<HabitVersion>

    @Query("SELECT * FROM habit_versions WHERE syncId = :syncId LIMIT 1")
    suspend fun habitVersionBySyncId(syncId: String): HabitVersion?

    /** Today's checkmarks. Tombstoned rows are excluded: an undo means not done. */
    @Query("SELECT * FROM habit_completions WHERE localDate = :localDate AND deletedAt IS NULL")
    fun completionsOn(localDate: String): Flow<List<HabitCompletion>>

    @Query("SELECT * FROM habit_completions WHERE habitSyncId = :habitSyncId AND localDate = :localDate LIMIT 1")
    suspend fun completionFor(habitSyncId: String, localDate: String): HabitCompletion?

    @Query("SELECT * FROM habit_completions WHERE syncId = :syncId LIMIT 1")
    suspend fun completionBySyncId(syncId: String): HabitCompletion?

    @Query("SELECT * FROM habit_completions WHERE deletedAt IS NULL ORDER BY localDate ASC")
    fun allCompletions(): Flow<List<HabitCompletion>>

    @Query("SELECT * FROM habits WHERE id > :afterId AND remote = 0 ORDER BY id ASC")
    suspend fun habitsAfter(afterId: Long): List<Habit>

    @Query("SELECT * FROM habit_versions WHERE id > :afterId AND remote = 0 ORDER BY id ASC")
    suspend fun habitVersionsAfter(afterId: Long): List<HabitVersion>

    /** Completions are pushed by dirty flag rather than watermark — see [HabitCompletion.dirty]. */
    @Query("SELECT * FROM habit_completions WHERE dirty = 1 ORDER BY id ASC")
    suspend fun dirtyCompletions(): List<HabitCompletion>

    // ---- work ------------------------------------------------------------
    // Pull-only. The website is the sole writer, so these are upserts by the
    // server's client id and there is nothing here that pushes.

    @androidx.room.Upsert
    suspend fun put(project: Project)

    @androidx.room.Upsert
    suspend fun put(goal: WorkGoal)

    @androidx.room.Upsert
    suspend fun put(note: WorkNote)

    @Query("SELECT * FROM projects WHERE clientId = :clientId LIMIT 1")
    suspend fun projectByClientId(clientId: String): Project?

    @Query("SELECT * FROM work_goals WHERE clientId = :clientId LIMIT 1")
    suspend fun workGoalByClientId(clientId: String): WorkGoal?

    @Query("SELECT * FROM work_notes WHERE clientId = :clientId LIMIT 1")
    suspend fun workNoteByClientId(clientId: String): WorkNote?

    /**
     * Removing a habit the website deleted. Archiving is what the app offers
     * for a habit you kept and stopped; this is the other case, and the phone
     * only ever performs it on instruction — it has no delete of its own.
     */
    @Query("DELETE FROM habits WHERE syncId = :syncId")
    suspend fun deleteHabit(syncId: String)

    @Query("DELETE FROM habit_versions WHERE habitSyncId = :habitSyncId")
    suspend fun deleteHabitVersions(habitSyncId: String)

    @Query("DELETE FROM habit_completions WHERE habitSyncId = :habitSyncId")
    suspend fun deleteHabitCompletions(habitSyncId: String)

    /**
     * Deleting for real, which the phone only ever does because the website
     * said so. Work is one-way, so a tombstone arriving in a pull is the end
     * of the record rather than a flag to carry: keeping a dead project around
     * greyed out would be inventing a state the website does not have.
     */
    @Query("DELETE FROM projects WHERE clientId = :clientId")
    suspend fun deleteProject(clientId: String)

    @Query("DELETE FROM work_goals WHERE projectClientId = :projectClientId")
    suspend fun deleteGoalsOfProject(projectClientId: String)

    @Query("DELETE FROM work_notes WHERE projectClientId = :projectClientId")
    suspend fun deleteNotesOfProject(projectClientId: String)

    @Query("DELETE FROM work_goals WHERE clientId = :clientId")
    suspend fun deleteWorkGoal(clientId: String)

    @Query("DELETE FROM work_notes WHERE clientId = :clientId")
    suspend fun deleteWorkNote(clientId: String)

    @Query("SELECT * FROM projects ORDER BY position ASC, name ASC")
    fun allProjects(): Flow<List<Project>>

    /** Tombstoned goals never reach the screen; a deleted line is simply gone. */
    @Query("SELECT * FROM work_goals WHERE deletedAt IS NULL ORDER BY position ASC")
    fun allWorkGoals(): Flow<List<WorkGoal>>

    @Query("SELECT * FROM work_notes WHERE localDate >= :from ORDER BY localDate DESC")
    fun workNotesSince(from: String): Flow<List<WorkNote>>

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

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

    // ---- ideas ---------------------------------------------------------
    // Pull-only, like the Work tables, and for a stronger reason: the schedule
    // that decides when a test opens is computed on the server, so there is
    // nothing here for the phone to work out and nothing to disagree about.

    @androidx.room.Upsert
    suspend fun putIdea(idea: Idea)

    @Query("SELECT * FROM ideas ORDER BY position ASC")
    fun allIdeas(): Flow<List<Idea>>

    @Query("SELECT * FROM ideas WHERE clientId = :clientId")
    fun ideaFlow(clientId: String): Flow<Idea?>

    @Query("SELECT * FROM ideas WHERE clientId = :clientId")
    suspend fun idea(clientId: String): Idea?

    /** Ready to be tested and not yet announced. Drives the notification. */
    @Query(
        "SELECT * FROM ideas WHERE nextAvailableAt IS NOT NULL AND nextAvailableAt <= :now " +
            "AND (notifiedFor IS NULL OR notifiedFor <> nextAvailableAt) ORDER BY position ASC",
    )
    suspend fun ideasReadyUnannounced(now: Long): List<Idea>

    @Query("SELECT COUNT(*) FROM ideas WHERE nextAvailableAt IS NOT NULL AND nextAvailableAt <= :now")
    suspend fun readyIdeaCount(now: Long): Int

    /** The soonest an idea opens after [now], for the alarm to wake on. */
    @Query("SELECT MIN(nextAvailableAt) FROM ideas WHERE nextAvailableAt > :now")
    suspend fun nextIdeaOpensAfter(now: Long): Long?

    @Query("UPDATE ideas SET notifiedFor = :availableAt WHERE clientId = :clientId")
    suspend fun markIdeaNotified(clientId: String, availableAt: Long)

    /** An idea the website no longer has. Deleted outright, as Work rows are. */
    @Query("DELETE FROM ideas WHERE clientId NOT IN (:keep)")
    suspend fun deleteIdeasMissingFrom(keep: List<String>)

    // ---- roadmaps ------------------------------------------------------
    // Structure comes down and replaces what is here. State and time also go
    // up: see RoadmapRepository for the local half and SyncManager for the
    // push.

    @androidx.room.Upsert
    suspend fun putRoadmap(roadmap: Roadmap)

    @androidx.room.Upsert
    suspend fun putRoadmapCategory(category: RoadmapCategory)

    @androidx.room.Upsert
    suspend fun putRoadmapNode(node: RoadmapNode)

    @androidx.room.Upsert
    suspend fun putRoadmapTimerSession(session: RoadmapTimerSession)

    @Insert
    suspend fun insertRoadmapNodeAction(action: RoadmapNodeAction)

    @Query("SELECT * FROM roadmaps ORDER BY id ASC")
    fun allRoadmaps(): Flow<List<Roadmap>>

    @Query("SELECT * FROM roadmap_categories ORDER BY position ASC")
    fun allRoadmapCategories(): Flow<List<RoadmapCategory>>

    @Query("SELECT * FROM roadmap_nodes ORDER BY position ASC")
    fun allRoadmapNodes(): Flow<List<RoadmapNode>>

    @Query("SELECT * FROM roadmap_timer_sessions WHERE deleted = 0 ORDER BY startedAt ASC")
    fun allRoadmapTimerSessions(): Flow<List<RoadmapTimerSession>>

    @Query("SELECT * FROM roadmaps ORDER BY id ASC")
    suspend fun roadmapsNow(): List<Roadmap>

    @Query("SELECT * FROM roadmap_categories ORDER BY position ASC")
    suspend fun roadmapCategoriesNow(): List<RoadmapCategory>

    @Query("SELECT * FROM roadmap_nodes ORDER BY position ASC")
    suspend fun roadmapNodesNow(): List<RoadmapNode>

    @Query("SELECT * FROM roadmap_timer_sessions WHERE deleted = 0 ORDER BY startedAt ASC")
    suspend fun roadmapTimerSessionsNow(): List<RoadmapTimerSession>

    @Query("SELECT * FROM roadmaps WHERE clientId = :clientId")
    suspend fun roadmapByClientId(clientId: String): Roadmap?

    @Query("SELECT * FROM roadmap_categories WHERE clientId = :clientId")
    suspend fun roadmapCategoryByClientId(clientId: String): RoadmapCategory?

    @Query("SELECT * FROM roadmap_nodes WHERE clientId = :clientId")
    suspend fun roadmapNodeByClientId(clientId: String): RoadmapNode?

    @Query("SELECT * FROM roadmap_timer_sessions WHERE clientId = :clientId")
    suspend fun roadmapTimerSessionByClientId(clientId: String): RoadmapTimerSession?

    /** The one running timer, if any. Starting another stops this first. */
    @Query("SELECT * FROM roadmap_timer_sessions WHERE endedAt IS NULL AND deleted = 0 LIMIT 1")
    suspend fun runningRoadmapTimer(): RoadmapTimerSession?

    @Query("SELECT * FROM roadmap_timer_sessions WHERE dirty = 1")
    suspend fun dirtyRoadmapTimerSessions(): List<RoadmapTimerSession>

    @Query("UPDATE roadmap_timer_sessions SET dirty = 0 WHERE clientId IN (:clientIds)")
    suspend fun markRoadmapTimerSessionsClean(clientIds: List<String>)

    @Query("SELECT * FROM roadmap_node_actions ORDER BY actedAt ASC, id ASC")
    suspend fun pendingRoadmapNodeActions(): List<RoadmapNodeAction>

    @Query("SELECT COUNT(*) FROM roadmap_node_actions WHERE nodeClientId = :nodeClientId")
    suspend fun pendingRoadmapNodeActionCount(nodeClientId: String): Int

    @Query("DELETE FROM roadmap_node_actions WHERE id IN (:ids)")
    suspend fun deleteRoadmapNodeActions(ids: List<Long>)

    @Query("DELETE FROM roadmaps WHERE clientId = :clientId")
    suspend fun deleteRoadmap(clientId: String)

    @Query("DELETE FROM roadmap_categories WHERE clientId = :clientId")
    suspend fun deleteRoadmapCategory(clientId: String)

    @Query("DELETE FROM roadmap_nodes WHERE clientId = :clientId")
    suspend fun deleteRoadmapNode(clientId: String)

    // ---- app state -----------------------------------------------------

    @Query("SELECT * FROM app_state WHERE id = ${AppState.SINGLETON_ID}")
    suspend fun state(): AppState?

    @Query("SELECT * FROM app_state WHERE id = ${AppState.SINGLETON_ID}")
    fun stateFlow(): Flow<AppState?>

    @androidx.room.Upsert
    suspend fun put(state: AppState)
}

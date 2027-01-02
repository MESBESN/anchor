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

    /**
     * The lessons you have taken on. Candidates (Books extracts not yet
     * committed) are excluded here and in every query below that feeds the
     * queue, so the scheduler never reviews something you have not taken on.
     */
    @Query("SELECT * FROM entries WHERE committedAt IS NOT NULL ORDER BY createdAt DESC")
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
        WHERE retired = 0 AND committedAt IS NOT NULL AND dueAtCount <= :globalCount
        ORDER BY dueAtCount ASC, createdAt ASC
        LIMIT 1
        """
    )
    suspend fun nextDue(globalCount: Long): Entry?

    @Query(
        "SELECT COUNT(*) FROM entries " +
            "WHERE retired = 0 AND committedAt IS NOT NULL AND dueAtCount <= :globalCount",
    )
    fun dueCount(globalCount: Long): Flow<Int>

    /**
     * The last slot handed out to an entry that has never been shown.
     *
     * Entries waiting for their first appearance form a line, one slot each,
     * and this is the back of it. Null when nobody is waiting. See
     * `ReviewEngine.intakeSlot`.
     */
    @Query(
        "SELECT MAX(dueAtCount) FROM entries " +
            "WHERE retired = 0 AND committedAt IS NOT NULL AND appearances = 0",
    )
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

    /** Photos picked here and not yet on the server. */
    @Query("SELECT * FROM entries WHERE photoDirty = 1 AND photoLocal IS NOT NULL")
    suspend fun entriesWithDirtyPhoto(): List<Entry>

    /** Photos known to the server but not cached on this phone yet. */
    @Query("SELECT * FROM entries WHERE photoPath IS NOT NULL AND (photoLocal IS NULL OR photoThumbLocal IS NULL)")
    suspend fun entriesMissingPhotoCache(): List<Entry>

    @Query(
        """
        UPDATE entries SET photoLocal = :local, photoThumbLocal = :thumbLocal, photoPalette = :palette,
            photoWidth = :width, photoHeight = :height, photoUpdatedAt = :at, photoDirty = 1
        WHERE id = :id
        """,
    )
    suspend fun setLocalPhoto(id: Long, local: String, thumbLocal: String, palette: String, width: Int, height: Int, at: Long)

    /** The server took the photo; clears dirty only if no newer one was picked meanwhile. */
    @Query(
        """
        UPDATE entries SET photoPath = :path, photoThumbPath = :thumbPath,
            photoDirty = CASE WHEN photoUpdatedAt = :at THEN 0 ELSE photoDirty END
        WHERE id = :id
        """,
    )
    suspend fun markPhotoUploaded(id: Long, path: String, thumbPath: String, at: Long)

    @Query(
        """
        UPDATE entries SET photoPath = :path, photoThumbPath = :thumbPath, photoPalette = :palette,
            photoWidth = :width, photoHeight = :height, photoUpdatedAt = :at,
            photoLocal = NULL, photoThumbLocal = NULL, photoDirty = 0
        WHERE id = :id
        """,
    )
    suspend fun setRemotePhoto(id: Long, path: String, thumbPath: String, palette: String?, width: Int?, height: Int?, at: Long)

    @Query("UPDATE entries SET photoLocal = :local, photoThumbLocal = :thumbLocal WHERE id = :id AND photoPath = :path")
    suspend fun setPhotoCache(id: Long, path: String, local: String, thumbLocal: String)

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

    /** The website has no ideas left (see IdeaRepository.refresh). */
    @Query("DELETE FROM ideas")
    suspend fun deleteAllIdeas()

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

    // ---- themes (Goals tab, migration 26) -------------------------------

    @androidx.room.Upsert
    suspend fun putThemeItem(item: ThemeItem)

    @Query("SELECT * FROM theme_items WHERE clientId = :clientId")
    suspend fun themeItemByClientId(clientId: String): ThemeItem?

    @Query("DELETE FROM theme_items WHERE clientId = :clientId")
    suspend fun deleteThemeItem(clientId: String)

    @Query("SELECT * FROM theme_items ORDER BY position ASC")
    fun allThemeItems(): Flow<List<ThemeItem>>

    @Query("DELETE FROM roadmap_categories WHERE clientId = :clientId")
    suspend fun deleteRoadmapCategory(clientId: String)

    @Query("DELETE FROM roadmap_nodes WHERE clientId = :clientId")
    suspend fun deleteRoadmapNode(clientId: String)

    // ---- people ----------------------------------------------------------
    // The map is pull-only, exactly as Work is: the website is the sole writer
    // and these are upserts by its client id. The delivered log is the one
    // thing here the phone writes, because the phone is what fires the daily
    // reminder at a local hour the server cannot know.

    @androidx.room.Upsert
    suspend fun put(person: Person)

    @androidx.room.Upsert
    suspend fun put(note: PersonNote)

    @Query("SELECT * FROM people WHERE clientId = :clientId LIMIT 1")
    suspend fun personByClientId(clientId: String): Person?

    @Query("SELECT * FROM person_notes WHERE clientId = :clientId LIMIT 1")
    suspend fun personNoteByClientId(clientId: String): PersonNote?

    @Query("DELETE FROM people WHERE clientId = :clientId")
    suspend fun deletePerson(clientId: String)

    @Query("DELETE FROM person_notes WHERE personClientId = :personClientId")
    suspend fun deleteNotesOfPerson(personClientId: String)

    @Query("DELETE FROM person_notes WHERE clientId = :clientId")
    suspend fun deletePersonNote(clientId: String)

    @Query("SELECT * FROM people WHERE deletedAt IS NULL ORDER BY position ASC, name ASC")
    fun allPeople(): Flow<List<Person>>

    /** Tombstoned lines never reach the screen; a deleted line is simply gone. */
    @Query("SELECT * FROM person_notes WHERE deletedAt IS NULL ORDER BY position ASC")
    fun allPersonNotes(): Flow<List<PersonNote>>

    @Query("SELECT * FROM people WHERE deletedAt IS NULL AND archivedAt IS NULL ORDER BY position ASC")
    suspend fun peopleForRotation(): List<Person>

    @Query("SELECT * FROM person_notes WHERE deletedAt IS NULL AND reminder = 1 ORDER BY position ASC")
    suspend fun remindableNotes(): List<PersonNote>

    @Insert(onConflict = androidx.room.OnConflictStrategy.IGNORE)
    suspend fun insert(reminder: PersonReminder): Long

    @Query("SELECT * FROM person_reminders ORDER BY sentOn ASC, id ASC")
    suspend fun personReminders(): List<PersonReminder>

    @Query("SELECT * FROM person_reminders WHERE sentOn = :localDate LIMIT 1")
    suspend fun personReminderOn(localDate: String): PersonReminder?

    @Query("SELECT * FROM person_reminders WHERE pushedAt IS NULL ORDER BY id ASC")
    suspend fun unpushedPersonReminders(): List<PersonReminder>

    @Query("UPDATE person_reminders SET pushedAt = :at WHERE clientId = :clientId")
    suspend fun markPersonReminderPushed(clientId: String, at: Long)

    // ---- goals -----------------------------------------------------------
    // A cached summary, replaced wholesale on each refresh. The website
    // computes the state and the phone displays it, so there is nothing to
    // merge and no reason to keep a row the server no longer sends.

    @androidx.room.Upsert
    suspend fun put(goal: GoalSummary)

    @androidx.room.Upsert
    suspend fun put(step: GoalActiveStep)

    @androidx.room.Upsert
    suspend fun put(star: GoalStar)

    @Query("DELETE FROM goal_summaries")
    suspend fun clearGoalSummaries()

    @Query("DELETE FROM goal_active_steps")
    suspend fun clearGoalActiveSteps()

    @Query("DELETE FROM goal_stars")
    suspend fun clearGoalStars()

    @Query("SELECT * FROM goal_summaries ORDER BY position ASC, title ASC")
    fun allGoalSummaries(): Flow<List<GoalSummary>>

    @Query("SELECT * FROM goal_active_steps ORDER BY goalSlug ASC, number ASC")
    fun allGoalActiveSteps(): Flow<List<GoalActiveStep>>

    @Query("SELECT * FROM goal_stars ORDER BY goalSlug ASC, stepNumber ASC")
    fun allGoalStars(): Flow<List<GoalStar>>

    @Query("SELECT COUNT(*) FROM goal_stars")
    suspend fun goalStarCount(): Int

    // ---- money ---------------------------------------------------------

    @Insert
    suspend fun insert(entry: MoneyEntry): Long

    // Every list below leaves tombstones (deletedAt) out; only the sync queries
    // and the by-syncId lookups can see them. Every write sets dirty and bumps
    // updatedAt, so the next push carries it and the newer edit wins.

    @Query("SELECT * FROM money_entries WHERE deletedAt IS NULL ORDER BY localDate DESC, createdAt DESC")
    fun allMoneyEntries(): Flow<List<MoneyEntry>>

    @Query("UPDATE money_entries SET amountMinor = :amountMinor, income = :income, category = :category, account = :account, toAccount = :toAccount, note = :note, localDate = :localDate, updatedAt = :at, dirty = 1 WHERE id = :id")
    suspend fun updateMoneyEntry(id: Long, amountMinor: Long, income: Boolean, category: String, account: String, toAccount: String?, note: String?, localDate: String, at: Long)

    /** Removing is a tombstone: the website has to be told, and a plain delete would tell it nothing. */
    @Query("UPDATE money_entries SET deletedAt = :at, updatedAt = :at, dirty = 1 WHERE id = :id")
    suspend fun deleteMoneyEntry(id: Long, at: Long)

    /** Undo of [deleteMoneyEntry]: newer than the tombstone, so it wins on every device. */
    @Query("UPDATE money_entries SET deletedAt = NULL, updatedAt = :at, dirty = 1 WHERE id = :id")
    suspend fun restoreMoneyEntry(id: Long, at: Long)

    @Query("SELECT * FROM money_entries WHERE deletedAt IS NULL ORDER BY id")
    suspend fun moneyEntriesAll(): List<MoneyEntry>

    @Query("SELECT * FROM subscriptions WHERE deletedAt IS NULL ORDER BY id")
    suspend fun subscriptionsAll(): List<Subscription>

    @Query("SELECT * FROM money_accounts WHERE deletedAt IS NULL ORDER BY id")
    suspend fun accountsAll(): List<Account>

    @Query("SELECT * FROM money_entries WHERE deletedAt IS NULL AND localDate BETWEEN :from AND :to")
    suspend fun moneyEntriesBetween(from: String, to: String): List<MoneyEntry>

    @Query("SELECT * FROM money_entries WHERE deletedAt IS NULL AND localDate = :day")
    suspend fun moneyEntriesOn(day: String): List<MoneyEntry>

    @Query("SELECT COUNT(*) FROM money_entries WHERE deletedAt IS NULL AND localDate = :day")
    suspend fun moneyEntryCountOn(day: String): Int

    @Query("SELECT * FROM money_entries WHERE dirty = 1 ORDER BY id")
    suspend fun dirtyMoneyEntries(): List<MoneyEntry>

    /** Clears the flag only if the row is still the one that was pushed: an edit made mid-push stays dirty. */
    @Query("UPDATE money_entries SET dirty = 0 WHERE id = :id AND updatedAt = :updatedAt")
    suspend fun markMoneyEntrySynced(id: Long, updatedAt: Long)

    @Query("SELECT * FROM money_entries WHERE syncId = :syncId LIMIT 1")
    suspend fun moneyEntryBySyncId(syncId: String): MoneyEntry?

    @androidx.room.Update
    suspend fun update(entry: MoneyEntry)

    @Insert
    suspend fun insert(subscription: Subscription): Long

    @Query("UPDATE subscriptions SET endedAt = :at, updatedAt = :at, dirty = 1 WHERE id = :id")
    suspend fun endSubscription(id: Long, at: Long)

    @Query("UPDATE subscriptions SET endedAt = NULL, updatedAt = :at, dirty = 1 WHERE id = :id")
    suspend fun reopenSubscription(id: Long, at: Long)

    @Query("SELECT * FROM subscriptions WHERE deletedAt IS NULL ORDER BY name ASC")
    fun allSubscriptions(): Flow<List<Subscription>>

    @Query("SELECT * FROM subscriptions WHERE dirty = 1 ORDER BY id")
    suspend fun dirtySubscriptions(): List<Subscription>

    @Query("UPDATE subscriptions SET dirty = 0 WHERE id = :id AND updatedAt = :updatedAt")
    suspend fun markSubscriptionSynced(id: Long, updatedAt: Long)

    @Query("SELECT * FROM subscriptions WHERE syncId = :syncId LIMIT 1")
    suspend fun subscriptionBySyncId(syncId: String): Subscription?

    @androidx.room.Update
    suspend fun update(subscription: Subscription)

    @Insert
    suspend fun insert(account: Account): Long

    @Query("UPDATE money_accounts SET name = :name, kind = :kind, openingMinor = :openingMinor, cashbackPercent = :percent, color = :color, updatedAt = :at, dirty = 1 WHERE id = :id")
    suspend fun updateAccount(id: Long, name: String, kind: String, openingMinor: Long, percent: Double, color: String?, at: Long)

    /** Entries (both ends of a transfer) and subscriptions name their account as text; a rename has to carry them along, as real edits. */
    @Query("UPDATE money_entries SET account = CASE WHEN account = :from THEN :to ELSE account END, toAccount = CASE WHEN toAccount = :from THEN :to ELSE toAccount END, updatedAt = :at, dirty = 1 WHERE (account = :from OR toAccount = :from) AND deletedAt IS NULL")
    suspend fun renameEntryAccount(from: String, to: String, at: Long)

    @Query("UPDATE subscriptions SET account = :to, updatedAt = :at, dirty = 1 WHERE account = :from AND deletedAt IS NULL")
    suspend fun renameSubscriptionAccount(from: String, to: String, at: Long)

    @Query("UPDATE money_accounts SET deletedAt = :at, updatedAt = :at, dirty = 1 WHERE id = :id")
    suspend fun deleteAccount(id: Long, at: Long)

    @Query("UPDATE money_accounts SET deletedAt = NULL, updatedAt = :at, dirty = 1 WHERE id = :id")
    suspend fun restoreAccount(id: Long, at: Long)

    @Query("SELECT name FROM money_accounts WHERE id = :id")
    suspend fun accountName(id: Long): String?

    /** In the order they were added: the order you set them up in is the order you think of them in. */
    @Query("SELECT * FROM money_accounts WHERE deletedAt IS NULL ORDER BY id ASC")
    fun allAccounts(): Flow<List<Account>>

    @Query("SELECT COUNT(*) FROM money_accounts WHERE deletedAt IS NULL AND name = :name AND id != :exceptId")
    suspend fun liveAccountsNamed(name: String, exceptId: Long): Int

    @Query("SELECT * FROM money_accounts WHERE dirty = 1 ORDER BY id")
    suspend fun dirtyAccounts(): List<Account>

    @Query("UPDATE money_accounts SET dirty = 0 WHERE id = :id AND updatedAt = :updatedAt")
    suspend fun markAccountSynced(id: Long, updatedAt: Long)

    @Query("SELECT * FROM money_accounts WHERE syncId = :syncId LIMIT 1")
    suspend fun accountBySyncId(syncId: String): Account?

    @androidx.room.Update
    suspend fun update(account: Account)

    // ---- calendar ------------------------------------------------------

    @Query("SELECT * FROM calendar_slots WHERE localDate BETWEEN :from AND :to")
    fun calendarSlotsBetween(from: String, to: String): Flow<List<CalendarSlot>>

    @Query("SELECT * FROM calendar_slots WHERE syncId = :syncId LIMIT 1")
    suspend fun calendarSlotBySyncId(syncId: String): CalendarSlot?

    /** By primary key: pass the existing row's id to replace it, 0 to add one. */
    @androidx.room.Upsert
    suspend fun upsert(slot: CalendarSlot)

    @Query("SELECT * FROM calendar_slots WHERE dirty = 1 ORDER BY id")
    suspend fun dirtyCalendarSlots(): List<CalendarSlot>

    /** Only if unchanged since it was sent, so an edit made meanwhile still goes up. */
    @Query("UPDATE calendar_slots SET dirty = 0 WHERE id = :id AND updatedAt = :updatedAt")
    suspend fun markCalendarSlotSynced(id: Long, updatedAt: Long)

    // ---- the jar -------------------------------------------------------

    /** The goals on the path now: not reset away, not deleted. */
    @Query("SELECT * FROM jar_goals WHERE retiredAt IS NULL AND deletedAt IS NULL ORDER BY slot")
    fun liveJarGoals(): Flow<List<JarGoal>>

    /** Every goal ever claimed, the newest first: the trophy shelf, and the claims the Jar subtracts. */
    @Query("SELECT * FROM jar_goals WHERE claimedAt IS NOT NULL AND deletedAt IS NULL ORDER BY claimedAt DESC")
    fun claimedJarGoals(): Flow<List<JarGoal>>

    @Query("SELECT * FROM jar_goals WHERE id = :id")
    suspend fun jarGoal(id: Long): JarGoal?

    /** By primary key: pass the existing row's id to replace it, 0 to add one. */
    @androidx.room.Upsert
    suspend fun upsert(goal: JarGoal)

    @Query("UPDATE jar_goals SET claimedAt = :at, claimedPriceMinor = :price, updatedAt = :at, dirty = 1 WHERE id = :id AND claimedAt IS NULL")
    suspend fun claimJarGoal(id: Long, price: Long, at: Long)

    @Query("UPDATE jar_goals SET claimedAt = NULL, claimedPriceMinor = NULL, updatedAt = :at, dirty = 1 WHERE id = :id")
    suspend fun unclaimJarGoal(id: Long, at: Long)

    /** A reset: every live goal leaves the path at once. Claimed ones stay on the shelf. */
    @Query("UPDATE jar_goals SET retiredAt = :at, updatedAt = :at, dirty = 1 WHERE retiredAt IS NULL AND deletedAt IS NULL")
    suspend fun retireJarGoals(at: Long)

    @Query("UPDATE jar_goals SET deletedAt = :at, updatedAt = :at, dirty = 1 WHERE id = :id")
    suspend fun deleteJarGoal(id: Long, at: Long)

    @Query("SELECT * FROM jar_weeks")
    fun jarWeekLimits(): Flow<List<JarWeekLimit>>

    /** Once per week: the first limit written for a week is the one it keeps. */
    @Insert(onConflict = androidx.room.OnConflictStrategy.IGNORE)
    suspend fun insertJarWeek(week: JarWeekLimit): Long

    // Jar sync (money/JarSync.kt).

    @Query("SELECT * FROM jar_goals WHERE dirty = 1")
    suspend fun dirtyJarGoals(): List<JarGoal>

    @Query("SELECT * FROM jar_goals WHERE syncId = :syncId")
    suspend fun jarGoalBySyncId(syncId: String): JarGoal?

    /** Clean only if unchanged since it was sent, so an edit made meanwhile goes up next time. */
    @Query("UPDATE jar_goals SET dirty = 0 WHERE id = :id AND updatedAt = :updatedAt")
    suspend fun markJarGoalSynced(id: Long, updatedAt: Long)

    @Query("UPDATE jar_goals SET photoUrl = :url WHERE id = :id")
    suspend fun setJarPhotoUrl(id: Long, url: String)

    @Query("UPDATE jar_goals SET currentPriceMinor = :price WHERE id = :id")
    suspend fun setJarCurrentPrice(id: Long, price: Long?)

    @Query("SELECT * FROM jar_weeks WHERE dirty = 1")
    suspend fun dirtyJarWeeks(): List<JarWeekLimit>

    @Query("SELECT * FROM jar_weeks")
    suspend fun jarWeeksNow(): List<JarWeekLimit>

    /** The server's limit for a week replaces this phone's: the first device to close a week decides it. */
    @Query("UPDATE jar_weeks SET limitMinor = :limit, dirty = 0 WHERE weekStart = :weekStart")
    suspend fun applyJarWeek(weekStart: String, limit: Long)

    @Query("SELECT weekStart FROM jar_weeks")
    suspend fun jarWeekStarts(): List<String>

    // ---- thought notes -------------------------------------------------

    @Query("SELECT * FROM thought_notes WHERE deletedAt IS NULL ORDER BY updatedAt DESC")
    fun liveThoughtNotes(): Flow<List<ThoughtNote>>

    @Query("SELECT * FROM thought_notes WHERE syncId = :syncId LIMIT 1")
    suspend fun thoughtNoteBySyncId(syncId: String): ThoughtNote?

    @Query("SELECT * FROM thought_notes WHERE dirty = 1")
    suspend fun dirtyThoughtNotes(): List<ThoughtNote>

    @androidx.room.Upsert
    suspend fun upsert(note: ThoughtNote)

    @Query("UPDATE thought_notes SET dirty = 0 WHERE id = :id AND updatedAt = :updatedAt")
    suspend fun markThoughtNoteSynced(id: Long, updatedAt: Long)

    @Query("UPDATE thought_notes SET deletedAt = :at, updatedAt = :at, dirty = 1 WHERE syncId = :syncId")
    suspend fun softDeleteThoughtNote(syncId: String, at: Long)

    @Query("UPDATE thought_notes SET analysisJson = :analysisJson, analyzedBodyHash = :analyzedBodyHash, updatedAt = :updatedAt, dirty = 0 WHERE syncId = :syncId")
    suspend fun setThoughtNoteAnalysis(syncId: String, analysisJson: String, analyzedBodyHash: String, updatedAt: Long)

    // ---- app state -----------------------------------------------------

    @Query("SELECT * FROM app_state WHERE id = ${AppState.SINGLETON_ID}")
    suspend fun state(): AppState?

    @Query("SELECT * FROM app_state WHERE id = ${AppState.SINGLETON_ID}")
    fun stateFlow(): Flow<AppState?>

    @androidx.room.Upsert
    suspend fun put(state: AppState)
}

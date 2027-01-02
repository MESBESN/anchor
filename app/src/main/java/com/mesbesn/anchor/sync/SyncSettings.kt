package com.mesbesn.anchor.sync

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.first

private val Context.syncDataStore by preferencesDataStore("anchor_sync")

/**
 * Sync bookkeeping only — which server to talk to and the credential to use
 * come from [com.mesbesn.anchor.auth.AuthSettings], set once at sign-in. This
 * tracks how far the last push and pull got.
 *
 * Pull cursors are server-assigned sequence numbers, one per table, not
 * timestamps. The old timestamp watermark was wrong in a way that lost data
 * silently: it compared against createdAt, which the phone supplies, so an
 * entry authored last week and pushed today landed behind a cursor that had
 * already moved past it and was never seen again.
 */
class SyncSettings(private val context: Context) {

    private object Keys {
        val LAST_PUSHED_ENTRY_ID = longPreferencesKey("last_pushed_entry_id")
        val LAST_PUSHED_REVIEW_ID = longPreferencesKey("last_pushed_review_id")
        val LAST_PUSHED_HABIT_ID = longPreferencesKey("last_pushed_habit_id")
        val LAST_PUSHED_HABIT_VERSION_ID = longPreferencesKey("last_pushed_habit_version_id")

        val ENTRIES_SEQ = longPreferencesKey("entries_seq")
        val REVIEWS_SEQ = longPreferencesKey("reviews_seq")
        val HABITS_SEQ = longPreferencesKey("habits_seq")
        val HABIT_VERSIONS_SEQ = longPreferencesKey("habit_versions_seq")
        val HABIT_COMPLETIONS_SEQ = longPreferencesKey("habit_completions_seq")
        val PROJECTS_SEQ = longPreferencesKey("projects_seq")
        val WORK_GOALS_SEQ = longPreferencesKey("work_goals_seq")
        val WORK_NOTES_SEQ = longPreferencesKey("work_notes_seq")
        val ROADMAPS_SEQ = longPreferencesKey("roadmaps_seq")
        val ROADMAP_CATEGORIES_SEQ = longPreferencesKey("roadmap_categories_seq")
        val ROADMAP_NODES_SEQ = longPreferencesKey("roadmap_nodes_seq")
        val ROADMAP_TIMER_SESSIONS_SEQ = longPreferencesKey("roadmap_timer_sessions_seq")
        val THEME_ITEMS_SEQ = longPreferencesKey("theme_items_seq")
        val PEOPLE_SEQ = longPreferencesKey("people_seq")
        val PERSON_NOTES_SEQ = longPreferencesKey("person_notes_seq")
        val MONEY_ENTRIES_SEQ = longPreferencesKey("money_entries_seq")
        val MONEY_SUBSCRIPTIONS_SEQ = longPreferencesKey("money_subscriptions_seq")
        val MONEY_ACCOUNTS_SEQ = longPreferencesKey("money_accounts_seq")
        val CALENDAR_SLOTS_SEQ = longPreferencesKey("calendar_slots_seq")

        val RESTORED = booleanPreferencesKey("restored")
    }

    /** Forgets every sync position, for an account that no longer exists: a new sign-in starts from nothing. */
    suspend fun clear() {
        context.syncDataStore.edit { it.clear() }
    }

    suspend fun snapshot(): Config {
        val prefs = context.syncDataStore.data.first()
        return Config(
            lastPushedEntryId = prefs[Keys.LAST_PUSHED_ENTRY_ID] ?: 0L,
            lastPushedReviewId = prefs[Keys.LAST_PUSHED_REVIEW_ID] ?: 0L,
            lastPushedHabitId = prefs[Keys.LAST_PUSHED_HABIT_ID] ?: 0L,
            lastPushedHabitVersionId = prefs[Keys.LAST_PUSHED_HABIT_VERSION_ID] ?: 0L,
            cursors = Cursors(
                entries = prefs[Keys.ENTRIES_SEQ] ?: 0L,
                reviews = prefs[Keys.REVIEWS_SEQ] ?: 0L,
                habits = prefs[Keys.HABITS_SEQ] ?: 0L,
                habitVersions = prefs[Keys.HABIT_VERSIONS_SEQ] ?: 0L,
                habitCompletions = prefs[Keys.HABIT_COMPLETIONS_SEQ] ?: 0L,
                projects = prefs[Keys.PROJECTS_SEQ] ?: 0L,
                workGoals = prefs[Keys.WORK_GOALS_SEQ] ?: 0L,
                workNotes = prefs[Keys.WORK_NOTES_SEQ] ?: 0L,
                roadmaps = prefs[Keys.ROADMAPS_SEQ] ?: 0L,
                roadmapCategories = prefs[Keys.ROADMAP_CATEGORIES_SEQ] ?: 0L,
                roadmapNodes = prefs[Keys.ROADMAP_NODES_SEQ] ?: 0L,
                roadmapTimerSessions = prefs[Keys.ROADMAP_TIMER_SESSIONS_SEQ] ?: 0L,
                themeItems = prefs[Keys.THEME_ITEMS_SEQ] ?: 0L,
                people = prefs[Keys.PEOPLE_SEQ] ?: 0L,
                personNotes = prefs[Keys.PERSON_NOTES_SEQ] ?: 0L,
                moneyEntries = prefs[Keys.MONEY_ENTRIES_SEQ] ?: 0L,
                moneySubscriptions = prefs[Keys.MONEY_SUBSCRIPTIONS_SEQ] ?: 0L,
                moneyAccounts = prefs[Keys.MONEY_ACCOUNTS_SEQ] ?: 0L,
                calendarSlots = prefs[Keys.CALENDAR_SLOTS_SEQ] ?: 0L,
            ),
            restored = prefs[Keys.RESTORED] ?: false,
        )
    }

    suspend fun recordPush(
        entryWatermark: Long? = null,
        reviewWatermark: Long? = null,
        habitWatermark: Long? = null,
        habitVersionWatermark: Long? = null,
    ) {
        context.syncDataStore.edit {
            if (entryWatermark != null) it[Keys.LAST_PUSHED_ENTRY_ID] = entryWatermark
            if (reviewWatermark != null) it[Keys.LAST_PUSHED_REVIEW_ID] = reviewWatermark
            if (habitWatermark != null) it[Keys.LAST_PUSHED_HABIT_ID] = habitWatermark
            if (habitVersionWatermark != null) {
                it[Keys.LAST_PUSHED_HABIT_VERSION_ID] = habitVersionWatermark
            }
        }
    }

    suspend fun recordCursors(cursors: Cursors) {
        context.syncDataStore.edit {
            it[Keys.ENTRIES_SEQ] = cursors.entries
            it[Keys.REVIEWS_SEQ] = cursors.reviews
            it[Keys.HABITS_SEQ] = cursors.habits
            it[Keys.HABIT_VERSIONS_SEQ] = cursors.habitVersions
            it[Keys.HABIT_COMPLETIONS_SEQ] = cursors.habitCompletions
            it[Keys.PROJECTS_SEQ] = cursors.projects
            it[Keys.WORK_GOALS_SEQ] = cursors.workGoals
            it[Keys.WORK_NOTES_SEQ] = cursors.workNotes
            it[Keys.ROADMAPS_SEQ] = cursors.roadmaps
            it[Keys.ROADMAP_CATEGORIES_SEQ] = cursors.roadmapCategories
            it[Keys.ROADMAP_NODES_SEQ] = cursors.roadmapNodes
            it[Keys.ROADMAP_TIMER_SESSIONS_SEQ] = cursors.roadmapTimerSessions
            it[Keys.THEME_ITEMS_SEQ] = cursors.themeItems
            it[Keys.PEOPLE_SEQ] = cursors.people
            it[Keys.PERSON_NOTES_SEQ] = cursors.personNotes
            it[Keys.MONEY_ENTRIES_SEQ] = cursors.moneyEntries
            it[Keys.MONEY_SUBSCRIPTIONS_SEQ] = cursors.moneySubscriptions
            it[Keys.MONEY_ACCOUNTS_SEQ] = cursors.moneyAccounts
            it[Keys.CALENDAR_SLOTS_SEQ] = cursors.calendarSlots
        }
    }

    /** Restore runs once, on a fresh install. After that the cursors take over. */
    suspend fun markRestored() {
        context.syncDataStore.edit { it[Keys.RESTORED] = true }
    }

    data class Cursors(
        val entries: Long = 0,
        val reviews: Long = 0,
        val habits: Long = 0,
        val habitVersions: Long = 0,
        val habitCompletions: Long = 0,

        // Work is pulled and never pushed, so these cursors only ever move
        // one way. The server bumps a work row's seq when it is edited, which
        // is what lets a cleared goal reach the phone at all.
        val projects: Long = 0,
        val workGoals: Long = 0,
        val workNotes: Long = 0,

        // Roadmaps come down on these like everything else. Their state also
        // goes up, but through queued acts rather than a watermark, so there
        // is nothing push-side to record here.
        val roadmaps: Long = 0,
        val roadmapCategories: Long = 0,
        val roadmapNodes: Long = 0,
        val roadmapTimerSessions: Long = 0,
        val themeItems: Long = 0,
        // People's map is pulled and never pushed, on the same terms as Work.
        // The delivered log goes the other way and needs no cursor: the phone
        // knows which of its own rows it has not sent.
        val people: Long = 0,
        val personNotes: Long = 0,

        // Money goes both ways. Rows are pushed by dirty flag, and these page
        // the website's copy down, tombstones included.
        val moneyEntries: Long = 0,
        val moneySubscriptions: Long = 0,
        val moneyAccounts: Long = 0,

        // The calendar goes both ways too, the same way money does.
        val calendarSlots: Long = 0,
    )

    data class Config(
        val lastPushedEntryId: Long,
        val lastPushedReviewId: Long,
        val lastPushedHabitId: Long,
        val lastPushedHabitVersionId: Long,
        val cursors: Cursors,
        val restored: Boolean,
    )
}

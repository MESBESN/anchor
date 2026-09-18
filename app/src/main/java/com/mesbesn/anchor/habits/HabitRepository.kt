package com.mesbesn.anchor.habits

import android.content.Context
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.data.Habit
import com.mesbesn.anchor.data.HabitCompletion
import com.mesbesn.anchor.data.HabitVersion
import com.mesbesn.anchor.sync.SyncManager
import java.time.LocalDate
import java.util.UUID
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine

/** "HH:MM" on a 24-hour clock. Deliberately a wall-clock string, not an instant. */
fun isValidTime(value: String): Boolean = Regex("^([01]\\d|2[0-3]):[0-5]\\d$").matches(value)

/** Which part of a habit's version number an edit moves. */
enum class Bump { MAJOR, MINOR, PATCH }

/**
 * One habit as the screen wants it: current wording, whether it is done today,
 * and the trail of versions behind it.
 */
data class HabitView(
    val id: Long,
    val syncId: String,
    val title: String,
    val note: String?,
    val atTime: String?,
    val version: String,
    val versionSyncId: String?,
    val entrySyncId: String?,
    val archived: Boolean,
    val position: Int?,
    val doneToday: Boolean,
    val history: List<HabitVersion>,
    val streak: Int,
)

/**
 * Habits, and the log of doing them.
 *
 * Nothing here resets. A habit's daily checkmark is a row keyed on the local
 * date, so "today" is a query and yesterday's answer is still on disk — which
 * is what makes a streak possible at all. Unchecking writes a tombstone rather
 * than deleting, so a device that was offline learns the completion was undone
 * instead of resurrecting it on the next sync.
 *
 * A habit's text lives in its versions. Editing appends a new one, numbered
 * major.minor.patch, with the segment chosen by whoever is writing it — the
 * app cannot tell a typo fix from a changed commitment by reading the diff.
 */
class HabitRepository private constructor(private val context: Context) {

    private val dao = AnchorDatabase.get(context).dao()

    fun habits(today: String = todayLocal()): Flow<List<HabitView>> =
        combine(
            dao.allHabits(),
            dao.allHabitVersions(),
            dao.completionsOn(today),
            dao.allCompletions(),
        ) { habits, versions, doneToday, allCompletions ->
            val versionsByHabit = versions.groupBy { it.habitSyncId }
            val doneIds = doneToday.map { it.habitSyncId }.toSet()
            val datesByHabit = allCompletions.groupBy({ it.habitSyncId }, { it.localDate })

            habits.map { habit ->
                val history = (versionsByHabit[habit.syncId] ?: emptyList())
                    .sortedWith(compareByDescending<HabitVersion> { it.major }
                        .thenByDescending { it.minor }
                        .thenByDescending { it.patch })
                val current = history.firstOrNull()
                HabitView(
                    id = habit.id,
                    syncId = habit.syncId,
                    title = current?.title.orEmpty(),
                    note = current?.note,
                    atTime = current?.atTime,
                    version = current?.version ?: "0.0.0",
                    versionSyncId = current?.syncId,
                    entrySyncId = habit.entrySyncId,
                    archived = habit.archivedAt != null,
                    position = habit.position,
                    doneToday = habit.syncId in doneIds,
                    history = history,
                    streak = streakLength(datesByHabit[habit.syncId].orEmpty().toSet(), today),
                )
            }
                // An order set by hand beats anything worked out for you — you
                // dragged it there on purpose. Failing that, timed habits come
                // first in clock order, since a list putting "before bed" above
                // "on waking" is one you would re-sort in your head each morning.
                .sortedWith(
                    compareBy<HabitView, Int?>(nullsLast()) { it.position }
                        .thenBy(nullsLast()) { it.atTime },
                )
        }

    /** A habit and its first version are written together — text is not optional. */
    suspend fun create(
        title: String,
        note: String? = null,
        entrySyncId: String? = null,
        atTime: String? = null,
    ): String {
        val now = System.currentTimeMillis()
        val habitSyncId = UUID.randomUUID().toString()
        dao.insert(
            Habit(
                syncId = habitSyncId,
                entrySyncId = entrySyncId,
                createdAt = now,
            ),
        )
        dao.insert(
            HabitVersion(
                syncId = UUID.randomUUID().toString(),
                habitSyncId = habitSyncId,
                title = title.trim(),
                note = note?.trim()?.takeIf { it.isNotEmpty() },
                atTime = atTime,
                createdAt = now,
            ),
        )
        HabitAlarm.rescheduleAsync(context)
        SyncManager.get(context).syncNowAsync()
        return habitSyncId
    }

    /**
     * An edit appends a version rather than replacing one, so the old wording
     * stays readable and the habit gains a history the way an entry has a
     * review history.
     */
    suspend fun edit(
        habitSyncId: String,
        title: String,
        note: String?,
        bump: Bump,
        atTime: String? = null,
    ) {
        val current = dao.versionsFor(habitSyncId).firstOrNull()
        val next = when (bump) {
            Bump.MAJOR -> Triple((current?.major ?: 0) + 1, 0, 0)
            Bump.MINOR -> Triple(current?.major ?: 0, (current?.minor ?: 0) + 1, 0)
            Bump.PATCH -> Triple(current?.major ?: 0, current?.minor ?: 0, (current?.patch ?: 0) + 1)
        }
        dao.insert(
            HabitVersion(
                syncId = UUID.randomUUID().toString(),
                habitSyncId = habitSyncId,
                major = next.first,
                minor = next.second,
                patch = next.third,
                title = title.trim(),
                note = note?.trim()?.takeIf { it.isNotEmpty() },
                atTime = atTime,
                createdAt = System.currentTimeMillis(),
            ),
        )
        HabitAlarm.rescheduleAsync(context)
        SyncManager.get(context).syncNowAsync()
    }

    /** Saves the order habits were dragged into. Rewritten wholesale — the list is short. */
    suspend fun reorder(orderedSyncIds: List<String>) {
        val now = System.currentTimeMillis()
        orderedSyncIds.forEachIndexed { index, syncId ->
            val habit = dao.habitBySyncId(syncId) ?: return@forEachIndexed
            dao.update(habit.copy(position = index, positionUpdatedAt = now))
        }
        SyncManager.get(context).syncNowAsync()
    }

    /** Stopping a habit archives it. The history it built stays. */
    suspend fun setArchived(habitSyncId: String, archived: Boolean) {
        val habit = dao.habitBySyncId(habitSyncId) ?: return
        dao.update(habit.copy(archivedAt = if (archived) System.currentTimeMillis() else null))
        HabitAlarm.rescheduleAsync(context)
        SyncManager.get(context).syncNowAsync()
    }

    /**
     * Checking a habit off, or taking it back. Re-checking a day that was
     * undone revives the same row rather than writing a second one, so a
     * (habit, day) stays a single record.
     */
    suspend fun setDone(habitSyncId: String, done: Boolean, date: String = todayLocal()) {
        val now = System.currentTimeMillis()
        val existing = dao.completionFor(habitSyncId, date)
        if (existing == null) {
            if (!done) return
            dao.insert(
                HabitCompletion(
                    syncId = UUID.randomUUID().toString(),
                    habitSyncId = habitSyncId,
                    // Stamped so an old streak still means what it meant: this
                    // records doing the habit as it was worded that day.
                    versionSyncId = dao.versionsFor(habitSyncId).firstOrNull()?.syncId,
                    localDate = date,
                    createdAt = now,
                    dirty = true,
                ),
            )
        } else {
            dao.update(existing.copy(deletedAt = if (done) null else now, dirty = true))
        }
        SyncManager.get(context).syncNowAsync()
    }

    companion object {
        @Volatile
        private var instance: HabitRepository? = null

        fun get(context: Context): HabitRepository =
            instance ?: synchronized(this) {
                instance ?: HabitRepository(context.applicationContext).also { instance = it }
            }

        /** Today as this device reckons it — never derived from a UTC instant. */
        fun todayLocal(): String = LocalDate.now().toString()

        /**
         * Consecutive days ending today, or ending yesterday if today has not
         * been done yet — so a streak is not reported broken at midnight
         * merely because the day is young.
         */
        fun streakLength(dates: Set<String>, today: String): Int {
            var cursor = LocalDate.parse(today)
            if (cursor.toString() !in dates) cursor = cursor.minusDays(1)
            var count = 0
            while (cursor.toString() in dates) {
                count++
                cursor = cursor.minusDays(1)
            }
            return count
        }
    }
}

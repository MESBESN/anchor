package com.mesbesn.anchor.calendar

import android.content.Context
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.data.CalendarSlot
import com.mesbesn.anchor.habits.HabitRepository
import com.mesbesn.anchor.roadmap.RoadmapRepository
import com.mesbesn.anchor.sync.SyncManager
import com.mesbesn.anchor.work.WorkRepository
import java.time.LocalDate
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine

/** A habit with a time, as the calendar shows it. */
data class TimedHabit(val title: String, val atTime: String)

data class CalendarWeek(
    val friday: String,
    val days: List<String> = emptyList(),
    /** By [slotId]. An hour with nothing written has no row. */
    val slots: Map<String, CalendarSlot> = emptyMap(),
    val habits: List<TimedHabit> = emptyList(),
    val work: List<WeekProject> = emptyList(),
    val roadmap: WeekRoadmap = WeekRoadmap(),
) {
    fun slot(date: String, hour: Int?): CalendarSlot? = slots[slotId(date, hour)]
    fun habitsAt(hour: Int): List<TimedHabit> = habits.filter { habitHour(it.atTime) == hour }

    /** Habits outside 09:00 to midnight, listed with the day instead. */
    val outsideHabits: List<TimedHabit> get() = habits.filter { habitHour(it.atTime) == null }
}

/**
 * The calendar: the hours you wrote, and what else the week holds (habits with
 * a time, the week's Work goals, the roadmaps), read together for one week.
 * Writes land here first and sync after, both ways; see SyncManager.applyCalendar.
 */
class CalendarRepository private constructor(private val context: Context) {

    private val dao = AnchorDatabase.get(context).dao()

    fun week(friday: String): Flow<CalendarWeek> {
        val days = (0L..6L).map { LocalDate.parse(friday).plusDays(it).toString() }
        return combine(
            dao.calendarSlotsBetween(days.first(), days.last()),
            HabitRepository.get(context).habits(),
            WorkRepository.get(context).week(friday),
            RoadmapRepository.get(context).roadmaps(),
        ) { slots, habits, work, roadmaps ->
            CalendarWeek(
                friday = friday,
                days = days,
                slots = slots.associateBy { it.syncId },
                habits = habits
                    .filter { !it.archived && it.atTime != null }
                    .map { TimedHabit(it.title, it.atTime!!) }
                    .sortedBy { it.atTime },
                work = weekGoals(work.thisWeek, friday),
                roadmap = weekRoadmap(roadmaps, friday),
            )
        }
    }

    /** One hour (or the day line, [hour] null) written. The tick stays unless the plan is cleared. */
    suspend fun save(date: String, hour: Int?, plan: String, actual: String) {
        val existing = dao.calendarSlotBySyncId(slotId(date, hour))
        write(date, hour, plan, actual, done = existing?.done ?: false)
    }

    /** The one-tap tick. Does nothing to an hour with no plan. */
    suspend fun setDone(date: String, hour: Int, done: Boolean) {
        val existing = dao.calendarSlotBySyncId(slotId(date, hour)) ?: return
        write(date, hour, existing.plan, existing.actual, done)
    }

    private suspend fun write(date: String, hour: Int?, plan: String, actual: String, done: Boolean) {
        val id = slotId(date, hour)
        val existing = dao.calendarSlotBySyncId(id)
        val newPlan = plan.trim().take(MAX_TEXT)
        val newActual = if (hour == null) "" else actual.trim().take(MAX_TEXT)
        val newDone = done && hour != null && newPlan.isNotEmpty()
        if (existing == null && newPlan.isEmpty() && newActual.isEmpty()) return
        if (existing != null && existing.plan == newPlan && existing.actual == newActual && existing.done == newDone) return
        dao.upsert(
            CalendarSlot(
                id = existing?.id ?: 0,
                syncId = id,
                localDate = date,
                hour = hour,
                plan = newPlan,
                actual = newActual,
                done = newDone,
                updatedAt = System.currentTimeMillis(),
                dirty = true,
            ),
        )
        SyncManager.get(context).syncNowAsync()
    }

    companion object {
        @Volatile
        private var instance: CalendarRepository? = null

        fun get(context: Context): CalendarRepository =
            instance ?: synchronized(this) {
                instance ?: CalendarRepository(context.applicationContext).also { instance = it }
            }
    }
}

package com.mesbesn.anchor.habits

import android.content.Context
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.data.Routine
import com.mesbesn.anchor.data.RoutineCheck
import com.mesbesn.anchor.data.RoutineItem
import com.mesbesn.anchor.sync.SyncManager
import java.util.UUID
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first

/** "morning", "night" or "any": when in the day a routine belongs. */
enum class RoutineTime(val wire: String, val label: String) {
    MORNING("morning", "Morning"), ANY("any", "Any time"), NIGHT("night", "Night");

    companion object {
        fun of(wire: String?): RoutineTime = entries.firstOrNull { it.wire == wire } ?: ANY
    }
}

/** One line of a routine as the checklist shows it. */
data class RoutineLineView(
    val syncId: String,
    val kind: RoutineItemKind,
    val title: String,
    val habitSyncId: String?,
    val childSyncId: String?,
    val done: Boolean,
    /** A step's own streak, a habit's streak, a nested routine's streak. */
    val streak: Int,
    /** For a nested routine: what is left inside it today. */
    val left: Int = 0,
    val total: Int = 0,
)

/** One routine as the Habits page wants it. */
data class RoutineView(
    val syncId: String,
    val name: String,
    val time: RoutineTime,
    val remindAt: String?,
    val position: Int,
    val archived: Boolean,
    val lines: List<RoutineLineView>,
    val doneToday: Boolean,
    val streak: Int,
    /** Things still to tick today, nested routines opened up. */
    val left: Int,
    val total: Int,
    /** Titles of what is left, for the reminder. */
    val leftTitles: List<String>,
)

/**
 * Routines: named runs of steps, habits and other routines, each with a
 * streak. See [RoutineMath] for the rules; this is where they meet the
 * database. Ticking a habit line ticks the real habit through
 * [HabitRepository], so there is only ever one record of doing it.
 */
class RoutineRepository private constructor(private val context: Context) {

    private val dao = AnchorDatabase.get(context).routineDao()
    private val habits = HabitRepository.get(context)

    fun routines(today: String = HabitRepository.todayLocal()): Flow<List<RoutineView>> =
        combine(dao.routines(), dao.items(), dao.checks(), habits.habits(today)) { routines, items, checks, habitViews ->
            build(routines, items, checks, habitViews, today)
        }

    suspend fun routinesNow(today: String = HabitRepository.todayLocal()): List<RoutineView> =
        build(dao.routinesNow(), dao.itemsNow(), dao.checksNow(), habits.habits(today).first(), today)

    private fun build(
        routines: List<Routine>,
        items: List<RoutineItem>,
        checks: List<RoutineCheck>,
        habitViews: List<HabitView>,
        today: String,
    ): List<RoutineView> {
        val habitById = habitViews.associateBy { it.syncId }
        val routineById = routines.associateBy { it.syncId }
        val daysByTarget = checks.groupBy { it.targetSyncId }.mapValues { (_, list) -> list.map { it.localDate }.toSet() }
        val itemsByRoutine = items.groupBy { it.routineSyncId }
        val world = RoutineWorld(
            routines = routines.associate { r ->
                r.syncId to RoutineShape(
                    r.syncId,
                    r.archivedAt != null,
                    itemsByRoutine[r.syncId].orEmpty().mapNotNull { it.toLine() },
                )
            },
            stepDays = daysByTarget,
            habitDays = habitViews.filter { it.doneToday }.associate { it.syncId to setOf(today) },
            activeHabits = habitViews.filter { !it.archived }.map { it.syncId }.toSet(),
        )
        fun titleOf(leaf: RoutineLeaf): String = when (leaf.kind) {
            RoutineItemKind.HABIT -> habitById[leaf.id]?.title.orEmpty()
            else -> items.firstOrNull { it.syncId == leaf.id }?.title.orEmpty()
        }
        fun streakOf(routineId: String): Int =
            RoutineMath.routineStreak(daysByTarget[routineId].orEmpty(), RoutineMath.isDone(world, routineId, today), today)

        return routines.map { r ->
            val leaves = RoutineMath.leaves(world, r.syncId)
            val open = leaves.filter { !RoutineMath.leafDone(world, it, today) }
            val lines = itemsByRoutine[r.syncId].orEmpty().mapNotNull { item ->
                when (RoutineItemKind.of(item.kind)) {
                    RoutineItemKind.STEP -> RoutineLineView(
                        item.syncId, RoutineItemKind.STEP, item.title.orEmpty(), null, null,
                        done = today in daysByTarget[item.syncId].orEmpty(),
                        streak = RoutineMath.streak(daysByTarget[item.syncId].orEmpty(), today),
                    )
                    RoutineItemKind.HABIT -> {
                        val habit = habitById[item.habitSyncId] ?: return@mapNotNull null
                        if (habit.archived) return@mapNotNull null
                        RoutineLineView(item.syncId, RoutineItemKind.HABIT, habit.title, habit.syncId, null, habit.doneToday, habit.streak)
                    }
                    RoutineItemKind.ROUTINE -> {
                        val child = routineById[item.childRoutineSyncId] ?: return@mapNotNull null
                        if (child.archivedAt != null) return@mapNotNull null
                        val total = RoutineMath.leaves(world, child.syncId).size
                        val left = RoutineMath.stepsLeft(world, child.syncId, today)
                        RoutineLineView(
                            item.syncId, RoutineItemKind.ROUTINE, child.name, null, child.syncId,
                            done = total > 0 && left == 0, streak = streakOf(child.syncId), left = left, total = total,
                        )
                    }
                    null -> null
                }
            }
            RoutineView(
                syncId = r.syncId,
                name = r.name,
                time = RoutineTime.of(r.timeOfDay),
                remindAt = r.remindAt,
                position = r.position,
                archived = r.archivedAt != null,
                lines = lines,
                doneToday = leaves.isNotEmpty() && open.isEmpty(),
                streak = streakOf(r.syncId),
                left = open.size,
                total = leaves.size,
                leftTitles = open.map(::titleOf),
            )
        }.sortedWith(compareBy<RoutineView> { it.archived }.thenBy { it.position }.thenBy { it.time.ordinal })
    }

    // ---- routines ------------------------------------------------------------

    suspend fun create(name: String, time: RoutineTime, remindAt: String?): String {
        val now = System.currentTimeMillis()
        val syncId = UUID.randomUUID().toString()
        val position = (dao.routinesNow().maxOfOrNull { it.position } ?: -1) + 1
        dao.insert(
            Routine(
                syncId = syncId, name = name.trim(), timeOfDay = time.wire,
                remindAt = remindAt?.takeIf(::isValidTime), position = position, createdAt = now, updatedAt = now,
            ),
        )
        changed()
        return syncId
    }

    suspend fun edit(syncId: String, name: String, time: RoutineTime, remindAt: String?) {
        val routine = dao.routine(syncId) ?: return
        dao.update(
            routine.copy(
                name = name.trim().ifEmpty { routine.name }, timeOfDay = time.wire,
                remindAt = remindAt?.takeIf(::isValidTime), updatedAt = System.currentTimeMillis(), dirty = true,
            ),
        )
        changed()
    }

    suspend fun setArchived(syncId: String, archived: Boolean) {
        val routine = dao.routine(syncId) ?: return
        val now = System.currentTimeMillis()
        dao.update(routine.copy(archivedAt = if (archived) now else null, updatedAt = now, dirty = true))
        recompute()
        changed()
    }

    /** Gone for good: the routine, its lines, and lines elsewhere pointing at it. */
    suspend fun delete(syncId: String) {
        val routine = dao.routine(syncId) ?: return
        val now = System.currentTimeMillis()
        dao.update(routine.copy(deletedAt = now, updatedAt = now, dirty = true))
        dao.itemsNow().filter { it.routineSyncId == syncId || it.childRoutineSyncId == syncId }.forEach {
            dao.update(it.copy(deletedAt = now, updatedAt = now, dirty = true))
        }
        recompute()
        changed()
    }

    suspend fun reorder(orderedSyncIds: List<String>) {
        val now = System.currentTimeMillis()
        orderedSyncIds.forEachIndexed { index, id ->
            val routine = dao.routine(id) ?: return@forEachIndexed
            if (routine.position != index) dao.update(routine.copy(position = index, updatedAt = now, dirty = true))
        }
        changed()
    }

    // ---- lines ---------------------------------------------------------------

    suspend fun addStep(routineSyncId: String, title: String) {
        if (title.isBlank()) return
        addLine(routineSyncId, RoutineItemKind.STEP, title = title.trim())
    }

    suspend fun addHabit(routineSyncId: String, habitSyncId: String) =
        addLine(routineSyncId, RoutineItemKind.HABIT, habitSyncId = habitSyncId)

    /** False when nesting [childSyncId] here would make a loop; nothing is written then. */
    suspend fun addRoutine(routineSyncId: String, childSyncId: String): Boolean {
        if (RoutineMath.wouldCycle(childrenMap(), routineSyncId, childSyncId)) return false
        addLine(routineSyncId, RoutineItemKind.ROUTINE, childSyncId = childSyncId)
        return true
    }

    /** Routines that could go inside [routineSyncId] without closing a loop. */
    suspend fun nestable(routineSyncId: String): List<Routine> {
        val children = childrenMap()
        return dao.routinesNow().filter { it.archivedAt == null && !RoutineMath.wouldCycle(children, routineSyncId, it.syncId) }
    }

    private suspend fun childrenMap(): Map<String, List<String>> =
        dao.itemsNow().filter { it.kind == RoutineItemKind.ROUTINE.wire && it.childRoutineSyncId != null }
            .groupBy({ it.routineSyncId }, { it.childRoutineSyncId!! })

    private suspend fun addLine(
        routineSyncId: String,
        kind: RoutineItemKind,
        title: String? = null,
        habitSyncId: String? = null,
        childSyncId: String? = null,
    ) {
        val now = System.currentTimeMillis()
        val position = (dao.itemsNow().filter { it.routineSyncId == routineSyncId }.maxOfOrNull { it.position } ?: -1) + 1
        dao.insert(
            RoutineItem(
                syncId = UUID.randomUUID().toString(), routineSyncId = routineSyncId, position = position,
                kind = kind.wire, title = title, habitSyncId = habitSyncId, childRoutineSyncId = childSyncId,
                createdAt = now, updatedAt = now,
            ),
        )
        recompute()
        changed()
    }

    suspend fun renameStep(itemSyncId: String, title: String) {
        val item = dao.item(itemSyncId) ?: return
        if (title.isBlank()) return
        dao.update(item.copy(title = title.trim(), updatedAt = System.currentTimeMillis(), dirty = true))
        changed()
    }

    suspend fun removeLine(itemSyncId: String) {
        val item = dao.item(itemSyncId) ?: return
        val now = System.currentTimeMillis()
        dao.update(item.copy(deletedAt = now, updatedAt = now, dirty = true))
        recompute()
        changed()
    }

    suspend fun reorderLines(orderedSyncIds: List<String>) {
        val now = System.currentTimeMillis()
        orderedSyncIds.forEachIndexed { index, id ->
            val item = dao.item(id) ?: return@forEachIndexed
            if (item.position != index) dao.update(item.copy(position = index, updatedAt = now, dirty = true))
        }
        changed()
    }

    // ---- ticking ---------------------------------------------------------------

    /**
     * Ticks a line. A step is its own check; a habit line ticks the habit
     * itself (and [HabitRepository] then calls [recompute]).
     */
    suspend fun tick(line: RoutineLineView, done: Boolean, date: String = HabitRepository.todayLocal()) {
        when (line.kind) {
            RoutineItemKind.STEP -> {
                setCheck(line.syncId, RoutineItemKind.STEP.wire, done, date)
                recompute(date)
                changed()
            }
            RoutineItemKind.HABIT -> line.habitSyncId?.let { habits.setDone(it, done, date) }
            RoutineItemKind.ROUTINE -> Unit
        }
    }

    private suspend fun setCheck(target: String, kind: String, done: Boolean, date: String) {
        val now = System.currentTimeMillis()
        val existing = dao.check(target, date)
        if (existing == null) {
            if (!done) return
            dao.insert(
                RoutineCheck(
                    syncId = UUID.randomUUID().toString(), targetSyncId = target, kind = kind,
                    localDate = date, createdAt = now, updatedAt = now,
                ),
            )
        } else if ((existing.deletedAt == null) != done) {
            dao.update(existing.copy(deletedAt = if (done) null else now, updatedAt = now, dirty = true))
        }
    }

    /**
     * Writes down, for [date], which routines are done. Called after every
     * tick, here and from [HabitRepository], so a routine's streak keeps what
     * was true on the day.
     */
    suspend fun recompute(date: String = HabitRepository.todayLocal()) {
        val views = routinesNow(date)
        var wrote = false
        for (view in views) {
            val recorded = dao.check(view.syncId, date)?.let { it.deletedAt == null } == true
            if (recorded != view.doneToday) {
                setCheck(view.syncId, RoutineItemKind.ROUTINE.wire, view.doneToday, date)
                wrote = true
            }
        }
        if (wrote) SyncManager.get(context).syncNowAsync()
    }

    private fun changed() {
        RoutineAlarm.rescheduleAsync(context)
        SyncManager.get(context).syncNowAsync()
    }

    companion object {
        @Volatile
        private var instance: RoutineRepository? = null

        fun get(context: Context): RoutineRepository =
            instance ?: synchronized(this) {
                instance ?: RoutineRepository(context.applicationContext).also { instance = it }
            }

        internal fun RoutineItem.toLine(): RoutineLine? {
            val kind = RoutineItemKind.of(kind) ?: return null
            return RoutineLine(syncId, kind, habitId = habitSyncId, childId = childRoutineSyncId)
        }
    }
}

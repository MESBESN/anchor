package com.mesbesn.anchor.habits

import java.time.LocalDate

/** What a line in a routine is: a plain check, one of your habits, or another routine. */
enum class RoutineItemKind(val wire: String) {
    STEP("step"), HABIT("habit"), ROUTINE("routine");

    companion object {
        fun of(wire: String?): RoutineItemKind? = entries.firstOrNull { it.wire == wire }
    }
}

/** One line of a routine as the rules see it: only what decides "done". */
data class RoutineLine(
    val id: String,
    val kind: RoutineItemKind,
    val habitId: String? = null,
    val childId: String? = null,
)

/** A routine as the rules see it. [lines] are live ones, in order. */
data class RoutineShape(val id: String, val archived: Boolean, val lines: List<RoutineLine>)

/**
 * Everything "is it done" needs to know on any day.
 *
 * [stepDays] is, per step line id, the days it was ticked. [habitDays] is, per
 * habit, the days it counts as done (a goal habit only on days it reached its
 * daily amount). [activeHabits] are the habits that still exist and are not
 * stopped: a line pointing anywhere else is left out rather than blocking the
 * routine forever.
 */
data class RoutineWorld(
    val routines: Map<String, RoutineShape>,
    val stepDays: Map<String, Set<String>>,
    val habitDays: Map<String, Set<String>>,
    val activeHabits: Set<String>,
)

/** One thing to do at the bottom of a routine, nested routines opened up. */
data class RoutineLeaf(val key: String, val kind: RoutineItemKind, val id: String)

/**
 * The rules of routines, shared word for word with web/lib/routines.ts and
 * pinned by the same numbers in RoutineMathTest.kt and
 * web/scripts/check-routines.mjs.
 *
 * A routine is done on a day when every line in it is: a step when it was
 * ticked, a habit when the habit itself was done, a nested routine when it is
 * done in turn. An empty routine is never done, so it cannot hand out free
 * streak days. Nesting never loops: [wouldCycle] refuses the line that would
 * close a loop, and the walk here skips one that slipped in anyway.
 */
object RoutineMath {

    /** The things to tick, nested routines flattened, each habit or step once. */
    fun leaves(world: RoutineWorld, routineId: String): List<RoutineLeaf> {
        val out = LinkedHashMap<String, RoutineLeaf>()
        fun walk(id: String, path: Set<String>) {
            val routine = world.routines[id] ?: return
            for (line in routine.lines) {
                when (line.kind) {
                    RoutineItemKind.STEP -> out.putIfAbsent("s:${line.id}", RoutineLeaf("s:${line.id}", line.kind, line.id))
                    RoutineItemKind.HABIT -> {
                        val habit = line.habitId ?: continue
                        if (habit in world.activeHabits) out.putIfAbsent("h:$habit", RoutineLeaf("h:$habit", line.kind, habit))
                    }
                    RoutineItemKind.ROUTINE -> {
                        val child = line.childId ?: continue
                        val shape = world.routines[child] ?: continue
                        if (shape.archived || child in path) continue
                        walk(child, path + child)
                    }
                }
            }
        }
        walk(routineId, setOf(routineId))
        return out.values.toList()
    }

    fun leafDone(world: RoutineWorld, leaf: RoutineLeaf, date: String): Boolean = when (leaf.kind) {
        RoutineItemKind.STEP -> date in world.stepDays[leaf.id].orEmpty()
        RoutineItemKind.HABIT -> date in world.habitDays[leaf.id].orEmpty()
        RoutineItemKind.ROUTINE -> false
    }

    /** Every line done, nested routines all the way down. Empty is never done. */
    fun isDone(world: RoutineWorld, routineId: String, date: String): Boolean {
        val leaves = leaves(world, routineId)
        return leaves.isNotEmpty() && leaves.all { leafDone(world, it, date) }
    }

    /** How many things are still to tick today: what the row and the reminder say. */
    fun stepsLeft(world: RoutineWorld, routineId: String, date: String): Int =
        leaves(world, routineId).count { !leafDone(world, it, date) }

    /**
     * True when putting [childId] inside [parentId] would make a loop: the
     * child is the parent, or the parent is already somewhere inside the child.
     * [children] maps each routine to the routines its lines point at.
     */
    fun wouldCycle(children: Map<String, List<String>>, parentId: String, childId: String): Boolean {
        if (parentId == childId) return true
        val seen = HashSet<String>()
        val stack = ArrayDeque(listOf(childId))
        while (stack.isNotEmpty()) {
            val id = stack.removeLast()
            if (id == parentId) return true
            if (!seen.add(id)) continue
            children[id]?.let { stack.addAll(it) }
        }
        return false
    }

    /**
     * Consecutive days ending today, or ending yesterday when today is not
     * done yet: a streak is not broken merely because the day is young. The
     * same rule as a habit's.
     */
    fun streak(dates: Set<String>, today: String): Int {
        var cursor = LocalDate.parse(today)
        if (cursor.toString() !in dates) cursor = cursor.minusDays(1)
        var count = 0
        while (cursor.toString() in dates) {
            count++
            cursor = cursor.minusDays(1)
        }
        return count
    }

    /**
     * A routine's streak. The days written down are what was true each day;
     * today is what is true now, which wins in case the record lags a tick.
     */
    fun routineStreak(recorded: Set<String>, doneToday: Boolean, today: String): Int =
        streak(if (doneToday) recorded + today else recorded - today, today)

    /** Days worth a bigger moment: a week, a month, a hundred, then every hundred. */
    fun isMilestone(streak: Int): Boolean =
        streak == 7 || streak == 30 || (streak >= 100 && streak % 100 == 0)

    /**
     * How big the flame stands: 0 an ember (no streak), 1 a first flame,
     * 2 from a week, 3 from a month, 4 from a hundred days.
     */
    fun flameTier(streak: Int): Int = when {
        streak <= 0 -> 0
        streak < 7 -> 1
        streak < 30 -> 2
        streak < 100 -> 3
        else -> 4
    }

    /** What a routine's row says on the right of its name. */
    fun leftLabel(left: Int, total: Int): String = when {
        total == 0 -> "Empty"
        left == 0 -> "Done"
        left == 1 -> "1 step left"
        else -> "$left steps left"
    }

    /** The reminder's line: what is left, by name, at most three. */
    fun reminderText(leftTitles: List<String>): String {
        if (leftTitles.isEmpty()) return "All done."
        val shown = leftTitles.take(3).joinToString(", ")
        val more = leftTitles.size - 3
        val count = if (leftTitles.size == 1) "1 step left" else "${leftTitles.size} steps left"
        return if (more > 0) "$count · $shown +$more" else "$count · $shown"
    }
}

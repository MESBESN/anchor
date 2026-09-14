package com.mesbesn.anchor.roadmap

import android.content.Context
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.data.Roadmap
import com.mesbesn.anchor.data.RoadmapCategory
import com.mesbesn.anchor.data.RoadmapNode
import com.mesbesn.anchor.data.RoadmapNodeAction
import com.mesbesn.anchor.data.RoadmapTimerSession
import com.mesbesn.anchor.sync.SyncManager
import com.mesbesn.anchor.work.WorkRepository
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.UUID
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine

enum class StepState { DONE, ACTIVE, AVAILABLE, LOCKED }

data class StepView(
    val node: RoadmapNode,
    val state: StepState,
    val waitingOn: List<String>,
    val normalHours: Double,
    val youHours: Double,
    val realHours: Double,
    val running: Boolean,
) {
    val clientId: String get() = node.clientId
    val title: String get() = node.title
}

data class CategoryView(
    val category: RoadmapCategory,
    val steps: List<StepView>,
    val youHours: Double,
    val doneYouHours: Double,
    val expectedYouHours: Double,
    val daysLeft: Long,
) {
    val title: String get() = category.title
    val doneCount: Int get() = steps.count { it.state == StepState.DONE }
    val finished: Boolean get() = steps.isNotEmpty() && doneCount == steps.size
    val behindHours: Double get() = expectedYouHours - doneYouHours
    val passed: Boolean get() = daysLeft < 0 && !finished
    val shifted: Boolean get() = category.deadline != category.originalDeadline
}

data class RoadmapView(
    val roadmap: Roadmap,
    val categories: List<CategoryView>,
    val steps: List<StepView>,
    val running: RoadmapTimerSession?,
    val measuredSpeed: Double?,
) {
    val active: List<StepView> get() = steps.filter { it.state == StepState.ACTIVE }
    val available: List<StepView> get() = steps.filter { it.state == StepState.AVAILABLE }
    val recentlyDone: List<StepView>
        get() = steps.filter { it.state == StepState.DONE }.sortedByDescending { it.node.doneAt ?: 0 }
    val normalHours: Double get() = steps.sumOf { it.normalHours }
    val youHours: Double get() = steps.sumOf { it.youHours }
    val doneYouHours: Double get() = steps.filter { it.state == StepState.DONE }.sumOf { it.youHours }
}

/**
 * The phone's half of roadmaps: reading them, acting on steps, and the timer.
 *
 * Every act lands locally first, so the screen answers the tap at once, and is
 * queued for the server. The server applies the queue in the order things were
 * done and writes the done line into the work note, so that line reads the
 * same whichever device the step was finished on.
 *
 * The rules for what is unlocked, what a step should take and whether a
 * category is on pace are the website's (lib/roadmap.ts), repeated here so the
 * phone can answer without a connection.
 */
class RoadmapRepository private constructor(private val context: Context) {

    private val dao = AnchorDatabase.get(context).dao()

    fun roadmaps(): Flow<List<RoadmapView>> =
        combine(
            dao.allRoadmaps(),
            dao.allRoadmapCategories(),
            dao.allRoadmapNodes(),
            dao.allRoadmapTimerSessions(),
        ) { roadmaps, categories, nodes, sessions ->
            roadmaps.map { build(it, categories, nodes, sessions, WorkRepository.todayLocalDate(), System.currentTimeMillis()) }
        }

    suspend fun snapshot(): List<RoadmapView> {
        val now = System.currentTimeMillis()
        val today = WorkRepository.todayLocalDate()
        val categories = dao.roadmapCategoriesNow()
        val nodes = dao.roadmapNodesNow()
        val sessions = dao.roadmapTimerSessionsNow()
        return dao.roadmapsNow().map { build(it, categories, nodes, sessions, today, now) }
    }

    // ---- acts on steps ---------------------------------------------------

    suspend fun start(nodeClientId: String) {
        val node = dao.roadmapNodeByClientId(nodeClientId) ?: return
        if (node.doneAt != null || node.startedAt != null) return
        val now = System.currentTimeMillis()
        dao.putRoadmapNode(node.copy(startedAt = now))
        queue(nodeClientId, "start", now)
    }

    suspend fun setAside(nodeClientId: String) {
        val node = dao.roadmapNodeByClientId(nodeClientId) ?: return
        if (node.doneAt != null) return
        stopTimerIfOn(nodeClientId)
        val now = System.currentTimeMillis()
        dao.putRoadmapNode(node.copy(startedAt = null))
        queue(nodeClientId, "set-aside", now)
    }

    suspend fun done(nodeClientId: String) {
        val node = dao.roadmapNodeByClientId(nodeClientId) ?: return
        if (node.doneAt != null) return
        // The timer stops before the act is queued, so the session it closes
        // is on the server by the time the done line is written from it.
        stopTimerIfOn(nodeClientId)
        val now = System.currentTimeMillis()
        dao.putRoadmapNode(
            node.copy(startedAt = node.startedAt ?: now, doneAt = now, doneOn = WorkRepository.todayLocalDate()),
        )
        queue(nodeClientId, "done", now)
    }

    suspend fun undo(nodeClientId: String) {
        val node = dao.roadmapNodeByClientId(nodeClientId) ?: return
        if (node.doneAt == null) return
        val now = System.currentTimeMillis()
        dao.putRoadmapNode(node.copy(doneAt = null, doneOn = null))
        queue(nodeClientId, "undo", now)
    }

    private suspend fun queue(nodeClientId: String, action: String, actedAt: Long) {
        dao.insertRoadmapNodeAction(
            RoadmapNodeAction(
                nodeClientId = nodeClientId,
                action = action,
                actedAt = actedAt,
                localDate = WorkRepository.todayLocalDate(),
            ),
        )
        SyncManager.get(context).syncNowAsync()
    }

    // ---- the timer -------------------------------------------------------

    /**
     * Starts timing a step. One timer runs at a time, so a running one is
     * stopped first, and a step that was not picked up yet is picked up.
     */
    suspend fun startTimer(nodeClientId: String) {
        val node = dao.roadmapNodeByClientId(nodeClientId) ?: return
        if (node.doneAt != null) return
        val running = dao.runningRoadmapTimer()
        if (running?.nodeClientId == nodeClientId) return
        if (running != null) stop(running, System.currentTimeMillis(), autoPaused = false)
        if (node.startedAt == null) start(nodeClientId)

        val now = System.currentTimeMillis()
        dao.putRoadmapTimerSession(
            RoadmapTimerSession(
                clientId = UUID.randomUUID().toString(),
                nodeClientId = nodeClientId,
                startedAt = now,
                endedAt = null,
                autoPaused = false,
                confirmedAt = null,
                promptedAt = null,
                deleted = false,
                dirty = true,
            ),
        )
        TimerCheck.schedule(context, now + TimerCheck.LIMIT_MS)
        SyncManager.get(context).syncNowAsync()
    }

    suspend fun stopTimer() {
        val running = dao.runningRoadmapTimer() ?: return
        stop(running, System.currentTimeMillis(), autoPaused = false)
        SyncManager.get(context).syncNowAsync()
    }

    private suspend fun stopTimerIfOn(nodeClientId: String) {
        val running = dao.runningRoadmapTimer() ?: return
        if (running.nodeClientId == nodeClientId) stop(running, System.currentTimeMillis(), autoPaused = false)
    }

    private suspend fun stop(session: RoadmapTimerSession, endedAt: Long, autoPaused: Boolean) {
        dao.putRoadmapTimerSession(session.copy(endedAt = endedAt, autoPaused = autoPaused, dirty = true))
        TimerCheck.cancel(context)
    }

    /** "Still working" from the three-hour prompt: the clock gets another three hours. */
    suspend fun confirmTimer() {
        val running = dao.runningRoadmapTimer() ?: return
        val now = System.currentTimeMillis()
        dao.putRoadmapTimerSession(running.copy(confirmedAt = now, promptedAt = null))
        TimerCheck.schedule(context, now + TimerCheck.LIMIT_MS)
    }

    /**
     * The three-hour check. A timer nobody has confirmed for three hours asks
     * once; if that goes unanswered for [TimerCheck.GRACE_MS] it stops itself
     * at the three-hour mark, so a timer left running overnight costs three
     * hours of measured time rather than ten, and says it was paused for you.
     */
    suspend fun checkTimer(now: Long = System.currentTimeMillis()) {
        val running = dao.runningRoadmapTimer() ?: return
        val base = running.confirmedAt ?: running.startedAt
        val limit = base + TimerCheck.LIMIT_MS
        if (now < limit) {
            TimerCheck.schedule(context, limit)
            return
        }
        val prompted = running.promptedAt
        if (prompted == null) {
            dao.putRoadmapTimerSession(running.copy(promptedAt = now))
            val title = dao.roadmapNodeByClientId(running.nodeClientId)?.title ?: "A step"
            TimerCheck.prompt(context, title)
            TimerCheck.schedule(context, now + TimerCheck.GRACE_MS)
        } else if (now >= prompted + TimerCheck.GRACE_MS) {
            stop(running, limit, autoPaused = true)
            TimerCheck.dismissPrompt(context)
            SyncManager.get(context).syncNowAsync()
        } else {
            TimerCheck.schedule(context, prompted + TimerCheck.GRACE_MS)
        }
    }

    // ---- the view --------------------------------------------------------

    private fun build(
        roadmap: Roadmap,
        allCategories: List<RoadmapCategory>,
        allNodes: List<RoadmapNode>,
        allSessions: List<RoadmapTimerSession>,
        today: String,
        now: Long,
    ): RoadmapView {
        val speed = roadmap.speedFactor.takeIf { it > 0 } ?: 1.0
        val nodes = allNodes.filter { it.roadmapClientId == roadmap.clientId }
        val byId = nodes.associateBy { it.clientId }
        val done = nodes.filter { it.doneAt != null }.map { it.clientId }.toSet()
        val running = allSessions.firstOrNull { it.endedAt == null && byId.containsKey(it.nodeClientId) }
        val sessionsByNode = allSessions.groupBy { it.nodeClientId }

        val steps = nodes.map { node ->
            val waitingOn = node.prereqs.filter { byId.containsKey(it) && it !in done }.map { byId.getValue(it).title }
            val normal = node.baseHours * (node.hardship.takeIf { it > 0 } ?: 1.0)
            val realMs = (sessionsByNode[node.clientId] ?: emptyList()).sumOf { s ->
                ((s.endedAt ?: now) - s.startedAt).coerceAtLeast(0)
            }
            StepView(
                node = node,
                state = when {
                    node.clientId in done -> StepState.DONE
                    waitingOn.isNotEmpty() -> StepState.LOCKED
                    node.startedAt != null -> StepState.ACTIVE
                    else -> StepState.AVAILABLE
                },
                waitingOn = waitingOn,
                normalHours = normal,
                youHours = normal / speed,
                realHours = realMs / 3_600_000.0,
                running = running?.nodeClientId == node.clientId,
            )
        }.sortedBy { it.node.position }

        val start = runCatching { LocalDate.parse(roadmap.startDate) }.getOrElse { LocalDate.parse(today) }
        val todayDate = LocalDate.parse(today)
        val categories = allCategories
            .filter { it.roadmapClientId == roadmap.clientId }
            .map { category ->
                val members = steps.filter {
                    it.node.categoryClientId == category.clientId || category.clientId in it.node.alsoCategories
                }
                val deadline = runCatching { LocalDate.parse(category.deadline) }.getOrElse { todayDate }
                val span = ChronoUnit.DAYS.between(start, deadline).coerceAtLeast(1)
                val elapsed = ChronoUnit.DAYS.between(start, todayDate).coerceIn(0, span)
                val you = members.sumOf { it.youHours }
                CategoryView(
                    category = category,
                    steps = members,
                    youHours = you,
                    doneYouHours = members.filter { it.state == StepState.DONE }.sumOf { it.youHours },
                    expectedYouHours = you * elapsed / span,
                    daysLeft = ChronoUnit.DAYS.between(todayDate, deadline),
                )
            }
            .sortedBy { it.category.position }

        val timedDone = steps.filter { it.state == StepState.DONE && it.realHours > 0 }
        val real = timedDone.sumOf { it.realHours }
        return RoadmapView(
            roadmap = roadmap,
            categories = categories,
            steps = steps,
            running = running,
            measuredSpeed = if (real > 0) timedDone.sumOf { it.normalHours } / real else null,
        )
    }

    companion object {
        const val ACTIVE_LIMIT = 5

        /** "2h10". */
        fun formatHours(hours: Double): String {
            val minutes = Math.round(hours * 60).coerceAtLeast(0)
            return "${minutes / 60}h${(minutes % 60).toString().padStart(2, '0')}"
        }

        @Volatile
        private var instance: RoadmapRepository? = null

        fun get(context: Context): RoadmapRepository =
            instance ?: synchronized(this) {
                instance ?: RoadmapRepository(context.applicationContext).also { instance = it }
            }
    }
}

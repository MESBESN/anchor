package com.mesbesn.anchor.notify

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.ideas.IdeaRepository
import com.mesbesn.anchor.review.ReviewEngine
import com.mesbesn.anchor.sync.SyncManager
import java.util.concurrent.TimeUnit

/**
 * A safety net under the alarm, not a replacement for it.
 *
 * The queue advances on an exact alarm, which is the right tool: it fires at
 * the minute the hour is up. But it is a single scheduled event, and a single
 * event is fragile in exactly the ways this phone is fragile — a force-stop
 * drops it, a reboot drops it unless the boot receiver is allowed to run, and
 * on this manufacturer's build neither is unusual. When it goes, nothing
 * notices: the queue simply stops advancing and no reminder ever arrives
 * again, which is precisely the failure this app just spent a morning
 * recovering from for a different reason.
 *
 * WorkManager keeps its own schedule in its own database and re-establishes it
 * after a reboot or a kill, so this asks the same question the alarm asks —
 * is anything due? — on a slow loop underneath. Promotion is idempotent and
 * the one-per-hour gate still applies, so an extra check costs nothing: if
 * the alarm already did the work, this finds a pending entry and returns.
 */
class ReviewWorker(context: Context, params: WorkerParameters) :
    CoroutineWorker(context, params) {

    override suspend fun doWork(): Result {
        NotificationStatus.note(applicationContext, "lastHeartbeatAt", System.currentTimeMillis())
        val engine = ReviewEngine.get(applicationContext)
        engine.advance()
        // If a lesson is still waiting but its reminder has gone from the
        // shade, put it back — otherwise it waits unseen indefinitely.
        engine.repostPendingIfMissing()
        engine.announcePending()
        SyncManager.get(applicationContext).syncNowAsync()
        announceReadyIdeas()
        announceReadyExams()
        // Roadmap deadlines and the Sunday pace summary ride the same hourly
        // loop; the timer's own three-hour check is scheduled separately.
        runCatching { com.mesbesn.anchor.roadmap.RoadmapNotifications.check(applicationContext) }
        runCatching { com.mesbesn.anchor.roadmap.RoadmapRepository.get(applicationContext).checkTimer() }
        return Result.success()
    }

    /**
     * Takes the server's view of the ideas, then announces any that have
     * opened since the last look.
     *
     * The heartbeat is the right place for this and the alarm is not. An
     * idea's opening is not an event this device schedules — it is a timestamp
     * the server worked out, which can also move because a test was taken on
     * the website. Asking hourly is how the phone finds out at all.
     *
     * Which ones have been announced is remembered per idea and keyed to the
     * time it opened, so the same idea is named once rather than every hour
     * until the test is sat, and an idea that opens again later still gets its
     * own notification.
     */
    private suspend fun announceReadyIdeas() {
        val app = applicationContext
        IdeaRepository.get(app).refresh()

        val dao = AnchorDatabase.get(app).dao()
        val now = System.currentTimeMillis()
        val ready = dao.ideasReadyUnannounced(now)
        if (ready.isEmpty()) return

        Notifier.ideasReady(app, ready.map { it.title })
        ready.forEach { idea ->
            idea.nextAvailableAt?.let { dao.markIdeaNotified(idea.clientId, it) }
        }
    }

    /** The same for book exams: the server knows when each reopens, so ask it hourly. */
    private suspend fun announceReadyExams() {
        val books = com.mesbesn.anchor.books.BookRepository.get(applicationContext)
        if (!books.refresh()) return
        Notifier.examsReady(applicationContext, books.takeUnannouncedExams().map { it.title })
    }

    companion object {
        private const val NAME = "anchor-review-heartbeat"

        /**
         * An hour is the finest period WorkManager accepts, and it matches the
         * queue's own spacing. KEEP rather than REPLACE so reopening the app
         * does not restart the interval each time.
         */
        fun schedule(context: Context) {
            val request = PeriodicWorkRequestBuilder<ReviewWorker>(1, TimeUnit.HOURS)
                .setConstraints(Constraints.Builder().build())
                .build()
            WorkManager.getInstance(context)
                .enqueueUniquePeriodicWork(NAME, ExistingPeriodicWorkPolicy.KEEP, request)
        }
    }
}

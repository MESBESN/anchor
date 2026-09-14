package com.mesbesn.anchor.roadmap

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.mesbesn.anchor.notify.Notifier
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * Keeps a forgotten timer from inventing hours.
 *
 * Measured time is what the speed factor is worked out from, so one timer left
 * running overnight would make every estimate after it wrong. After three
 * hours without a word the timer asks once; unanswered, it stops itself at the
 * three-hour mark. The decision is in [RoadmapRepository.checkTimer] -- this is
 * only the wake-up and the notification.
 */
object TimerCheck {

    const val LIMIT_MS = 3 * 60 * 60 * 1000L
    const val GRACE_MS = 15 * 60 * 1000L

    private const val WORK_NAME = "anchor-roadmap-timer-check"
    const val ACTION_CONFIRM = "com.mesbesn.anchor.roadmap.CONFIRM_TIMER"

    fun schedule(context: Context, atMillis: Long) {
        val delay = (atMillis - System.currentTimeMillis()).coerceAtLeast(0)
        val request = OneTimeWorkRequestBuilder<TimerCheckWorker>()
            .setInitialDelay(delay, TimeUnit.MILLISECONDS)
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(WORK_NAME, ExistingWorkPolicy.REPLACE, request)
    }

    fun cancel(context: Context) {
        WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME)
        dismissPrompt(context)
    }

    fun prompt(context: Context, stepTitle: String) = Notifier.timerStillRunning(context, stepTitle)

    fun dismissPrompt(context: Context) = Notifier.cancelTimerPrompt(context)
}

class TimerCheckWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        RoadmapRepository.get(applicationContext).checkTimer()
        return Result.success()
    }
}

/** The "Still working" button on the three-hour prompt. */
class TimerConfirmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != TimerCheck.ACTION_CONFIRM) return
        val pending = goAsync()
        val app = context.applicationContext
        CoroutineScope(Dispatchers.IO).launch {
            try {
                RoadmapRepository.get(app).confirmTimer()
                TimerCheck.dismissPrompt(app)
            } finally {
                pending.finish()
            }
        }
    }
}

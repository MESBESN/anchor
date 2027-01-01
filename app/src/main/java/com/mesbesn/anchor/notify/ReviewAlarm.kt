package com.mesbesn.anchor.notify

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import com.mesbesn.anchor.people.PersonReminderAlarm
import com.mesbesn.anchor.review.ReviewEngine
import com.mesbesn.anchor.sync.SyncManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/** Wakes the app when the next review is allowed to appear. */
object ReviewAlarm {

    private const val REQUEST = 100

    fun scheduleAt(context: Context, triggerAtMillis: Long) {
        NotificationStatus.note(context, "nextReviewAt", triggerAtMillis)
        val manager = context.getSystemService(AlarmManager::class.java) ?: return
        val pending = pendingIntent(context)
        val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()
        if (exact) {
            manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pending)
        } else {
            // Without the exact-alarm permission the review may arrive late,
            // but it will still arrive.
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pending)
        }
    }

    private fun pendingIntent(context: Context): PendingIntent = PendingIntent.getBroadcast(
        context,
        REQUEST,
        Intent(context, ReviewAlarmReceiver::class.java),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
}

class ReviewAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val pending = goAsync()
        val app = context.applicationContext
        CoroutineScope(Dispatchers.IO).launch {
            try {
                ReviewEngine.get(app).advance()
                // The alarm firing means "check the queue", which is exactly
                // when a reminder that has gone missing from the shade should
                // be put back — a lesson still waiting should not wait unseen.
                runCatching { ReviewEngine.get(app).repostPendingIfMissing() }
                SyncManager.get(app).syncNowAsync()
            } finally {
                pending.finish()
            }
        }
    }
}

/** Re-arms the queue after a reboot, since alarms do not survive one. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
        val pending = goAsync()
        val app = context.applicationContext
        CoroutineScope(Dispatchers.IO).launch {
            try {
                ReviewEngine.get(app).advance()
                // A reboot clears the shade; a lesson still waiting goes back up.
                runCatching { ReviewEngine.get(app).repostPendingIfMissing() }
                // Alarms do not survive a reboot, and a daily one that is
                // never re-armed is a feature that quietly stops.
                runCatching { PersonReminderAlarm.scheduleNext(app) }
                runCatching { com.mesbesn.anchor.habits.HabitAlarm.scheduleNext(app) }
                runCatching { com.mesbesn.anchor.roadmap.MottoAlarm.scheduleNext(app) }
                runCatching { com.mesbesn.anchor.calendar.MorningSummaryAlarm.scheduleNext(app) }
            } finally {
                pending.finish()
            }
        }
    }
}

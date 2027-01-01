package com.mesbesn.anchor.calendar

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.notify.NotificationStatus
import com.mesbesn.anchor.notify.Notifier
import com.mesbesn.anchor.settings.AppSettings
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/**
 * The calendar's morning summary: one notification a morning with today's
 * planned hours, at the time set in Settings (07:30 unless changed), or none
 * when it is off. A day with nothing planned shows nothing. No hourly
 * reminders. Armed the same way as [com.mesbesn.anchor.people.PersonReminderAlarm]:
 * one alarm, re-armed from scratch after it fires, on launch and after a
 * reboot, so a clock change is picked up the next morning.
 */
object MorningSummaryAlarm {

    private const val REQUEST = 104

    suspend fun scheduleNext(context: Context) {
        val settings = AppSettings(context)
        val manager = context.getSystemService(AlarmManager::class.java) ?: return
        val pending = pendingIntent(context)
        if (!settings.morningSummaryNow()) {
            manager.cancel(pending)
            NotificationStatus.note(context, "nextMorningSummaryAt", null)
            return
        }
        val minute = settings.morningMinuteNow()
        val now = ZonedDateTime.now(ZoneId.systemDefault())
        var next = now.with(LocalTime.of(minute / 60, minute % 60)).withSecond(0).withNano(0)
        if (!next.isAfter(now)) next = next.plusDays(1)
        val millis = next.toInstant().toEpochMilli()
        NotificationStatus.note(context, "nextMorningSummaryAt", millis)
        val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()
        if (exact) {
            manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, millis, pending)
        } else {
            // Late rather than never: a summary of the day is still useful a few minutes on.
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, millis, pending)
        }
    }

    private fun pendingIntent(context: Context): PendingIntent = PendingIntent.getBroadcast(
        context,
        REQUEST,
        Intent(context, MorningSummaryReceiver::class.java),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    /** Today's plan, once a day. A second wake-up on the same day shows nothing. */
    suspend fun fire(context: Context) {
        val settings = AppSettings(context)
        if (!settings.morningSummaryNow()) return
        val today = LocalDate.now(ZoneId.systemDefault()).toString()
        if (settings.morningSentOnNow() == today) return
        val slots = AnchorDatabase.get(context).dao().calendarSlotsBetween(today, today).first()
        val summary = morningSummary(slots) ?: return
        settings.setMorningSentOn(today)
        Notifier.calendarMorning(context, summary.title, summary.body)
    }
}

class MorningSummaryReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val pending = goAsync()
        val app = context.applicationContext
        CoroutineScope(Dispatchers.IO).launch {
            try {
                runCatching { MorningSummaryAlarm.fire(app) }
                MorningSummaryAlarm.scheduleNext(app)
            } finally {
                pending.finish()
            }
        }
    }
}

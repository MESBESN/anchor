package com.mesbesn.anchor.habits

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import com.mesbesn.anchor.notify.Notifier
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/**
 * A habit's time of day, fired by this phone.
 *
 * One alarm at a time: the earliest time still ahead among active habits.
 * It carries that "HH:MM", so a late (inexact) alarm still knows which habits
 * it was for. Re-armed from scratch after firing and whenever habits change,
 * the same way [com.mesbesn.anchor.people.PersonReminderAlarm] is.
 */
object HabitAlarm {

    private const val REQUEST = 102
    private const val EXTRA_TIME = "at_time"

    suspend fun scheduleNext(context: Context) {
        // Routines ride along, so every caller that re-arms habits re-arms them.
        runCatching { RoutineAlarm.scheduleNext(context) }
        val times = HabitRepository.get(context).habits().first()
            .filter { !it.archived }
            .mapNotNull { it.atTime?.takeIf(::isValidTime) }
            .distinct()
        val manager = context.getSystemService(AlarmManager::class.java) ?: return
        if (times.isEmpty()) {
            manager.cancel(pendingIntent(context, null))
            com.mesbesn.anchor.notify.NotificationStatus.note(context, "nextHabitAt", null)
            return
        }
        val now = ZonedDateTime.now(ZoneId.systemDefault())
        val (time, at) = times
            .map { t ->
                var next = now.with(LocalTime.parse(t)).withSecond(0).withNano(0)
                if (!next.isAfter(now)) next = next.plusDays(1)
                t to next
            }
            .minBy { it.second }
        val pending = pendingIntent(context, time)
        val millis = at.toInstant().toEpochMilli()
        com.mesbesn.anchor.notify.NotificationStatus.note(context, "nextHabitAt", millis)
        val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()
        if (exact) {
            manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, millis, pending)
        } else {
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, millis, pending)
        }
    }

    /**
     * Every active habit not done today whose time is between [time] and now.
     * A range, not an exact match, so a late alarm still covers habits it slept past.
     */
    suspend fun fire(context: Context, time: String) {
        val now = LocalTime.now().toString().take(5)
        fun due(at: String) = if (time <= now) at in time..now else at >= time || at <= now
        HabitRepository.get(context).habits().first()
            .filter { !it.archived && !it.doneToday && it.atTime?.let(::due) == true }
            // A goal already at its finish line has nothing left to ask for.
            .filter { it.goal?.doneOn == null && it.goalStatus?.reached != true }
            .forEach { habit ->
                // A goal says what today asks for and where you stand.
                val text = habit.goal?.let { GoalMath.reminder(it, habit.goalStatus!!) } ?: habit.note
                Notifier.habit(context, habit.syncId, habit.title, text)
            }
    }

    private fun pendingIntent(context: Context, time: String?): PendingIntent = PendingIntent.getBroadcast(
        context,
        REQUEST,
        Intent(context, HabitAlarmReceiver::class.java).putExtra(EXTRA_TIME, time),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    /** Fire-and-forget re-arm for callers that are not already in a coroutine. */
    fun rescheduleAsync(context: Context) {
        val app = context.applicationContext
        CoroutineScope(Dispatchers.IO).launch { runCatching { scheduleNext(app) } }
    }

    internal fun timeFrom(intent: Intent): String? = intent.getStringExtra(EXTRA_TIME)
}

class HabitAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val pending = goAsync()
        val app = context.applicationContext
        val time = HabitAlarm.timeFrom(intent)
        CoroutineScope(Dispatchers.IO).launch {
            try {
                if (time != null) HabitAlarm.fire(app, time)
                HabitAlarm.scheduleNext(app)
            } finally {
                pending.finish()
            }
        }
    }
}

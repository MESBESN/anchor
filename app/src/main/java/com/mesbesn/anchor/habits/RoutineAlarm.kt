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
import kotlinx.coroutines.launch

/**
 * A routine's one reminder, at its time, saying what is left. Skipped when
 * the routine is already done. Built like [HabitAlarm]: one alarm for the
 * earliest time ahead, carrying that "HH:MM" so a late alarm still knows
 * which routines it was for, re-armed after firing and whenever anything
 * changes (HabitAlarm.scheduleNext arms this too, so every place that re-arms
 * habits re-arms routines).
 */
object RoutineAlarm {

    private const val REQUEST = 125
    private const val EXTRA_TIME = "at_time"

    suspend fun scheduleNext(context: Context) {
        val times = RoutineRepository.get(context).routinesNow()
            .filter { !it.archived && it.total > 0 }
            .mapNotNull { it.remindAt?.takeIf(::isValidTime) }
            .distinct()
        val manager = context.getSystemService(AlarmManager::class.java) ?: return
        if (times.isEmpty()) {
            manager.cancel(pendingIntent(context, null))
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
        val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()
        if (exact) {
            manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, millis, pending)
        } else {
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, millis, pending)
        }
    }

    /** Every routine not done today whose time is between [time] and now. */
    suspend fun fire(context: Context, time: String) {
        val now = LocalTime.now().toString().take(5)
        fun due(at: String) = if (time <= now) at in time..now else at >= time || at <= now
        RoutineRepository.get(context).routinesNow()
            .filter { !it.archived && it.total > 0 && !it.doneToday && it.remindAt?.let(::due) == true }
            .forEach { routine ->
                Notifier.habit(context, routine.syncId, routine.name, RoutineMath.reminderText(routine.leftTitles))
            }
    }

    private fun pendingIntent(context: Context, time: String?): PendingIntent = PendingIntent.getBroadcast(
        context,
        REQUEST,
        Intent(context, RoutineAlarmReceiver::class.java).putExtra(EXTRA_TIME, time),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    fun rescheduleAsync(context: Context) {
        val app = context.applicationContext
        CoroutineScope(Dispatchers.IO).launch { runCatching { scheduleNext(app) } }
    }

    internal fun timeFrom(intent: Intent): String? = intent.getStringExtra(EXTRA_TIME)
}

class RoutineAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val pending = goAsync()
        val app = context.applicationContext
        val time = RoutineAlarm.timeFrom(intent)
        CoroutineScope(Dispatchers.IO).launch {
            try {
                if (time != null) RoutineAlarm.fire(app, time)
                RoutineAlarm.scheduleNext(app)
            } finally {
                pending.finish()
            }
        }
    }
}

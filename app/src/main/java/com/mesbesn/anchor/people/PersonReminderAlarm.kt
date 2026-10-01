package com.mesbesn.anchor.people

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.data.PersonReminder
import com.mesbesn.anchor.goals.StarredReminder
import com.mesbesn.anchor.notify.Notifier
import com.mesbesn.anchor.settings.AppSettings
import com.mesbesn.anchor.sync.SyncManager
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * One reminder a day, about one person, fired by this phone.
 *
 * The website could not do this. A daily reminder wants a local hour, and the
 * server does not know what hour it is where you are standing — the only cron
 * it has runs once a day at a time that has nothing to do with your evening.
 * So the device that knows the hour is the device that fires, and it records
 * having fired so both sides can replay the same rotation.
 *
 * This is a second reminder stream beside the review queue, and deliberately
 * not part of it. The queue's rule is that nothing new arrives until the one
 * waiting has been rated, which is what stops a week away turning into a wall
 * of notifications. That rule is about a queue that can back up. This cannot:
 * it is one a day whether or not you read yesterday's, and it never waits for
 * anything. Two a day is the ceiling, and neither can stack.
 */
object PersonReminderAlarm {

    private const val REQUEST = 101

    /**
     * The next reminder hour that has not already passed.
     *
     * The hour is yours, from Settings, and defaults to the evening: a
     * sentence about someone is worth more before you might see them than
     * after. Re-armed from scratch each time rather than repeating, so moving
     * the hour, changing timezone, or a daylight-saving shift is picked up on
     * the next round instead of drifting an hour a season.
     */
    suspend fun scheduleNext(context: Context) {
        val hour = AppSettings(context).reminderHourNow()
        val zone = ZoneId.systemDefault()
        val now = java.time.ZonedDateTime.now(zone)
        var next = now.with(LocalTime.of(hour, 0))
        if (!next.isAfter(now)) next = next.plusDays(1)
        scheduleAt(context, next.toInstant().toEpochMilli())
    }

    fun scheduleAt(context: Context, triggerAtMillis: Long) {
        com.mesbesn.anchor.notify.NotificationStatus.note(context, "nextPersonReminderAt", triggerAtMillis)
        val manager = context.getSystemService(AlarmManager::class.java) ?: return
        val pending = pendingIntent(context)
        val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()
        if (exact) {
            manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pending)
        } else {
            // Without the exact-alarm permission it arrives late rather than
            // not at all, which for this reminder is a small loss: the day is
            // what matters, not the minute.
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pending)
        }
    }

    private fun pendingIntent(context: Context): PendingIntent = PendingIntent.getBroadcast(
        context,
        REQUEST,
        Intent(context, PersonReminderReceiver::class.java),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    /**
     * Work out who is due, show it, and write down that it was shown.
     *
     * The row is inserted before the notification goes out. If the insert is
     * refused — the unique index on the day — then today has already had its
     * reminder and this is a second wake-up, so nothing is shown. Doing it in
     * this order is what makes a duplicate impossible rather than unlikely.
     */
    suspend fun fire(context: Context) {
        val dao = AnchorDatabase.get(context).dao()
        val today = LocalDate.now(ZoneId.systemDefault()).toString()
        if (dao.personReminderOn(today) != null) return

        val due = nextReminder(
            people = dao.peopleForRotation(),
            notes = dao.remindableNotes(),
            delivered = dao.personReminders(),
        ) ?: return

        val inserted = dao.insert(
            PersonReminder(
                clientId = UUID.randomUUID().toString(),
                personClientId = due.personClientId,
                noteClientId = due.noteClientId,
                sentOn = today,
                createdAt = System.currentTimeMillis(),
            ),
        )
        if (inserted == -1L) return

        Notifier.person(context, due.personName, due.sentence)
    }
}

class PersonReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val pending = goAsync()
        val app = context.applicationContext
        CoroutineScope(Dispatchers.IO).launch {
            try {
                PersonReminderAlarm.fire(app)
                // Goals' weekly reminder rides this alarm rather than owning
                // one. A second alarm for something that fires fifty-two times
                // a year is a second thing to lose after a reboot, and the
                // check is one date comparison.
                StarredReminder.fireIfDue(app)
                // The money nudge rides it too, for the same reason.
                runCatching { com.mesbesn.anchor.money.MoneyReminder.fireIfDue(app) }
                // Tomorrow's alarm is armed here rather than by a repeating
                // alarm, so a clock change or a timezone move is picked up on
                // the next round instead of drifting an hour a season.
                PersonReminderAlarm.scheduleNext(app)
                SyncManager.get(app).syncNowAsync()
            } finally {
                pending.finish()
            }
        }
    }
}

package com.mesbesn.anchor.roadmap

import android.app.AlarmManager
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.os.Build
import android.provider.Settings
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.notify.Notifier
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.json.JSONArray

/** A level's sentence, the paragraph behind it, and the days it is carried through. */
data class Motto(val sentence: String, val text: String?, val from: LocalDate, val to: LocalDate)

/** Never before nine, never after ten at night: a lit screen should not wake anyone. */
private val AWAKE = 9..21

/** Every two hours in the first week, three in the second, four from then on. */
internal fun mottoGapHours(from: LocalDate, day: LocalDate): Int =
    when (ChronoUnit.DAYS.between(from, day)) {
        in 0..6 -> 2
        in 7..13 -> 3
        else -> 4
    }

/**
 * The next showing after [now], or null once the level's days are over. Counted
 * from nine each morning and from nothing stored, so a reboot or a late alarm
 * cannot make it drift.
 */
internal fun nextMottoAt(now: LocalDateTime, from: LocalDate, to: LocalDate): LocalDateTime? {
    var day = maxOf(now.toLocalDate(), from)
    while (day <= to) {
        (AWAKE step mottoGapHours(from, day))
            .map { day.atTime(it, 0) }
            .firstOrNull { it > now }
            ?.let { return it }
        day = day.plusDays(1)
    }
    return null
}

/** Whether a showing that fires at [now] is still wanted. A batched alarm can arrive hours late. */
internal fun mottoWanted(now: LocalDateTime, from: LocalDate, to: LocalDate): Boolean =
    now.hour in AWAKE && now.toLocalDate() in from..to

/**
 * The motto of a roadmap's first level, over the whole screen, while that level
 * lasts. The words are only ever the plan's own, from sync: this repository is
 * public and they are not.
 */
object MottoAlarm {

    private const val REQUEST = 103

    /** The first level's motto on any roadmap here, or null when none has one. */
    suspend fun current(context: Context): Motto? =
        AnchorDatabase.get(context).dao().roadmapsNow().filter { !it.retired }.firstNotNullOfOrNull { roadmap ->
            runCatching {
                val first = JSONArray(roadmap.levels ?: "[]").optJSONObject(0) ?: return@runCatching null
                fun text(key: String) = if (first.isNull(key)) null else first.optString(key).ifBlank { null }
                Motto(
                    sentence = text("motto") ?: return@runCatching null,
                    text = text("mottoText"),
                    from = LocalDate.parse(text("startDate")?.take(10) ?: return@runCatching null),
                    to = LocalDate.parse(text("endDate")?.take(10) ?: return@runCatching null),
                )
            }.getOrNull()
        }

    suspend fun scheduleNext(context: Context) {
        val manager = context.getSystemService(AlarmManager::class.java) ?: return
        val pending = PendingIntent.getBroadcast(
            context,
            REQUEST,
            Intent(context, MottoAlarmReceiver::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val at = current(context)?.let { nextMottoAt(LocalDateTime.now(), it.from, it.to) }
        if (at == null) {
            manager.cancel(pending)
            return
        }
        val millis = at.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()
        if (exact) {
            manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, millis, pending)
        } else {
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, millis, pending)
        }
    }

    /**
     * Over the whole screen, locked or not, which Android allows from the
     * background only to an app that may display over others. Without that, and
     * during a call or Do Not Disturb, it is an ordinary notification instead.
     */
    suspend fun fire(context: Context) {
        val motto = current(context) ?: return
        if (!mottoWanted(LocalDateTime.now(), motto.from, motto.to)) return
        val quiet = context.getSystemService(NotificationManager::class.java)
            .currentInterruptionFilter != NotificationManager.INTERRUPTION_FILTER_ALL
        val inCall = context.getSystemService(AudioManager::class.java).mode != AudioManager.MODE_NORMAL
        if (Settings.canDrawOverlays(context) && !quiet && !inCall) {
            context.startActivity(
                Intent(context, MottoActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            )
        } else {
            Notifier.motto(context, motto.sentence, motto.text)
        }
    }
}

class MottoAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val pending = goAsync()
        val app = context.applicationContext
        CoroutineScope(Dispatchers.IO).launch {
            try {
                runCatching { MottoAlarm.fire(app) }
                MottoAlarm.scheduleNext(app)
            } finally {
                pending.finish()
            }
        }
    }
}

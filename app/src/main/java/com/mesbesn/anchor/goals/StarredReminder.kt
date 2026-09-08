package com.mesbesn.anchor.goals

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.notify.Notifier
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import kotlinx.coroutines.flow.first

private val Context.goalsDataStore by preferencesDataStore("anchor_goals")

/**
 * The starred problems, once a week.
 *
 * This is the only thing in Goals that comes back to you unasked, and it is
 * deliberately the least helpful notification in the app: it tells you how
 * many problems beat you and nothing else. Listing one would turn it into a
 * flashcard, and the whole point is that you sit down with the list and try to
 * produce the proofs cold rather than recognising a sentence on a lock screen.
 *
 * Seven days rather than a fixed weekday. A weekday drifts into meaning
 * "Sunday is admin day" and then into being dismissed with the rest of Sunday;
 * seven days from the last one keeps the spacing a property of the reminder.
 *
 * It rides the daily person alarm rather than owning one. A second alarm for
 * something that fires fifty-two times a year is a second thing to lose after
 * a reboot, and the check is one comparison.
 */
object StarredReminder {

    private val LAST_SENT = stringPreferencesKey("starred_last_sent_on")
    private const val EVERY_DAYS = 7L

    suspend fun fireIfDue(context: Context) {
        val today = LocalDate.now(ZoneId.systemDefault())
        val prefs = context.goalsDataStore.data.first()
        val last = prefs[LAST_SENT]?.let { runCatching { LocalDate.parse(it) }.getOrNull() }

        // A fresh install has never sent one. Waiting a week before the first
        // is right: the list is empty until you have starred something, and a
        // reminder about nothing teaches the wrong thing about this reminder.
        if (last == null) {
            record(context, today)
            return
        }
        if (ChronoUnit.DAYS.between(last, today) < EVERY_DAYS) return

        val count = AnchorDatabase.get(context).dao().goalStarCount()
        record(context, today)
        if (count == 0) return

        Notifier.starred(context, count)
    }

    private suspend fun record(context: Context, day: LocalDate) {
        context.goalsDataStore.edit { it[LAST_SENT] = day.toString() }
    }
}

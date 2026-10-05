package com.mesbesn.anchor.settings

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map

private val Context.appDataStore by preferencesDataStore("anchor_app")

/** System follows the device. Light and dark are your saying so. */
enum class ThemeChoice { SYSTEM, LIGHT, DARK }

/**
 * The settings the phone has, which until now was none.
 *
 * Two things live here and they arrived for the same reason: something was
 * decided for you and hard-coded. The daily person reminder fired at seven in
 * the evening because a constant said so, and the app was dark whatever your
 * device thought, because the palette had one ramp.
 *
 * The website has offered System / Light / Dark since it grew a settings page.
 * The phone staying dark-only was a real decision -- it is mostly read at the
 * edges of the day -- but it was decided once, for everybody, and "mostly" is
 * not "always". Dark remains the default; it is now a default rather than a
 * fact.
 */
class AppSettings(private val context: Context) {

    private object Keys {
        val THEME = stringPreferencesKey("theme_choice")
        val REMINDER_HOUR = intPreferencesKey("person_reminder_hour")
        val MONEY_REMINDER = booleanPreferencesKey("money_reminder")
        val WEEKLY_BUDGET = longPreferencesKey("money_weekly_budget")
    }

    /** Off until asked for: a nudge you never chose is what this app avoids. Fires at [reminderHour]. */
    val moneyReminder: Flow<Boolean> = context.appDataStore.data.map { it[Keys.MONEY_REMINDER] ?: false }

    suspend fun moneyReminderNow(): Boolean = moneyReminder.first()

    /** What a week may cost, in minor units. */
    val weeklyBudget: Flow<Long> = context.appDataStore.data.map { it[Keys.WEEKLY_BUDGET] ?: com.mesbesn.anchor.money.DEFAULT_WEEKLY_BUDGET }

    suspend fun weeklyBudgetNow(): Long = weeklyBudget.first()

    suspend fun setWeeklyBudget(minor: Long) {
        context.appDataStore.edit { it[Keys.WEEKLY_BUDGET] = minor }
    }

    suspend fun setMoneyReminder(on: Boolean) {
        context.appDataStore.edit { it[Keys.MONEY_REMINDER] = on }
    }

    /** Evening rather than morning: a sentence about someone is worth more
     *  before you might see them than after. */
    val theme: Flow<ThemeChoice> = context.appDataStore.data.map { prefs ->
        when (prefs[Keys.THEME]) {
            "light" -> ThemeChoice.LIGHT
            "system" -> ThemeChoice.SYSTEM
            else -> ThemeChoice.DARK
        }
    }

    val reminderHour: Flow<Int> = context.appDataStore.data.map { prefs ->
        (prefs[Keys.REMINDER_HOUR] ?: DEFAULT_REMINDER_HOUR).coerceIn(0, 23)
    }

    suspend fun reminderHourNow(): Int =
        (context.appDataStore.data.first()[Keys.REMINDER_HOUR] ?: DEFAULT_REMINDER_HOUR)
            .coerceIn(0, 23)

    suspend fun setTheme(choice: ThemeChoice) {
        context.appDataStore.edit {
            it[Keys.THEME] = when (choice) {
                ThemeChoice.LIGHT -> "light"
                ThemeChoice.SYSTEM -> "system"
                ThemeChoice.DARK -> "dark"
            }
        }
    }

    suspend fun setReminderHour(hour: Int) {
        context.appDataStore.edit { it[Keys.REMINDER_HOUR] = hour.coerceIn(0, 23) }
    }

    companion object {
        const val DEFAULT_REMINDER_HOUR = 19
    }
}

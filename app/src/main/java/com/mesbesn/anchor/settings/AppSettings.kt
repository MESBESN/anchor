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
        val MONTHLY_BUDGET = longPreferencesKey("money_monthly_budget")
        val WEEKLY_BUDGET_AT = longPreferencesKey("money_weekly_budget_at")
        val WEEKLY_BUDGET_DIRTY = booleanPreferencesKey("money_weekly_budget_dirty")
        val JAR_START = stringPreferencesKey("jar_start")
        val MORNING_SUMMARY = booleanPreferencesKey("calendar_morning_summary")
        val MORNING_MINUTE = intPreferencesKey("calendar_morning_minute")
        val MORNING_SENT_ON = stringPreferencesKey("calendar_morning_sent_on")
    }

    /** The calendar's morning summary: on unless turned off, at [morningMinute] (07:30 unless changed). */
    val morningSummary: Flow<Boolean> = context.appDataStore.data.map { it[Keys.MORNING_SUMMARY] ?: true }

    suspend fun morningSummaryNow(): Boolean = morningSummary.first()

    suspend fun setMorningSummary(on: Boolean) {
        context.appDataStore.edit { it[Keys.MORNING_SUMMARY] = on }
    }

    /** Minutes after midnight. */
    val morningMinute: Flow<Int> = context.appDataStore.data.map {
        (it[Keys.MORNING_MINUTE] ?: com.mesbesn.anchor.calendar.DEFAULT_MORNING_MINUTE).coerceIn(0, 24 * 60 - 1)
    }

    suspend fun morningMinuteNow(): Int = morningMinute.first()

    suspend fun setMorningMinute(minute: Int) {
        context.appDataStore.edit { it[Keys.MORNING_MINUTE] = minute.coerceIn(0, 24 * 60 - 1) }
    }

    /** The day (yyyy-mm-dd) the summary last went out, so a second wake-up stays quiet. */
    suspend fun morningSentOnNow(): String? = context.appDataStore.data.first()[Keys.MORNING_SENT_ON]

    suspend fun setMorningSentOn(day: String) {
        context.appDataStore.edit { it[Keys.MORNING_SENT_ON] = day }
    }

    /**
     * The day the Jar began (yyyy-mm-dd), or null before the first goal. It
     * counts from the week holding that day, so starting mid-week still banks
     * what is left of this one.
     */
    val jarStart: Flow<String?> = context.appDataStore.data.map { it[Keys.JAR_START] }

    /** For a deleted account: the Jar starts again with the next first goal. */
    suspend fun clearJarStart() {
        context.appDataStore.edit { it.remove(Keys.JAR_START) }
    }

    /** The website's start day, when it is earlier than this phone's (or this phone has none). */
    suspend fun applyRemoteJarStart(day: String) {
        context.appDataStore.edit { val mine = it[Keys.JAR_START]; if (mine == null || day < mine) it[Keys.JAR_START] = day }
    }

    /** Sets the start once; later calls keep the first. */
    suspend fun startJarIfNeeded(today: String) {
        context.appDataStore.edit { if (it[Keys.JAR_START] == null) it[Keys.JAR_START] = today }
    }

    /** Off until asked for: a nudge you never chose is what this app avoids. Fires at [reminderHour]. */
    val moneyReminder: Flow<Boolean> = context.appDataStore.data.map { it[Keys.MONEY_REMINDER] ?: false }

    suspend fun moneyReminderNow(): Boolean = moneyReminder.first()

    /** What a week may cost, in minor units. */
    val weeklyBudget: Flow<Long> = context.appDataStore.data.map { it[Keys.WEEKLY_BUDGET] ?: com.mesbesn.anchor.money.DEFAULT_WEEKLY_BUDGET }

    suspend fun weeklyBudgetNow(): Long = weeklyBudget.first()

    /** What a month may cost; 0 is none, and then the week runs on [weeklyBudget] alone (see weekLimit). */
    val monthlyBudget: Flow<Long> = context.appDataStore.data.map { it[Keys.MONTHLY_BUDGET] ?: 0L }

    suspend fun monthlyBudgetNow(): Long = monthlyBudget.first()

    /** Budgets set here that the website has not seen yet. */
    data class PendingBudget(val weekly: Long, val monthly: Long, val updatedAt: Long)

    /**
     * The budgets follow the same rule as the money tables: stamped when they
     * are set, flagged until pushed, and the newer copy wins on both ends. They
     * travel together, as the website stores them, under one stamp.
     */
    suspend fun setBudgets(weekly: Long, monthly: Long, at: Long = System.currentTimeMillis()) {
        context.appDataStore.edit {
            it[Keys.WEEKLY_BUDGET] = weekly
            it[Keys.MONTHLY_BUDGET] = monthly
            it[Keys.WEEKLY_BUDGET_AT] = at
            it[Keys.WEEKLY_BUDGET_DIRTY] = true
        }
    }

    suspend fun pendingBudget(): PendingBudget? {
        val prefs = context.appDataStore.data.first()
        if (prefs[Keys.WEEKLY_BUDGET_DIRTY] != true) return null
        return PendingBudget(
            prefs[Keys.WEEKLY_BUDGET] ?: com.mesbesn.anchor.money.DEFAULT_WEEKLY_BUDGET,
            prefs[Keys.MONTHLY_BUDGET] ?: 0L,
            prefs[Keys.WEEKLY_BUDGET_AT] ?: 0L,
        )
    }

    /** Only if it has not been changed again since it was sent. */
    suspend fun budgetPushed(updatedAt: Long) {
        context.appDataStore.edit {
            if (it[Keys.WEEKLY_BUDGET_AT] == updatedAt) it[Keys.WEEKLY_BUDGET_DIRTY] = false
        }
    }

    /** The website's copy, taken only if it is newer than this phone's. */
    suspend fun applyRemoteBudget(weekly: Long, monthly: Long, updatedAt: Long): Boolean {
        var applied = false
        context.appDataStore.edit {
            if (com.mesbesn.anchor.money.remoteWins(it[Keys.WEEKLY_BUDGET_AT] ?: 0L, updatedAt)) {
                it[Keys.WEEKLY_BUDGET] = weekly
                it[Keys.MONTHLY_BUDGET] = monthly
                it[Keys.WEEKLY_BUDGET_AT] = updatedAt
                it[Keys.WEEKLY_BUDGET_DIRTY] = false
                applied = true
            }
        }
        return applied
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

package com.mesbesn.anchor.money

import android.content.Context
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.data.Card
import com.mesbesn.anchor.data.Interval
import com.mesbesn.anchor.data.MoneyEntry
import com.mesbesn.anchor.data.Subscription
import com.mesbesn.anchor.notify.Notifier
import com.mesbesn.anchor.settings.AppSettings
import java.time.LocalDate
import kotlinx.coroutines.flow.Flow

/**
 * Money as the phone holds it: all of it, and only here.
 *
 * Every write ends by redrawing the widget, since the widget's line is a
 * reading of today's entries and would otherwise say "nothing noted" until
 * the next scheduled refresh.
 */
class MoneyRepository private constructor(private val context: Context) {

    private val dao = AnchorDatabase.get(context).dao()

    val entries: Flow<List<MoneyEntry>> = dao.allMoneyEntries()
    val subscriptions: Flow<List<Subscription>> = dao.allSubscriptions()
    val cards: Flow<List<Card>> = dao.allCards()

    suspend fun add(
        amountMinor: Long,
        income: Boolean,
        category: String,
        account: String,
        note: String?,
        localDate: String,
    ) {
        dao.insert(
            MoneyEntry(
                amountMinor = amountMinor,
                income = income,
                category = category.trim().ifBlank { if (income) "Income" else "Spending" },
                account = account,
                note = note?.trim()?.ifBlank { null },
                localDate = localDate,
                createdAt = System.currentTimeMillis(),
            ),
        )
        changed()
    }

    suspend fun delete(id: Long) {
        dao.deleteMoneyEntry(id)
        changed()
    }

    suspend fun addSubscription(name: String, amountMinor: Long, interval: Interval, startDate: LocalDate, account: String) {
        dao.insert(
            Subscription(
                name = name.trim(),
                amountMinor = amountMinor,
                interval = interval.name,
                startDate = startDate.toString(),
                account = account,
                endedAt = null,
            ),
        )
    }

    /** Ending keeps the past payments on the calendar; deleting would erase them. */
    suspend fun endSubscription(id: Long) = dao.endSubscription(id, System.currentTimeMillis())

    suspend fun addCard(name: String, cashbackPercent: Double) {
        dao.insert(Card(name = name.trim(), cashbackPercent = cashbackPercent))
    }

    suspend fun removeCard(id: Long) = dao.deleteCard(id)

    private suspend fun changed() {
        runCatching { MoneyWidget.refresh(context) }
    }

    companion object {
        @Volatile
        private var instance: MoneyRepository? = null

        fun get(context: Context): MoneyRepository =
            instance ?: synchronized(this) {
                instance ?: MoneyRepository(context.applicationContext).also { instance = it }
            }
    }
}

/**
 * The daily nudge to note money.
 *
 * It rides the daily person alarm, as the starred reminder does, rather than
 * owning one -- a second alarm is a second thing to lose after a reboot. And
 * it is silent on a day that already has an entry: the nudge exists to be
 * noted, so once it has been, it has nothing left to say.
 */
object MoneyReminder {
    suspend fun fireIfDue(context: Context) {
        if (!AppSettings(context).moneyReminderNow()) return
        val today = LocalDate.now().toString()
        if (AnchorDatabase.get(context).dao().moneyEntryCountOn(today) > 0) return
        Notifier.money(context)
    }
}

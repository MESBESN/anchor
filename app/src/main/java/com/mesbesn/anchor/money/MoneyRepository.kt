package com.mesbesn.anchor.money

import android.content.Context
import androidx.room.withTransaction
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.data.Card
import com.mesbesn.anchor.data.Interval
import com.mesbesn.anchor.data.MoneyEntry
import com.mesbesn.anchor.data.Subscription
import com.mesbesn.anchor.notify.Notifier
import com.mesbesn.anchor.settings.AppSettings
import java.time.LocalDate
import kotlinx.coroutines.flow.Flow
import org.json.JSONArray
import org.json.JSONObject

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

    /** Rewrites the row in place: id and createdAt stay, so an edit is never a delete plus an insert. */
    suspend fun update(
        id: Long,
        amountMinor: Long,
        income: Boolean,
        category: String,
        account: String,
        note: String?,
        localDate: String,
    ) {
        dao.updateMoneyEntry(
            id = id,
            amountMinor = amountMinor,
            income = income,
            category = category.trim().ifBlank { if (income) "Income" else "Spending" },
            account = account,
            note = note?.trim()?.ifBlank { null },
            localDate = localDate,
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

    /** A rename carries the card's past entries and subscriptions with it, in one go, so no history is orphaned. */
    suspend fun updateCard(card: Card, name: String, cashbackPercent: Double) {
        val to = name.trim()
        AnchorDatabase.get(context).withTransaction {
            dao.updateCard(card.id, to, cashbackPercent)
            if (to != card.name) {
                dao.renameEntryAccount(card.name, to)
                dao.renameSubscriptionAccount(card.name, to)
            }
        }
        changed()
    }

    suspend fun removeCard(id: Long) = dao.deleteCard(id)

    suspend fun setWeeklyBudget(minor: Long) {
        AppSettings(context).setWeeklyBudget(minor)
        changed()
    }

    /** Everything Money holds, as one JSON document: the backup the phone otherwise lacks. */
    suspend fun exportJson(): String = JSONObject()
        .put("exportedAt", System.currentTimeMillis())
        .put(
            "entries",
            JSONArray(
                dao.moneyEntriesAll().map {
                    JSONObject().put("id", it.id).put("amountMinor", it.amountMinor).put("income", it.income)
                        .put("category", it.category).put("account", it.account).put("note", it.note ?: JSONObject.NULL)
                        .put("localDate", it.localDate).put("createdAt", it.createdAt)
                },
            ),
        )
        .put(
            "subscriptions",
            JSONArray(
                dao.subscriptionsAll().map {
                    JSONObject().put("id", it.id).put("name", it.name).put("amountMinor", it.amountMinor)
                        .put("interval", it.interval).put("startDate", it.startDate).put("account", it.account)
                        .put("endedAt", it.endedAt ?: JSONObject.NULL)
                },
            ),
        )
        .put(
            "cards",
            JSONArray(dao.cardsAll().map { JSONObject().put("id", it.id).put("name", it.name).put("cashbackPercent", it.cashbackPercent) }),
        )
        .toString(2)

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
        val today = LocalDate.now()
        val dao = AnchorDatabase.get(context).dao()
        if (dao.moneyEntryCountOn(today.toString()) > 0) return
        val week = dao.moneyEntriesBetween(today.minusDays(6).toString(), today.toString())
        val limit = AppSettings(context).weeklyBudgetNow()
        Notifier.money(context, "${formatMoney(budgetFor(week, limit, today).todayLeft)} left today. Cash in, cash out.")
    }
}

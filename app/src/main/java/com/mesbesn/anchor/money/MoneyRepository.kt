package com.mesbesn.anchor.money

import android.content.Context
import androidx.room.withTransaction
import com.mesbesn.anchor.data.Account
import com.mesbesn.anchor.data.AccountKind
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.data.Interval
import com.mesbesn.anchor.data.MoneyEntry
import com.mesbesn.anchor.data.Subscription
import com.mesbesn.anchor.notify.Notifier
import com.mesbesn.anchor.settings.AppSettings
import com.mesbesn.anchor.sync.SyncManager
import java.time.LocalDate
import kotlinx.coroutines.flow.Flow
import org.json.JSONArray
import org.json.JSONObject

/**
 * Money as the phone holds it, kept in step with the website.
 *
 * Every write is stamped and flagged unpushed (see Money.kt), and ends by
 * redrawing the widget, since the widget's line is a reading of today's
 * entries and would otherwise say "nothing noted" until the next scheduled
 * refresh, and by asking for a sync.
 */
class MoneyRepository private constructor(private val context: Context) {

    private val dao = AnchorDatabase.get(context).dao()

    val entries: Flow<List<MoneyEntry>> = dao.allMoneyEntries()
    val subscriptions: Flow<List<Subscription>> = dao.allSubscriptions()
    val accounts: Flow<List<Account>> = dao.allAccounts()

    /** One income, one spend, or (with [toAccount]) one transfer, which is never income. */
    suspend fun add(
        amountMinor: Long,
        income: Boolean,
        category: String,
        account: String,
        toAccount: String?,
        note: String?,
        localDate: String,
    ) {
        dao.insert(
            MoneyEntry(
                amountMinor = amountMinor,
                income = income && toAccount == null,
                category = category.trim().ifBlank { if (income) "Income" else "Spending" },
                account = account,
                toAccount = toAccount,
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
        toAccount: String?,
        note: String?,
        localDate: String,
    ) {
        dao.updateMoneyEntry(
            id = id,
            amountMinor = amountMinor,
            income = income && toAccount == null,
            category = category.trim().ifBlank { if (income) "Income" else "Spending" },
            account = account,
            toAccount = toAccount,
            note = note?.trim()?.ifBlank { null },
            localDate = localDate,
            at = System.currentTimeMillis(),
        )
        changed()
    }

    /** A tombstone, not a delete: the website has to learn the entry is gone. */
    suspend fun delete(id: Long) {
        dao.deleteMoneyEntry(id, System.currentTimeMillis())
        changed()
    }

    suspend fun restore(id: Long) {
        dao.restoreMoneyEntry(id, System.currentTimeMillis())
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
        changed()
    }

    /** Ending keeps the past payments on the calendar; deleting would erase them. */
    suspend fun endSubscription(id: Long) {
        dao.endSubscription(id, System.currentTimeMillis())
        changed()
    }

    suspend fun reopenSubscription(id: Long) {
        dao.reopenSubscription(id, System.currentTimeMillis())
        changed()
    }

    /** False, and nothing saved, if a live account already has the name: entries point at an account by name. */
    suspend fun addAccount(name: String, kind: AccountKind, openingMinor: Long, cashbackPercent: Double, color: String? = null): Boolean {
        if (dao.liveAccountsNamed(name.trim(), exceptId = 0) > 0) return false
        dao.insert(
            Account(
                name = name.trim(),
                kind = kind.name,
                openingMinor = openingMinor,
                cashbackPercent = if (kind == AccountKind.CARD) cashbackPercent else 0.0,
                color = color,
            ),
        )
        changed()
        return true
    }

    /**
     * A rename carries the account's past entries (both ends of a transfer) and
     * subscriptions with it, in one go, so no history is orphaned. Each carried
     * row is a real edit (stamped and flagged), or the website would keep
     * showing the old name on every one.
     */
    suspend fun updateAccount(account: Account, name: String, kind: AccountKind, openingMinor: Long, cashbackPercent: Double, color: String? = account.color): Boolean {
        val to = name.trim()
        if (dao.liveAccountsNamed(to, exceptId = account.id) > 0) return false
        val at = System.currentTimeMillis()
        AnchorDatabase.get(context).withTransaction {
            dao.updateAccount(account.id, to, kind.name, openingMinor, if (kind == AccountKind.CARD) cashbackPercent else 0.0, color, at)
            if (to != account.name) {
                dao.renameEntryAccount(account.name, to, at)
                dao.renameSubscriptionAccount(account.name, to, at)
            }
        }
        changed()
        return true
    }

    /** Entries noted against it stay, and so does their money in the total, under its name. */
    suspend fun removeAccount(id: Long) {
        dao.deleteAccount(id, System.currentTimeMillis())
        changed()
    }

    /** Not if a live account took the name meanwhile: entries find their account by name. */
    suspend fun restoreAccount(id: Long) {
        val name = dao.accountName(id) ?: return
        if (dao.liveAccountsNamed(name, exceptId = id) > 0) return
        dao.restoreAccount(id, System.currentTimeMillis())
        changed()
    }

    suspend fun setBudgets(weekly: Long, monthly: Long) {
        AppSettings(context).setBudgets(weekly, monthly)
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
                        .put("category", it.category).put("account", it.account).put("toAccount", it.toAccount ?: JSONObject.NULL)
                        .put("note", it.note ?: JSONObject.NULL)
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
            "accounts",
            JSONArray(
                dao.accountsAll().map {
                    JSONObject().put("id", it.id).put("name", it.name).put("kind", it.kind)
                        .put("openingMinor", it.openingMinor).put("cashbackPercent", it.cashbackPercent)
                },
            ),
        )
        .toString(2)

    private suspend fun changed() {
        runCatching { MoneyWidget.refresh(context) }
        // Everything written here is flagged unpushed; this is what sends it.
        // Fire-and-forget like the habit writes: offline, the flag keeps it
        // until the next sync that can reach the server.
        SyncManager.get(context).syncNowAsync()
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
        val budget = todayBudget(context, today)
        Notifier.money(context, "${formatMoney(budget.todayLeft)} left today. Cash in, cash out.")
    }
}

/**
 * Today's budget as the widget and the reminder read it, outside the app. The
 * week's limit can depend on the whole month (or two, for a week that
 * straddles them), so the entries read start at the first of the month the
 * week began in.
 */
suspend fun todayBudget(context: Context, today: LocalDate = LocalDate.now()): Budget {
    val settings = AppSettings(context)
    val entries = AnchorDatabase.get(context).dao()
        .moneyEntriesBetween(weekStart(today).withDayOfMonth(1).toString(), today.toString())
    val limit = weekLimit(entries, settings.weeklyBudgetNow(), settings.monthlyBudgetNow(), today)
    return budgetFor(entries, limit, today)
}

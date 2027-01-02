package com.mesbesn.anchor.sync

import android.content.Context
import android.util.Log
import com.mesbesn.anchor.auth.AuthSettings
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.data.Account
import com.mesbesn.anchor.data.CalendarSlot
import com.mesbesn.anchor.data.Entry
import com.mesbesn.anchor.data.GoalActiveStep
import com.mesbesn.anchor.data.GoalStar
import com.mesbesn.anchor.data.GoalSummary
import com.mesbesn.anchor.data.Habit
import com.mesbesn.anchor.data.HabitCompletion
import com.mesbesn.anchor.data.HabitVersion
import com.mesbesn.anchor.data.MoneyEntry
import com.mesbesn.anchor.data.Person
import com.mesbesn.anchor.data.PersonNote
import com.mesbesn.anchor.data.Project
import com.mesbesn.anchor.data.Review
import com.mesbesn.anchor.data.Roadmap
import com.mesbesn.anchor.data.RoadmapCategory
import com.mesbesn.anchor.data.RoadmapNode
import com.mesbesn.anchor.data.RoadmapNodeAction
import com.mesbesn.anchor.data.RoadmapTimerSession
import com.mesbesn.anchor.roadmap.MottoAlarm
import com.mesbesn.anchor.data.Subscription
import com.mesbesn.anchor.money.MoneyWidget
import com.mesbesn.anchor.money.remoteWins
import com.mesbesn.anchor.settings.AppSettings
import com.mesbesn.anchor.data.WorkGoal
import com.mesbesn.anchor.data.WorkNote
import com.mesbesn.anchor.review.ReviewEngine
import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject

sealed interface SyncOutcome {
    data object NotConfigured : SyncOutcome
    data class Success(
        val pushedEntries: Int,
        val pushedReviews: Int,
        val pulledEntries: Int,
        val pulledReviews: Int = 0,
        val restoredEntries: Int = 0,
    ) : SyncOutcome

    data class Failed(val reason: String) : SyncOutcome
}

/**
 * Two-way sync with the companion website.
 *
 * Every table on both sides is append-only and deduped by client id, and
 * removal is a tombstone rather than a delete — so there is never a conflict
 * to resolve, only records this side has not seen yet. The phone remains the
 * only thing that schedules: ratings made on the website are pulled in here
 * and folded into the queue by the same code that handles a local rating.
 *
 * [syncNowAsync] and [notifyDueAsync] are fire-and-forget for call sites that
 * cannot wait on them (the review queue, the hourly alarm) — failures there
 * are logged and the next opportunistic sync catches up. [syncNow] is the
 * awaitable version, for a UI that wants to show a real result.
 */
class SyncManager private constructor(private val context: Context) {

    private val dao = AnchorDatabase.get(context).dao()
    private val settings = SyncSettings(context)
    private val authSettings = AuthSettings(context)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val lock = Mutex()

    fun syncNowAsync() {
        scope.launch {
            val outcome = syncNow()
            if (outcome is SyncOutcome.Failed) Log.w(TAG, "sync failed: ${outcome.reason}")
        }
    }

    /**
     * Fired when the queue promotes an entry, so the website can offer the same
     * review. [notify] is false when merely restating what is already pending —
     * an entry promoted before this feature existed, or on any later app open —
     * because the reminder should arrive once, when the lesson comes up, not
     * every time the app is opened.
     */
    fun notifyDueAsync(
        writtenOn: String,
        entrySyncId: String?,
        appearanceIndex: Int,
        notify: Boolean = true,
    ) {
        scope.launch {
            runCatching {
                val auth = authSettings.snapshot()
                if (auth.isUsable) {
                    SyncApi(auth.serverUrl, auth.token)
                        .notifyDue(writtenOn, entrySyncId, appearanceIndex, notify)
                }
            }.onFailure { Log.w(TAG, "notifyDue failed", it) }
        }
    }

    /**
     * Fired after a local rating: pushes the rating, then tells the website the
     * wait is over.
     *
     * The order matters and used to be left to chance. These were two separate
     * coroutines, so the clear could land first — leaving the server with no
     * pending entry and no record of the rating that had just cleared it, a
     * state it reads as "nothing waiting, nothing rated recently" and answers
     * by promoting the next review immediately. Pushing first means the rating
     * is always on record before the slot is freed.
     */
    fun ratedAsync() {
        scope.launch {
            val outcome = syncNow()
            if (outcome is SyncOutcome.Failed) Log.w(TAG, "sync failed: ${outcome.reason}")
            runCatching {
                val auth = authSettings.snapshot()
                if (auth.isUsable) {
                    SyncApi(auth.serverUrl, auth.token)
                        .notifyDue(writtenOn = "", entryClientId = null, appearanceIndex = null, notify = false)
                }
            }.onFailure { Log.w(TAG, "clearPending failed", it) }
        }
    }

    suspend fun syncNow(): SyncOutcome = lock.withLock {
        val auth = authSettings.snapshot()
        if (!auth.isUsable) return@withLock SyncOutcome.NotConfigured
        val config = settings.snapshot()
        val api = SyncApi(auth.serverUrl, auth.token)
        try {
            // A fresh install with an account that already has history is a
            // restore, not a sync: there is nothing local to push, and the
            // schedule has to be rebuilt before anything else happens.
            if (!config.restored && dao.entryCount() == 0) {
                val restored = restore(api)
                if (restored != null) return@withLock restored
            }

            val (pushedEntries, pushedReviews) = push(api, config)
            // Delivered reminders go up before the map comes down, so a
            // rotation the website works out for itself is working from
            // everything this phone has actually shown.
            pushPersonReminders(api)
            val pulled = pull(api, config)
            // The Jar has its own round trip (whole, no cursors), and a failure
            // there must not fail the sync of everything else.
            runCatching { com.mesbesn.anchor.money.JarSync(context, api).run() }
                .onFailure { Log.w(TAG, "jar sync failed", it) }
            runCatching { com.mesbesn.anchor.notes.NotesSync(context, api).run() }
                .onFailure { Log.w(TAG, "notes sync failed", it) }
            runCatching { com.mesbesn.anchor.habits.RoutineSync(context, api).run() }
                .onFailure { Log.w(TAG, "routine sync failed", it) }
            // Lesson photos: up after the entries they belong to were pushed,
            // down into the disk cache after the pull told us about them.
            runCatching {
                val photos = com.mesbesn.anchor.photos.EntryPhotos(context)
                photos.upload(api)
                photos.cache(api)
            }.onFailure { Log.w(TAG, "entry photo sync failed", it) }
            runCatching { com.mesbesn.anchor.habits.HabitAlarm.scheduleNext(context) }
            // Best effort: the admin page reads this, but a failed report must
            // never fail the sync it rides on. After the habit re-arm, so the
            // report carries the new next-habit time.
            runCatching { api.status(com.mesbesn.anchor.notify.NotificationStatus.report(context)) }
            SyncOutcome.Success(
                pushedEntries = pushedEntries,
                pushedReviews = pushedReviews,
                pulledEntries = pulled.first,
                pulledReviews = pulled.second,
            )
        } catch (e: SyncApiException) {
            SyncOutcome.Failed(e.message ?: "Sync failed.")
        }
    }

    // ---- restore -----------------------------------------------------------

    /**
     * Rebuilds everything from the server on a fresh install.
     *
     * The server keeps no schedule state, so the position in the ladder is
     * recomputed from the ratings themselves — see [com.mesbesn.anchor.review.Replay].
     * Runs from cursor zero, which is the one time the phone wants the whole
     * history rather than the tail of it.
     */
    private suspend fun restore(api: SyncApi): SyncOutcome? {
        val response = api.pull(SyncSettings.Cursors())
        val entries = response.array("entries")
        if (entries.length() == 0) {
            // Nothing to restore. Mark it done so an empty account does not
            // re-run this on every sync for the rest of its life.
            settings.markRestored()
            return null
        }

        val restoredEntries = (0 until entries.length()).mapNotNull { i ->
            val obj = entries.getJSONObject(i)
            val syncId = obj.stringOrNull("client_id") ?: return@mapNotNull null
            ReviewEngine.RestoredEntry(
                syncId = syncId,
                lesson = obj.optString("lesson"),
                quote = obj.optString("quote"),
                author = obj.stringOrNull("author"),
                happened = obj.stringOrNull("happened"),
                felt = obj.stringOrNull("felt"),
                createdAt = parseInstant(obj.optString("created_at")),
                committedAt = obj.stringOrNull("committed_at")?.let { parseInstant(it) },
                retired = obj.optBoolean("retired", false),
                retiredAt = obj.stringOrNull("retired_at")?.let { parseInstant(it) },
                retirementNote = obj.stringOrNull("retirement_note"),
            )
        }

        val reviewsArray = response.array("reviews")
        val restoredReviews = (0 until reviewsArray.length()).mapNotNull { i ->
            val obj = reviewsArray.getJSONObject(i)
            ReviewEngine.RestoredReview(
                syncId = obj.stringOrNull("client_id") ?: return@mapNotNull null,
                entrySyncId = obj.stringOrNull("entry_client_id") ?: return@mapNotNull null,
                appearanceIndex = obj.optInt("appearance_index"),
                rating = obj.optInt("rating"),
                ratedAt = parseInstant(obj.optString("created_at")),
            )
        }

        val count = ReviewEngine.get(context).restore(restoredEntries, restoredReviews)
        applyEntryPhotos(entries)
        applyHabits(response)
        applyWork(response)
        applyPeople(response)
        applyRoadmaps(response)
        applyMoney(response)
        applyCalendar(response)
        settings.recordCursors(response.cursors())
        settings.markRestored()

        // No watermark bookkeeping is needed here: everything just written
        // came from the server and is flagged remote, so the push query skips
        // it and the restored history is never uploaded back where it came
        // from.
        return SyncOutcome.Success(0, 0, pulledEntries = count, restoredEntries = count)
    }

    /** Photo fields of restored entries (the restore itself knows nothing of photos). */
    private suspend fun applyEntryPhotos(entries: org.json.JSONArray) {
        val photos = com.mesbesn.anchor.photos.EntryPhotos(context)
        for (i in 0 until entries.length()) {
            val obj = entries.getJSONObject(i)
            val syncId = obj.stringOrNull("client_id") ?: continue
            dao.entryBySyncId(syncId)?.let { photos.applyPulled(it, obj) }
        }
    }

    // ---- push --------------------------------------------------------------

    private suspend fun push(api: SyncApi, config: SyncSettings.Config): Pair<Int, Int> {
        val entries = dao.entriesAfter(config.lastPushedEntryId).map { ensureSyncId(it) }
        val reviews = dao.reviewsAfter(config.lastPushedReviewId).map { ensureSyncId(it) }
        val habits = dao.habitsAfter(config.lastPushedHabitId)
        val versions = dao.habitVersionsAfter(config.lastPushedHabitVersionId)
        val completions = dao.dirtyCompletions()
        val timerSessions = dao.dirtyRoadmapTimerSessions()
        val nodeActions = dao.pendingRoadmapNodeActions()
        val moneyEntries = dao.dirtyMoneyEntries()
        val moneySubscriptions = dao.dirtySubscriptions()
        val moneyAccounts = dao.dirtyAccounts()
        val moneyBudget = AppSettings(context).pendingBudget()
        val calendarSlots = dao.dirtyCalendarSlots()

        if (entries.isEmpty() && reviews.isEmpty() && habits.isEmpty() &&
            versions.isEmpty() && completions.isEmpty() &&
            timerSessions.isEmpty() && nodeActions.isEmpty() &&
            moneyEntries.isEmpty() && moneySubscriptions.isEmpty() && moneyAccounts.isEmpty() &&
            moneyBudget == null && calendarSlots.isEmpty()
        ) {
            return 0 to 0
        }

        api.push(
            entries = entries.map { it.toJson() },
            reviews = reviews.map { it.toJson() },
            habits = habits.map { it.toJson() },
            habitVersions = versions.map { it.toJson() },
            habitCompletions = completions.map { it.toJson() },
            roadmapTimerSessions = timerSessions.map { it.toJson() },
            roadmapNodeActions = nodeActions.map { it.toJson() },
            moneyEntries = moneyEntries.map { it.toJson() },
            moneySubscriptions = moneySubscriptions.map { it.toJson() },
            moneyAccounts = moneyAccounts.map { it.toJson() },
            moneySettings = moneyBudget?.let {
                JSONObject()
                    .put("weeklyBudgetMinor", it.weekly)
                    .put("monthlyBudgetMinor", it.monthly)
                    .put("updatedAt", Instant.ofEpochMilli(it.updatedAt).toString())
            },
            calendarSlots = calendarSlots.map { it.toJson() },
        )

        // The server has them. Each flag clears only if the row is still the
        // one that was sent, so a correction made while the request was out
        // stays dirty and goes up next time.
        moneyEntries.forEach { dao.markMoneyEntrySynced(it.id, it.updatedAt) }
        moneySubscriptions.forEach { dao.markSubscriptionSynced(it.id, it.updatedAt) }
        moneyAccounts.forEach { dao.markAccountSynced(it.id, it.updatedAt) }
        if (moneyBudget != null) AppSettings(context).budgetPushed(moneyBudget.updatedAt)
        calendarSlots.forEach { dao.markCalendarSlotSynced(it.id, it.updatedAt) }

        // Sent, so the queue empties and the sessions are clean -- unless a
        // session changed again while the request was out, in which case its
        // newer copy stays dirty for the next push.
        dao.deleteRoadmapNodeActions(nodeActions.map { it.id })
        timerSessions
            .filter { sent -> dao.roadmapTimerSessionByClientId(sent.clientId) == sent }
            .let { clean -> if (clean.isNotEmpty()) dao.markRoadmapTimerSessionsClean(clean.map { it.clientId }) }

        settings.recordPush(
            entryWatermark = entries.maxOfOrNull { it.id },
            reviewWatermark = reviews.maxOfOrNull { it.id },
            habitWatermark = habits.maxOfOrNull { it.id },
            habitVersionWatermark = versions.maxOfOrNull { it.id },
        )
        // Only now are these known to be on the server, so the flag clears
        // after the call rather than before it.
        completions.forEach { dao.update(it.copy(dirty = false)) }

        return entries.size to reviews.size
    }

    // ---- pull --------------------------------------------------------------

    private suspend fun pull(api: SyncApi, config: SyncSettings.Config): Pair<Int, Int> {
        // A roadmap kept before its levels were is asked for once more, whole.
        val cursors = if (dao.roadmapsNow().any { it.levels == null }) {
            config.cursors.copy(roadmaps = 0)
        } else {
            config.cursors
        }
        val response = api.pull(cursors)
        val engine = ReviewEngine.get(context)

        val remoteEntries = response.array("entries")
        val photos = com.mesbesn.anchor.photos.EntryPhotos(context)
        var addedEntries = 0
        for (i in 0 until remoteEntries.length()) {
            val obj = remoteEntries.getJSONObject(i)
            val syncId = obj.stringOrNull("client_id") ?: continue
            val existing = dao.entryBySyncId(syncId)
            if (existing != null) {
                // Leaving the pile is the other thing that can change after an
                // entry is written, and like retirement it only goes one way.
                // Missing it would leave a lesson you committed to sitting in
                // the pile on this device for good.
                val committedAt = obj.stringOrNull("committed_at")?.let { parseInstant(it) }
                if (committedAt != null && existing.committedAt == null) {
                    dao.update(existing.copy(committedAt = committedAt))
                }
                // Retirement is the one thing about an entry that can change
                // after it is written, and only ever in one direction.
                // The note can arrive after the retirement itself: the website's
                // ritual saves it once the rating has already been folded in.
                val remoteNote = obj.stringOrNull("retirement_note")
                if (obj.optBoolean("retired", false) &&
                    (!existing.retired || (existing.retirementNote == null && remoteNote != null))
                ) {
                    dao.update(
                        existing.copy(
                            retired = true,
                            retiredAt = obj.stringOrNull("retired_at")?.let { parseInstant(it) }
                                ?: existing.retiredAt,
                            retirementNote = remoteNote ?: existing.retirementNote,
                        ),
                    )
                }
                dao.entryBySyncId(syncId)?.let { photos.applyPulled(it, obj) }
                continue
            }
            val newId = engine.addSyncedEntry(
                syncId = syncId,
                lesson = obj.optString("lesson"),
                quote = obj.optString("quote"),
                author = obj.stringOrNull("author"),
                happened = obj.stringOrNull("happened"),
                felt = obj.stringOrNull("felt"),
                createdAt = parseInstant(obj.optString("created_at")),
                // A candidate arrives with no commitment date and stays out of
                // the queue until the website says it was taken on.
                committedAt = obj.stringOrNull("committed_at")?.let { parseInstant(it) },
            )
            dao.entry(newId)?.let { photos.applyPulled(it, obj) }
            addedEntries++
        }

        // Ratings given on the website. These used to be pulled and silently
        // dropped, which is why sync only ever looked two-way.
        val remoteReviews = response.array("reviews")
        var addedReviews = 0
        for (i in 0 until remoteReviews.length()) {
            val obj = remoteReviews.getJSONObject(i)
            val syncId = obj.stringOrNull("client_id") ?: continue
            val entrySyncId = obj.stringOrNull("entry_client_id") ?: continue
            val applied = engine.applyRemoteReview(
                entrySyncId = entrySyncId,
                appearanceIndex = obj.optInt("appearance_index"),
                rating = obj.optInt("rating"),
                ratedAt = parseInstant(obj.optString("created_at")),
                syncId = syncId,
            )
            if (applied) addedReviews++
        }

        applyHabits(response)
        applyWork(response)
        applyPeople(response)
        applyRoadmaps(response)
        applyMoney(response)
        applyCalendar(response)
        settings.recordCursors(response.cursors())
        return addedEntries to addedReviews
    }

    /**
     * Money, both ways. Unlike every table above it is edited after it is
     * written, on either side, so a pulled row is not simply added: it is taken
     * only if it is newer than the copy here ([remoteWins]), and a removal
     * arrives as a tombstone and hides the row. A row this phone changed and has
     * not pushed is not special: if the website's copy is newer it wins, and
     * if this one is newer the push that follows this pull's cursor already
     * carried it.
     */
    private suspend fun applyMoney(response: JSONObject) {
        var changed = false

        val entries = response.array("moneyEntries")
        for (i in 0 until entries.length()) {
            val obj = entries.getJSONObject(i)
            val syncId = obj.stringOrNull("client_id") ?: continue
            val updatedAt = parseInstant(obj.optString("updated_at"))
            val deletedAt = obj.stringOrNull("deleted_at")?.let { parseInstant(it) }
            val existing = dao.moneyEntryBySyncId(syncId)
            if (existing != null && !remoteWins(existing.updatedAt, updatedAt)) continue
            // A removal of something this phone never had has nothing to hide.
            if (existing == null && deletedAt != null) continue
            val row = MoneyEntry(
                id = existing?.id ?: 0,
                amountMinor = obj.optLong("amount_minor"),
                income = obj.optBoolean("income"),
                category = obj.optString("category"),
                account = obj.optString("account"),
                toAccount = obj.stringOrNull("to_account"),
                note = obj.stringOrNull("note"),
                localDate = obj.optString("local_date").take(10),
                createdAt = parseInstant(obj.optString("created_at")),
                syncId = syncId,
                updatedAt = updatedAt,
                deletedAt = deletedAt,
                dirty = false,
            )
            if (existing == null) dao.insert(row) else dao.update(row)
            changed = true
        }

        val subscriptions = response.array("moneySubscriptions")
        for (i in 0 until subscriptions.length()) {
            val obj = subscriptions.getJSONObject(i)
            val syncId = obj.stringOrNull("client_id") ?: continue
            val updatedAt = parseInstant(obj.optString("updated_at"))
            val deletedAt = obj.stringOrNull("deleted_at")?.let { parseInstant(it) }
            val existing = dao.subscriptionBySyncId(syncId)
            if (existing != null && !remoteWins(existing.updatedAt, updatedAt)) continue
            if (existing == null && deletedAt != null) continue
            val row = Subscription(
                id = existing?.id ?: 0,
                name = obj.optString("name"),
                amountMinor = obj.optLong("amount_minor"),
                interval = obj.optString("cadence"),
                startDate = obj.optString("start_date").take(10),
                account = obj.optString("account"),
                endedAt = obj.stringOrNull("ended_at")?.let { parseInstant(it) },
                syncId = syncId,
                updatedAt = updatedAt,
                deletedAt = deletedAt,
                dirty = false,
            )
            if (existing == null) dao.insert(row) else dao.update(row)
            changed = true
        }

        val accounts = response.array("moneyAccounts")
        for (i in 0 until accounts.length()) {
            val obj = accounts.getJSONObject(i)
            val syncId = obj.stringOrNull("client_id") ?: continue
            val updatedAt = parseInstant(obj.optString("updated_at"))
            val deletedAt = obj.stringOrNull("deleted_at")?.let { parseInstant(it) }
            val existing = dao.accountBySyncId(syncId)
            if (existing != null && !remoteWins(existing.updatedAt, updatedAt)) continue
            if (existing == null && deletedAt != null) continue
            val row = Account(
                id = existing?.id ?: 0,
                name = obj.optString("name"),
                kind = obj.optString("kind"),
                // bigint arrives as a string from the server's driver; optLong reads either.
                openingMinor = obj.optLong("opening_minor"),
                cashbackPercent = obj.optDouble("cashback_percent", 0.0),
                // A server without the column yet sends no key: keep this phone's colour.
                color = if (obj.has("color")) obj.stringOrNull("color") else existing?.color,
                syncId = syncId,
                updatedAt = updatedAt,
                deletedAt = deletedAt,
                dirty = false,
            )
            if (existing == null) dao.insert(row) else dao.update(row)
            changed = true
        }

        val budget = response.optJSONObject("moneySettings")
        if (budget != null) {
            val applied = AppSettings(context).applyRemoteBudget(
                weekly = budget.optLong("weekly_budget_minor"),
                monthly = budget.optLong("monthly_budget_minor"),
                updatedAt = parseInstant(budget.optString("updated_at")),
            )
            if (applied) changed = true
        }

        // The widget reads today's entries, which may have just changed.
        if (changed) runCatching { MoneyWidget.refresh(context) }
    }

    /** Calendar hours, both ways, settled the way money is: the newer edit wins. */
    private suspend fun applyCalendar(response: JSONObject) {
        val slots = response.array("calendarSlots")
        for (i in 0 until slots.length()) {
            val obj = slots.getJSONObject(i)
            val syncId = obj.stringOrNull("client_id") ?: continue
            val updatedAt = parseInstant(obj.optString("updated_at"))
            val existing = dao.calendarSlotBySyncId(syncId)
            if (existing != null && !remoteWins(existing.updatedAt, updatedAt)) continue
            dao.upsert(
                CalendarSlot(
                    id = existing?.id ?: 0,
                    syncId = syncId,
                    localDate = obj.optString("local_date").take(10),
                    hour = if (obj.isNull("hour")) null else obj.optInt("hour"),
                    plan = obj.optString("plan"),
                    actual = obj.optString("actual"),
                    done = obj.optBoolean("done"),
                    updatedAt = updatedAt,
                    dirty = false,
                ),
            )
        }
    }

    private suspend fun applyHabits(response: JSONObject) {
        val habits = response.array("habits")
        for (i in 0 until habits.length()) {
            val obj = habits.getJSONObject(i)
            val syncId = obj.stringOrNull("client_id") ?: continue
            val archivedAt = obj.stringOrNull("archived_at")?.let { parseInstant(it) }
            val position = if (obj.isNull("position")) null else obj.optInt("position")
            val positionUpdatedAt = obj.stringOrNull("position_updated_at")?.let { parseInstant(it) }

            // A habit deleted on the website is gone, versions and all. This
            // is the one destructive thing a pull does, and it is safe only
            // because deletion is deliberate and one-way: the phone offers no
            // delete of its own, so there is nothing to race with.
            if (obj.stringOrNull("deleted_at") != null) {
                dao.deleteHabitCompletions(syncId)
                dao.deleteHabitVersions(syncId)
                dao.deleteHabit(syncId)
                continue
            }

            val existing = dao.habitBySyncId(syncId)
            if (existing == null) {
                dao.insert(
                    Habit(
                        syncId = syncId,
                        entrySyncId = obj.stringOrNull("entry_client_id"),
                        createdAt = parseInstant(obj.optString("created_at")),
                        archivedAt = archivedAt,
                        position = position,
                        positionUpdatedAt = positionUpdatedAt,
                        remote = true,
                    ),
                )
            } else {
                // Position is the one field settled by last-write-wins, so a
                // local drag that has not been pushed yet is not overwritten by
                // an older arrangement coming back down.
                val remoteIsNewer =
                    positionUpdatedAt != null &&
                        (existing.positionUpdatedAt == null || positionUpdatedAt > existing.positionUpdatedAt)
                if (existing.archivedAt != archivedAt || remoteIsNewer) {
                    dao.update(
                        existing.copy(
                            archivedAt = archivedAt,
                            position = if (remoteIsNewer) position else existing.position,
                            positionUpdatedAt =
                                if (remoteIsNewer) positionUpdatedAt else existing.positionUpdatedAt,
                        ),
                    )
                }
            }
        }

        val versions = response.array("habitVersions")
        for (i in 0 until versions.length()) {
            val obj = versions.getJSONObject(i)
            val syncId = obj.stringOrNull("client_id") ?: continue
            if (dao.habitVersionBySyncId(syncId) != null) continue
            dao.insert(
                HabitVersion(
                    syncId = syncId,
                    habitSyncId = obj.stringOrNull("habit_client_id") ?: continue,
                    major = obj.optInt("major"),
                    minor = obj.optInt("minor"),
                    patch = obj.optInt("patch"),
                    title = obj.optString("title"),
                    note = obj.stringOrNull("note"),
                    atTime = obj.stringOrNull("at_time"),
                    createdAt = parseInstant(obj.optString("created_at")),
                    remote = true,
                    goalDaily = obj.intOrNull("goal_daily"),
                    goalUnit = obj.stringOrNull("goal_unit"),
                    goalTotal = obj.intOrNull("goal_total"),
                    goalBase = obj.intOrNull("goal_base") ?: 0,
                    goalStartedOn = obj.stringOrNull("goal_started_on")?.take(10),
                    goalPlanFrom = obj.stringOrNull("goal_plan_from")?.take(10),
                    goalDoneOn = obj.stringOrNull("goal_done_on")?.take(10),
                ),
            )
        }

        val completions = response.array("habitCompletions")
        for (i in 0 until completions.length()) {
            val obj = completions.getJSONObject(i)
            val syncId = obj.stringOrNull("client_id") ?: continue
            val habitSyncId = obj.stringOrNull("habit_client_id") ?: continue
            val localDate = obj.stringOrNull("local_date")?.take(10) ?: continue
            val deletedAt = obj.stringOrNull("deleted_at")?.let { parseInstant(it) }
            val amount = obj.intOrNull("amount")

            // Keyed on (habit, day) rather than on the record's own id: two
            // devices checking the same day produce two client ids for what is
            // conceptually one checkmark.
            val existing = dao.completionFor(habitSyncId, localDate)
            if (existing == null) {
                dao.insert(
                    HabitCompletion(
                        syncId = syncId,
                        habitSyncId = habitSyncId,
                        versionSyncId = obj.stringOrNull("version_client_id"),
                        localDate = localDate,
                        createdAt = parseInstant(obj.optString("created_at")),
                        deletedAt = deletedAt,
                        dirty = false,
                        amount = amount,
                    ),
                )
            } else if (!existing.dirty && (existing.deletedAt != deletedAt || existing.amount != amount)) {
                // A local change not yet pushed wins here; it will be sent up
                // on the next push and the server will settle it.
                dao.update(existing.copy(deletedAt = deletedAt, amount = amount))
            }
        }
    }

    /**
     * The Work section, coming down only.
     *
     * Nothing here ever goes up: Work is written on the website, so the phone
     * is a reader and the whole class of sync problems the rest of this file
     * exists to solve does not arise. No dirty flags, no watermarks, no
     * first-write-wins — the newer copy simply replaces the older one.
     *
     * Rows are matched on the server's client id and upserted, keeping the
     * local row id so nothing that references it is disturbed. A goal that was
     * cleared, renamed or moved to another week arrives as an ordinary update,
     * because the server pushes an edited work row to the end of its sequence
     * (see `upsertWorkGoal` in db.ts) — an insert-only cursor would have
     * skipped every one of those.
     */
    private suspend fun applyWork(response: JSONObject) {
        val projects = response.array("projects")
        for (i in 0 until projects.length()) {
            val obj = projects.getJSONObject(i)
            val clientId = obj.stringOrNull("client_id") ?: continue
            // A deleted project takes its goals and its notes with it, the
            // same as it did on the server. Leaving them behind would leave
            // rows nothing can reach and the week counts would still add them.
            if (obj.stringOrNull("deleted_at") != null) {
                dao.deleteNotesOfProject(clientId)
                dao.deleteGoalsOfProject(clientId)
                dao.deleteProject(clientId)
                continue
            }
            dao.put(
                Project(
                    id = dao.projectByClientId(clientId)?.id ?: 0,
                    clientId = clientId,
                    name = obj.optString("name"),
                    position = if (obj.isNull("position")) 0 else obj.optInt("position"),
                    finishedAt = obj.stringOrNull("finished_at")?.let { parseInstant(it) },
                    createdAt = parseInstant(obj.optString("created_at")),
                ),
            )
        }

        val goals = response.array("workGoals")
        for (i in 0 until goals.length()) {
            val obj = goals.getJSONObject(i)
            val clientId = obj.stringOrNull("client_id") ?: continue
            dao.put(
                WorkGoal(
                    id = dao.workGoalByClientId(clientId)?.id ?: 0,
                    clientId = clientId,
                    projectClientId = obj.stringOrNull("project_client_id") ?: continue,
                    parentClientId = obj.stringOrNull("parent_client_id"),
                    title = obj.optString("title"),
                    position = obj.optInt("position"),
                    // Dates stay strings, cut to yyyy-MM-dd. Reading them back
                    // as instants would re-derive the day in this phone's
                    // timezone, and the day is not this phone's to decide.
                    weekStart = obj.stringOrNull("week_start")?.take(10),
                    clearedAt = obj.stringOrNull("cleared_at")?.let { parseInstant(it) },
                    clearedOn = obj.stringOrNull("cleared_on")?.take(10),
                    deletedAt = obj.stringOrNull("deleted_at")?.let { parseInstant(it) },
                    createdAt = parseInstant(obj.optString("created_at")),
                ),
            )
        }

        val notes = response.array("workNotes")
        for (i in 0 until notes.length()) {
            val obj = notes.getJSONObject(i)
            val clientId = obj.stringOrNull("client_id") ?: continue
            if (obj.stringOrNull("deleted_at") != null) {
                dao.deleteWorkNote(clientId)
                continue
            }
            dao.put(
                WorkNote(
                    id = dao.workNoteByClientId(clientId)?.id ?: 0,
                    clientId = clientId,
                    projectClientId = obj.stringOrNull("project_client_id"),
                    localDate = obj.stringOrNull("local_date")?.take(10) ?: continue,
                    body = obj.optString("body"),
                    createdAt = parseInstant(obj.optString("created_at")),
                ),
            )
        }
    }

    /**
     * People's map, on exactly the terms Work arrives on: one writer on the
     * website, so a row is taken as it comes and never merged. A tombstone is
     * the end of the record rather than a flag to carry — keeping a deleted
     * person greyed out would invent a state the website does not have.
     */
    private suspend fun applyPeople(response: JSONObject) {
        val people = response.array("people")
        for (i in 0 until people.length()) {
            val obj = people.getJSONObject(i)
            val clientId = obj.stringOrNull("client_id") ?: continue
            // A deleted person takes their whole map with them, as on the
            // server. Leaving the lines behind would leave rows nothing can
            // reach, and a rotation that could still pick one of them.
            if (obj.stringOrNull("deleted_at") != null) {
                dao.deleteNotesOfPerson(clientId)
                dao.deletePerson(clientId)
                continue
            }
            dao.put(
                Person(
                    id = dao.personByClientId(clientId)?.id ?: 0,
                    clientId = clientId,
                    name = obj.optString("name"),
                    photoUrl = obj.stringOrNull("photo_url"),
                    position = if (obj.isNull("position")) 0 else obj.optInt("position"),
                    archivedAt = obj.stringOrNull("archived_at")?.let { parseInstant(it) },
                    createdAt = parseInstant(obj.optString("created_at")),
                ),
            )
        }

        val notes = response.array("personNotes")
        for (i in 0 until notes.length()) {
            val obj = notes.getJSONObject(i)
            val clientId = obj.stringOrNull("client_id") ?: continue
            if (obj.stringOrNull("deleted_at") != null) {
                dao.deletePersonNote(clientId)
                continue
            }
            dao.put(
                PersonNote(
                    id = dao.personNoteByClientId(clientId)?.id ?: 0,
                    clientId = clientId,
                    personClientId = obj.stringOrNull("person_client_id") ?: continue,
                    parentClientId = obj.stringOrNull("parent_client_id"),
                    title = obj.optString("title"),
                    position = obj.optInt("position"),
                    reminder = obj.optBoolean("reminder", false),
                    createdAt = parseInstant(obj.optString("created_at")),
                ),
            )
        }
    }

    /**
     * The delivered reminders this phone has not sent yet.
     *
     * This is the only thing People pushes, and it is small: at most one row a
     * day. Each is flagged only once the server has taken it, so a failure
     * part-way leaves the rest to go again rather than marking as sent work
     * that never landed.
     */
    suspend fun pushPersonReminders(api: SyncApi) {
        for (reminder in dao.unpushedPersonReminders()) {
            api.recordPersonReminder(
                clientId = reminder.clientId,
                personClientId = reminder.personClientId,
                noteClientId = reminder.noteClientId,
                sentOn = reminder.sentOn,
            )
            dao.markPersonReminderPushed(reminder.clientId, System.currentTimeMillis())
        }
    }

    /**
     * Refreshing the cached goal state.
     *
     * Everything is cleared and rewritten rather than merged. There is no
     * local state to protect -- the phone writes nothing in Goals -- and a
     * row kept because the server stopped mentioning it would be a step shown
     * as underway after it had passed.
     */
    suspend fun refreshGoals(): Boolean {
        val auth = authSettings.snapshot()
        if (!auth.isUsable) return false
        return runCatching {
            val response = SyncApi(auth.serverUrl, auth.token).goals()
            val goals = response.array("goals")

            dao.clearGoalActiveSteps()
            dao.clearGoalStars()
            dao.clearGoalSummaries()

            for (i in 0 until goals.length()) {
                val obj = goals.getJSONObject(i)
                val slug = obj.stringOrNull("slug") ?: continue
                val group = obj.optJSONObject("group")
                dao.put(
                    GoalSummary(
                        slug = slug,
                        title = obj.optString("title"),
                        subtitle = obj.stringOrNull("subtitle"),
                        placed = obj.optBoolean("placed", false),
                        groupLabel = group?.let {
                            "${it.optString("title")} · ${it.optInt("passed")} of ${it.optInt("total")}"
                        },
                        position = i,
                    ),
                )

                val active = obj.optJSONArray("active") ?: JSONArray()
                for (j in 0 until active.length()) {
                    val step = active.getJSONObject(j)
                    dao.put(
                        GoalActiveStep(
                            goalSlug = slug,
                            number = step.optInt("number"),
                            title = step.optString("title"),
                            course = step.stringOrNull("course"),
                            met = step.optInt("met"),
                            total = step.optInt("total"),
                        ),
                    )
                }

                val starred = obj.optJSONArray("starred") ?: JSONArray()
                for (j in 0 until starred.length()) {
                    val star = starred.getJSONObject(j)
                    val clientId = star.stringOrNull("clientId") ?: continue
                    dao.put(
                        GoalStar(
                            clientId = clientId,
                            goalSlug = slug,
                            stepNumber = star.optInt("stepNumber"),
                            label = star.optString("label"),
                            attempts = star.optInt("attempts"),
                        ),
                    )
                }
            }
            true
        }.getOrElse {
            Log.w(TAG, "goals refresh failed", it)
            false
        }
    }

    /**
     * Roadmaps, coming down.
     *
     * Structure is the website's and simply replaces what is here. A step's
     * state is kept from the local copy while an act on that step is still in
     * the queue: the pull runs after the push, so normally the queue is empty
     * and the server's copy already includes the act, but a push that failed
     * must not have its tap undone by the pull behind it.
     */
    private suspend fun applyRoadmaps(response: JSONObject) {
        val roadmaps = response.array("roadmaps")
        for (i in 0 until roadmaps.length()) {
            val obj = roadmaps.getJSONObject(i)
            val clientId = obj.stringOrNull("client_id") ?: continue
            if (obj.stringOrNull("deleted_at") != null) {
                dao.deleteRoadmap(clientId)
                continue
            }
            dao.putRoadmap(
                Roadmap(
                    id = dao.roadmapByClientId(clientId)?.id ?: 0,
                    clientId = clientId,
                    title = obj.optString("title"),
                    note = obj.stringOrNull("note"),
                    startDate = obj.stringOrNull("start_date")?.take(10) ?: continue,
                    weeklyHours = obj.optString("weekly_hours").toDoubleOrNull() ?: 0.0,
                    speedFactor = obj.optString("speed_factor").toDoubleOrNull() ?: 1.0,
                    levels = obj.optJSONArray("levels")?.toString() ?: "[]",
                    themeStatus = obj.stringOrNull("theme_status"),
                    themeColor = obj.stringOrNull("theme_color"),
                    retiredAt = obj.stringOrNull("retired_at")?.let { parseInstant(it) },
                ),
            )
        }

        // A theme's books, chapters and videos: the website's, simply replaced.
        val themeItems = response.array("themeItems")
        for (i in 0 until themeItems.length()) {
            val obj = themeItems.getJSONObject(i)
            val clientId = obj.stringOrNull("client_id") ?: continue
            if (obj.stringOrNull("deleted_at") != null) {
                dao.deleteThemeItem(clientId)
                continue
            }
            dao.putThemeItem(
                com.mesbesn.anchor.data.ThemeItem(
                    id = dao.themeItemByClientId(clientId)?.id ?: 0,
                    clientId = clientId,
                    roadmapClientId = obj.stringOrNull("roadmap_client_id") ?: continue,
                    kind = obj.optString("kind"),
                    parentClientId = obj.stringOrNull("parent_client_id"),
                    title = obj.optString("title"),
                    author = obj.stringOrNull("author"),
                    url = obj.stringOrNull("url"),
                    minutes = obj.stringOrNull("minutes")?.toDoubleOrNull(),
                    week = if (obj.isNull("week")) null else obj.optInt("week"),
                    levelId = obj.stringOrNull("level_id"),
                    stepClientId = obj.stringOrNull("step_client_id"),
                    position = obj.optInt("position"),
                    doneOn = obj.stringOrNull("done_on")?.take(10),
                ),
            )
        }
        // A new motto, moved dates or a removed plan all change when it next shows.
        if (roadmaps.length() > 0) runCatching { MottoAlarm.scheduleNext(context) }

        val categories = response.array("roadmapCategories")
        for (i in 0 until categories.length()) {
            val obj = categories.getJSONObject(i)
            val clientId = obj.stringOrNull("client_id") ?: continue
            if (obj.stringOrNull("deleted_at") != null) {
                dao.deleteRoadmapCategory(clientId)
                continue
            }
            dao.putRoadmapCategory(
                RoadmapCategory(
                    id = dao.roadmapCategoryByClientId(clientId)?.id ?: 0,
                    clientId = clientId,
                    roadmapClientId = obj.stringOrNull("roadmap_client_id") ?: continue,
                    title = obj.optString("title"),
                    sourceUrl = obj.stringOrNull("source_url"),
                    position = obj.optInt("position"),
                    deadline = obj.stringOrNull("deadline")?.take(10) ?: continue,
                    originalDeadline = obj.stringOrNull("original_deadline")?.take(10) ?: continue,
                ),
            )
        }

        val nodes = response.array("roadmapNodes")
        for (i in 0 until nodes.length()) {
            val obj = nodes.getJSONObject(i)
            val clientId = obj.stringOrNull("client_id") ?: continue
            if (obj.stringOrNull("deleted_at") != null) {
                dao.deleteRoadmapNode(clientId)
                continue
            }
            val existing = dao.roadmapNodeByClientId(clientId)
            val keepLocalState = existing != null && dao.pendingRoadmapNodeActionCount(clientId) > 0
            dao.putRoadmapNode(
                RoadmapNode(
                    id = existing?.id ?: 0,
                    clientId = clientId,
                    roadmapClientId = obj.stringOrNull("roadmap_client_id") ?: continue,
                    categoryClientId = obj.stringOrNull("category_client_id") ?: continue,
                    alsoCategoryClientIds = obj.stringList("also_category_client_ids").joinToString(","),
                    title = obj.optString("title"),
                    sourceUrl = obj.stringOrNull("source_url"),
                    videoCount = obj.optInt("video_count"),
                    baseHours = obj.optString("base_hours").toDoubleOrNull() ?: 0.0,
                    hardship = obj.optString("hardship").toDoubleOrNull() ?: 1.0,
                    estimated = obj.optBoolean("estimated", false),
                    prereqClientIds = obj.stringList("prereq_client_ids").joinToString(","),
                    position = obj.optInt("position"),
                    startedAt = if (keepLocalState) existing!!.startedAt
                    else obj.stringOrNull("started_at")?.let { parseInstant(it) },
                    doneAt = if (keepLocalState) existing!!.doneAt
                    else obj.stringOrNull("done_at")?.let { parseInstant(it) },
                    doneOn = if (keepLocalState) existing!!.doneOn
                    else obj.stringOrNull("done_on")?.take(10),
                ),
            )
        }

        // Sessions are the phone's own, coming back. A local copy that has
        // changed since it was sent is newer than anything the server holds.
        val sessions = response.array("roadmapTimerSessions")
        for (i in 0 until sessions.length()) {
            val obj = sessions.getJSONObject(i)
            val clientId = obj.stringOrNull("client_id") ?: continue
            val existing = dao.roadmapTimerSessionByClientId(clientId)
            if (existing?.dirty == true) continue
            dao.putRoadmapTimerSession(
                RoadmapTimerSession(
                    id = existing?.id ?: 0,
                    clientId = clientId,
                    nodeClientId = obj.stringOrNull("node_client_id") ?: continue,
                    startedAt = parseInstant(obj.optString("started_at")),
                    endedAt = obj.stringOrNull("ended_at")?.let { parseInstant(it) },
                    autoPaused = obj.optBoolean("auto_paused", false),
                    confirmedAt = existing?.confirmedAt,
                    promptedAt = existing?.promptedAt,
                    deleted = obj.stringOrNull("deleted_at") != null,
                    dirty = false,
                ),
            )
        }
    }

    // ---- serialisation -----------------------------------------------------

    private fun RoadmapTimerSession.toJson() = JSONObject().apply {
        put("clientId", clientId)
        put("nodeClientId", nodeClientId)
        put("startedAt", Instant.ofEpochMilli(startedAt).toString())
        put("endedAt", endedAt?.let { Instant.ofEpochMilli(it).toString() } ?: JSONObject.NULL)
        put("autoPaused", autoPaused)
        put("deleted", deleted)
    }

    private fun RoadmapNodeAction.toJson() = JSONObject().apply {
        put("nodeClientId", nodeClientId)
        put("action", action)
        put("actedAt", Instant.ofEpochMilli(actedAt).toString())
        put("localDate", localDate)
    }

    private fun JSONObject.stringList(key: String): List<String> {
        val array = optJSONArray(key) ?: return emptyList()
        return (0 until array.length()).mapNotNull { array.optString(it).takeIf { s -> s.isNotBlank() } }
    }

    private suspend fun ensureSyncId(entry: Entry): Entry {
        if (entry.syncId != null) return entry
        val updated = entry.copy(syncId = UUID.randomUUID().toString())
        dao.update(updated)
        return updated
    }

    private suspend fun ensureSyncId(review: Review): Review {
        if (review.syncId != null) return review
        val updated = review.copy(syncId = UUID.randomUUID().toString())
        dao.update(updated)
        return updated
    }

    private fun Entry.toJson() = JSONObject().apply {
        put("clientId", syncId)
        put("lesson", lesson)
        put("quote", quote)
        put("author", quoteAuthor)
        put("happened", whatHappened)
        put("felt", whatIFelt)
        put("origin", "phone")
        put("createdAt", Instant.ofEpochMilli(createdAt).toString())
        // Retirement used to stay on the phone, so the website believed every
        // lesson was still in circulation however far it had actually gone.
        put("retired", retired)
        put("retiredAt", retiredAt?.let { Instant.ofEpochMilli(it).toString() })
        put("retirementNote", retirementNote)
    }

    private suspend fun Review.toJson() = JSONObject().apply {
        put("clientId", syncId)
        put("entryClientId", entrySyncId(entryId))
        put("appearanceIndex", appearanceIndex)
        put("rating", rating)
        put("origin", "phone")
        put("createdAt", Instant.ofEpochMilli(ratedAt).toString())
    }

    private fun Habit.toJson() = JSONObject().apply {
        put("clientId", syncId)
        put("entryClientId", entrySyncId)
        put("createdAt", Instant.ofEpochMilli(createdAt).toString())
        put("archivedAt", archivedAt?.let { Instant.ofEpochMilli(it).toString() })
        if (position != null) put("position", position)
        put("positionUpdatedAt", positionUpdatedAt?.let { Instant.ofEpochMilli(it).toString() })
    }

    private fun HabitVersion.toJson() = JSONObject().apply {
        put("clientId", syncId)
        put("habitClientId", habitSyncId)
        put("major", major)
        put("minor", minor)
        put("patch", patch)
        put("title", title)
        put("note", note)
        put("atTime", atTime)
        put("createdAt", Instant.ofEpochMilli(createdAt).toString())
        if (goalDaily != null) {
            put("goalDaily", goalDaily)
            put("goalUnit", goalUnit)
            put("goalTotal", goalTotal ?: JSONObject.NULL)
            put("goalBase", goalBase)
            put("goalStartedOn", goalStartedOn)
            put("goalPlanFrom", goalPlanFrom)
            put("goalDoneOn", goalDoneOn ?: JSONObject.NULL)
        }
    }

    private fun MoneyEntry.toJson() = JSONObject().apply {
        put("clientId", syncId)
        put("amountMinor", amountMinor)
        put("income", income)
        put("category", category)
        put("account", account)
        put("toAccount", toAccount)
        put("note", note)
        put("localDate", localDate)
        put("createdAt", Instant.ofEpochMilli(createdAt).toString())
        put("updatedAt", Instant.ofEpochMilli(updatedAt).toString())
        put("deletedAt", deletedAt?.let { Instant.ofEpochMilli(it).toString() })
    }

    private fun Subscription.toJson() = JSONObject().apply {
        put("clientId", syncId)
        put("name", name)
        put("amountMinor", amountMinor)
        put("interval", interval)
        put("startDate", startDate)
        put("account", account)
        put("endedAt", endedAt?.let { Instant.ofEpochMilli(it).toString() })
        put("updatedAt", Instant.ofEpochMilli(updatedAt).toString())
        put("deletedAt", deletedAt?.let { Instant.ofEpochMilli(it).toString() })
    }

    private fun CalendarSlot.toJson() = JSONObject().apply {
        put("clientId", syncId)
        put("localDate", localDate)
        put("hour", hour ?: JSONObject.NULL)
        put("plan", plan)
        put("actual", actual)
        put("done", done)
        put("updatedAt", Instant.ofEpochMilli(updatedAt).toString())
    }

    private fun Account.toJson() = JSONObject().apply {
        put("clientId", syncId)
        put("name", name)
        put("kind", kind)
        put("openingMinor", openingMinor)
        put("cashbackPercent", cashbackPercent)
        put("color", color ?: JSONObject.NULL)
        put("updatedAt", Instant.ofEpochMilli(updatedAt).toString())
        put("deletedAt", deletedAt?.let { Instant.ofEpochMilli(it).toString() })
    }

    private fun HabitCompletion.toJson() = JSONObject().apply {
        put("clientId", syncId)
        put("habitClientId", habitSyncId)
        put("versionClientId", versionSyncId)
        put("localDate", localDate)
        put("createdAt", Instant.ofEpochMilli(createdAt).toString())
        put("deletedAt", deletedAt?.let { Instant.ofEpochMilli(it).toString() })
        put("amount", amount ?: JSONObject.NULL)
    }

    private suspend fun entrySyncId(entryId: Long): String? = dao.entry(entryId)?.syncId

    private fun parseInstant(text: String?): Long =
        text?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() }
            ?: text?.let {
                // Postgres timestamps come back without the trailing Z in some
                // driver versions; treating them as UTC is right either way.
                runCatching { Instant.parse(it.replace(" ", "T") + "Z").toEpochMilli() }.getOrNull()
            }
            ?: System.currentTimeMillis()

    private fun JSONObject.stringOrNull(key: String): String? =
        if (!has(key) || isNull(key)) null else optString(key).takeIf { it.isNotBlank() }

    /** Integers arrive as numbers or, from bigint columns, strings. */
    private fun JSONObject.intOrNull(key: String): Int? =
        if (!has(key) || isNull(key)) null else optString(key).toIntOrNull()

    private fun JSONObject.array(key: String): JSONArray = optJSONArray(key) ?: JSONArray()

    private fun JSONObject.cursors(): SyncSettings.Cursors {
        val c = optJSONObject("cursors") ?: return SyncSettings.Cursors()
        return SyncSettings.Cursors(
            entries = c.optLong("entriesSeq"),
            reviews = c.optLong("reviewsSeq"),
            habits = c.optLong("habitsSeq"),
            habitVersions = c.optLong("habitVersionsSeq"),
            habitCompletions = c.optLong("habitCompletionsSeq"),
            projects = c.optLong("projectsSeq"),
            workGoals = c.optLong("workGoalsSeq"),
            workNotes = c.optLong("workNotesSeq"),
            roadmaps = c.optLong("roadmapsSeq"),
            roadmapCategories = c.optLong("roadmapCategoriesSeq"),
            roadmapNodes = c.optLong("roadmapNodesSeq"),
            roadmapTimerSessions = c.optLong("roadmapTimerSessionsSeq"),
            themeItems = c.optLong("themeItemsSeq"),
            people = c.optLong("peopleSeq"),
            personNotes = c.optLong("personNotesSeq"),
            moneyEntries = c.optLong("moneyEntriesSeq"),
            moneySubscriptions = c.optLong("moneySubscriptionsSeq"),
            moneyAccounts = c.optLong("moneyAccountsSeq"),
            calendarSlots = c.optLong("calendarSlotsSeq"),
        )
    }

    companion object {
        private const val TAG = "SyncManager"

        @Volatile
        private var instance: SyncManager? = null

        fun get(context: Context): SyncManager =
            instance ?: synchronized(this) {
                instance ?: SyncManager(context.applicationContext).also { instance = it }
            }
    }
}

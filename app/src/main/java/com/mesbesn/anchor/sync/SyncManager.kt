package com.mesbesn.anchor.sync

import android.content.Context
import android.util.Log
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.data.Entry
import com.mesbesn.anchor.data.Review
import com.mesbesn.anchor.review.ReviewEngine
import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject

/**
 * Best-effort sync with the optional companion website. Entries and reviews
 * are immutable once written, so this never has to resolve a conflict — it
 * only ever appends: push whatever the phone has that the server doesn't
 * (tracked by a local-id watermark), and pull whatever the server has that
 * the phone doesn't (entries written on the website).
 *
 * Nothing here blocks the UI or the review queue: every call is fire-and-
 * forget on its own scope, and any failure (no network, bad passcode, server
 * down) is swallowed — the next opportunistic sync will catch up.
 */
class SyncManager private constructor(private val context: Context) {

    private val dao = AnchorDatabase.get(context).dao()
    private val settings = SyncSettings(context)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val lock = Mutex()

    /** Push local changes, then pull remote ones. Safe to call often; no-ops if unconfigured. */
    fun syncNowAsync() {
        scope.launch {
            runCatching { syncNow() }.onFailure { Log.w(TAG, "sync failed", it) }
        }
    }

    /** Fired when the queue promotes a new entry, so the same reminder shows up as a web push. */
    fun notifyDueAsync(writtenOn: String) {
        scope.launch {
            runCatching {
                val config = settings.snapshot()
                if (config.isUsable) SyncApi(config.serverUrl, config.passcode).notifyDue(writtenOn)
            }.onFailure { Log.w(TAG, "notifyDue failed", it) }
        }
    }

    private suspend fun syncNow() = lock.withLock {
        val config = settings.snapshot()
        if (!config.isUsable) return@withLock
        val api = SyncApi(config.serverUrl, config.passcode)
        push(api, config)
        pull(api, config)
    }

    private suspend fun push(api: SyncApi, config: SyncSettings.Config) {
        val entries = dao.entriesAfter(config.lastPushedEntryId).map { ensureSyncId(it) }
        val reviews = dao.reviewsAfter(config.lastPushedReviewId).map { ensureSyncId(it) }
        if (entries.isEmpty() && reviews.isEmpty()) return

        val ok = api.push(entries.map { it.toJson() }, reviews.map { it.toJson() })
        if (ok) {
            settings.recordPush(
                entryWatermark = entries.maxOfOrNull { it.id },
                reviewWatermark = reviews.maxOfOrNull { it.id },
            )
        }
    }

    private suspend fun pull(api: SyncApi, config: SyncSettings.Config) {
        val response = api.pull(config.lastPulledAt) ?: return
        val engine = ReviewEngine.get(context)

        val remoteEntries = response.optJSONArray("entries") ?: org.json.JSONArray()
        for (i in 0 until remoteEntries.length()) {
            val obj = remoteEntries.getJSONObject(i)
            val syncId = obj.optStringOrNull("client_id") ?: continue
            if (dao.entryBySyncId(syncId) != null) continue
            engine.addSyncedEntry(
                syncId = syncId,
                lesson = obj.optString("lesson"),
                quote = obj.optString("quote"),
                author = obj.optStringOrNull("author"),
                happened = obj.optStringOrNull("happened"),
                felt = obj.optStringOrNull("felt"),
                createdAt = parseInstant(obj.optString("created_at")),
            )
        }

        val syncedAt = response.optStringOrNull("syncedAt")
        if (syncedAt != null) settings.recordPull(syncedAt)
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
        put("createdAt", Instant.ofEpochMilli(createdAt).toString())
    }

    private suspend fun Review.toJson() = JSONObject().apply {
        put("clientId", syncId)
        // The pulled-in entry's syncId, if this review is for one; entries
        // created locally always have a syncId by the time we push, since
        // ensureSyncId ran on them in this same push pass or an earlier one.
        put("entryClientId", entrySyncId(entryId))
        put("appearanceIndex", appearanceIndex)
        put("rating", rating)
        put("createdAt", Instant.ofEpochMilli(ratedAt).toString())
    }

    private suspend fun entrySyncId(entryId: Long): String? = dao.entry(entryId)?.syncId

    private fun parseInstant(text: String?): Long =
        text?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() }
            ?: System.currentTimeMillis()

    private fun JSONObject.optStringOrNull(key: String): String? =
        if (!has(key) || isNull(key)) null else optString(key).takeIf { it.isNotBlank() }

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

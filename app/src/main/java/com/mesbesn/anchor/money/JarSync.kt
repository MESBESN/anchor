package com.mesbesn.anchor.money

import android.content.Context
import android.util.Log
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.data.JarGoal
import com.mesbesn.anchor.data.JarWeekLimit
import com.mesbesn.anchor.notify.Notifier
import com.mesbesn.anchor.settings.AppSettings
import com.mesbesn.anchor.sync.SyncApi
import java.io.File
import java.time.Instant
import kotlinx.coroutines.flow.first
import org.json.JSONArray
import org.json.JSONObject

/**
 * The Jar, shared with the website. Runs at the end of every sync.
 *
 * A handful of rows, so it is one round trip with no cursors: photos this
 * phone has not uploaded go up first, then every goal and closed week it
 * changed, and the reply is the whole Jar. Goals settle by the newer edit,
 * like money. A week's limit is the first one written anywhere, and the start
 * day the earliest.
 *
 * The one thing only the server knows is the shop's price (its watcher reads
 * each goal's link nightly). When a pulled price is lower than the one this
 * phone knew, that is a price drop, and it says so.
 */
class JarSync(private val context: Context, private val api: SyncApi) {

    private val dao = AnchorDatabase.get(context).dao()
    private val settings = AppSettings(context)

    suspend fun run() {
        uploadPhotos()
        val goals = dao.dirtyJarGoals()
        val weeks = dao.dirtyJarWeeks()
        val body = JSONObject()
            .put("goals", JSONArray(goals.map { it.toJson() }))
            .put("weeks", JSONArray(weeks.map { JSONObject().put("weekStart", it.weekStart).put("limitMinor", it.limitMinor) }))
            .put("start", settings.jarStart.first() ?: JSONObject.NULL)
        val reply = api.jarSync(body)
        goals.forEach { dao.markJarGoalSynced(it.id, it.updatedAt) }
        apply(reply)
    }

    /** A goal's photo goes up once; the goal then carries its address. */
    private suspend fun uploadPhotos() {
        dao.dirtyJarGoals().filter { it.photoUrl == null && it.photoPath != null && it.deletedAt == null }.forEach { goal ->
            val file = File(goal.photoPath!!)
            if (!file.exists()) return@forEach
            runCatching { api.uploadJarPhoto(file) }
                .onSuccess { dao.setJarPhotoUrl(goal.id, it) }
                .onFailure { Log.w(TAG, "photo upload failed; the goal goes up without it", it) }
        }
    }

    private suspend fun apply(reply: JSONObject) {
        reply.optString("start").takeIf { it.matches(DAY) }?.let { settings.applyRemoteJarStart(it) }

        val limits = reply.optJSONObject("weeks")
        if (limits != null) {
            val known = dao.jarWeeksNow().associateBy { it.weekStart }
            limits.keys().forEach { week ->
                val limit = limits.optLong(week)
                if (week in known) dao.applyJarWeek(week, limit)
                else dao.insertJarWeek(JarWeekLimit(weekStart = week, limitMinor = limit, dirty = false))
            }
        }

        val goals = reply.optJSONArray("goals") ?: return
        for (i in 0 until goals.length()) {
            val obj = goals.getJSONObject(i)
            val syncId = obj.str("client_id") ?: continue
            val existing = dao.jarGoalBySyncId(syncId)
            val updatedAt = instant(obj.str("updated_at")) ?: continue
            val remotePrice = obj.long("current_price_minor")
            val photoUrl = obj.str("photo_url")

            if (existing == null || remoteWins(existing.updatedAt, updatedAt)) {
                if (existing == null && obj.str("deleted_at") != null) continue
                val row = JarGoal(
                    id = existing?.id ?: 0,
                    slot = obj.optInt("slot"),
                    name = obj.optString("name"),
                    priceMinor = obj.optLong("price_minor"),
                    link = obj.str("link"),
                    photoPath = localPhoto(syncId, photoUrl, existing),
                    photoUrl = photoUrl,
                    createdAt = instant(obj.str("created_at")) ?: updatedAt,
                    currentPriceMinor = remotePrice,
                    claimedAt = instant(obj.str("claimed_at")),
                    claimedPriceMinor = obj.long("claimed_price_minor"),
                    retiredAt = instant(obj.str("retired_at")),
                    syncId = syncId,
                    updatedAt = updatedAt,
                    deletedAt = instant(obj.str("deleted_at")),
                    dirty = false,
                )
                dao.upsert(row)
                if (existing != null) announceDrop(existing, row)
            } else if (existing.priceMinor == obj.optLong("price_minor") && existing.currentPriceMinor != remotePrice) {
                // This phone's edit is newer, but the price watched is still for what it says.
                dao.setJarCurrentPrice(existing.id, remotePrice)
                announceDrop(existing, existing.copy(currentPriceMinor = remotePrice))
            }
        }
    }

    /**
     * The photo file for a goal: the one already here when it is the same
     * photo, else the server's, downloaded. A failed download keeps the old
     * file and tries again next sync.
     */
    private suspend fun localPhoto(syncId: String, url: String?, existing: JarGoal?): String? {
        val current = existing?.photoPath?.takeIf { File(it).exists() }
        if (url == null || (current != null && existing?.photoUrl == url)) return current
        // Ours, uploaded and not yet confirmed back: same photo, keep the file.
        if (current != null && existing?.photoUrl == null && existing?.dirty == true) return current
        val dir = File(context.filesDir, "jar").apply { mkdirs() }
        val file = File(dir, "$syncId-${url.hashCode().toUInt()}.jpg")
        if (!file.exists() && !api.download(url, file)) return current
        if (current != null && current != file.absolutePath) File(current).delete()
        return file.absolutePath
    }

    private fun announceDrop(before: JarGoal, after: JarGoal) {
        if (after.isClaimed || after.retiredAt != null || after.deletedAt != null) return
        val now = after.currentPriceMinor ?: return
        val was = before.currentPriceMinor ?: before.priceMinor
        if (now >= was) return
        val percent = Math.round((was - now) * 100.0 / was).coerceAtLeast(1)
        Notifier.priceDrop(
            context,
            after.syncId,
            title = "${after.name} is $percent% cheaper",
            text = "${formatMoney(was)} → ${formatMoney(now)}. Your goal ${after.slot} just got closer.",
        )
    }

    private fun JarGoal.toJson() = JSONObject().apply {
        put("clientId", syncId)
        put("slot", slot)
        put("name", name)
        put("priceMinor", priceMinor)
        put("link", link ?: JSONObject.NULL)
        put("photoUrl", photoUrl ?: JSONObject.NULL)
        put("createdAt", iso(createdAt))
        put("claimedAt", claimedAt?.let(::iso) ?: JSONObject.NULL)
        put("claimedPriceMinor", claimedPriceMinor ?: JSONObject.NULL)
        put("retiredAt", retiredAt?.let(::iso) ?: JSONObject.NULL)
        put("updatedAt", iso(updatedAt))
        put("deletedAt", deletedAt?.let(::iso) ?: JSONObject.NULL)
    }

    companion object {
        private const val TAG = "JarSync"
        private val DAY = Regex("""\d{4}-\d{2}-\d{2}""")

        private fun iso(ms: Long) = Instant.ofEpochMilli(ms).toString()
        private fun instant(s: String?): Long? = s?.let {
            runCatching { Instant.parse(it).toEpochMilli() }.getOrNull()
                ?: runCatching { Instant.parse(it.replace(" ", "T") + "Z").toEpochMilli() }.getOrNull()
        }
        private fun JSONObject.str(key: String): String? = if (isNull(key)) null else optString(key).takeIf { it.isNotEmpty() }

        // bigint arrives as a number or a string, depending on the driver.
        private fun JSONObject.long(key: String): Long? = if (isNull(key) || !has(key)) null else optString(key).toLongOrNull()
    }
}

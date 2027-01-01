package com.mesbesn.anchor.habits

import android.content.Context
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.data.Routine
import com.mesbesn.anchor.data.RoutineCheck
import com.mesbesn.anchor.data.RoutineItem
import com.mesbesn.anchor.sync.SyncApi
import java.time.Instant
import java.time.ZoneId
import org.json.JSONArray
import org.json.JSONObject

/**
 * Routines, shared with the website. Runs at the end of every sync.
 *
 * Dirty rows go up; the reply is everything past this phone's three cursors
 * (the server bumps seq on every write), tombstones included. Routines and
 * lines settle by the newer edit. A check is matched on (target, day), not on
 * its own id, so a step ticked on both sides stays one record.
 */
class RoutineSync(context: Context, private val api: SyncApi) {

    private val dao = AnchorDatabase.get(context).routineDao()
    private val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    suspend fun run() {
        val routines = dao.dirtyRoutines()
        val items = dao.dirtyItems()
        val checks = dao.dirtyChecks()
        var first = true
        // A few pages at most; the rest comes on the next sync.
        for (round in 0 until 5) {
            val body = JSONObject()
                .put("routines", JSONArray(if (first) routines.map { it.toJson() } else emptyList()))
                .put("items", JSONArray(if (first) items.map { it.toJson() } else emptyList()))
                .put("checks", JSONArray(if (first) checks.map { it.toJson() } else emptyList()))
                .put(
                    "cursors",
                    JSONObject()
                        .put("routines", prefs.getLong(K_ROUTINES, 0))
                        .put("items", prefs.getLong(K_ITEMS, 0))
                        .put("checks", prefs.getLong(K_CHECKS, 0)),
                )
            val reply = api.routinesSync(body)
            if (first) {
                routines.forEach { dao.markRoutineSynced(it.id, it.updatedAt) }
                items.forEach { dao.markItemSynced(it.id, it.updatedAt) }
                checks.forEach { dao.markCheckSynced(it.id, it.updatedAt) }
                first = false
            }
            apply(reply)
            if (!reply.optBoolean("more")) break
        }
    }

    private suspend fun apply(reply: JSONObject) {
        var maxRoutine = prefs.getLong(K_ROUTINES, 0)
        var maxItem = prefs.getLong(K_ITEMS, 0)
        var maxCheck = prefs.getLong(K_CHECKS, 0)

        reply.optJSONArray("routines")?.let { arr ->
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                maxRoutine = maxOf(maxRoutine, o.optLong("seq"))
                val syncId = o.str("client_id") ?: continue
                val updatedAt = instant(o.str("updated_at")) ?: continue
                val deletedAt = instant(o.str("deleted_at"))
                val existing = dao.routine(syncId)
                if (existing == null && deletedAt != null) continue
                if (existing != null && updatedAt <= existing.updatedAt) continue
                val row = Routine(
                    id = existing?.id ?: 0,
                    syncId = syncId,
                    name = o.optString("name"),
                    timeOfDay = RoutineTime.of(o.str("time_of_day")).wire,
                    remindAt = o.str("remind_at")?.takeIf(::isValidTime),
                    position = o.optInt("position"),
                    archivedAt = instant(o.str("archived_at")),
                    createdAt = instant(o.str("created_at")) ?: updatedAt,
                    updatedAt = updatedAt,
                    deletedAt = deletedAt,
                    dirty = false,
                )
                if (existing == null) dao.insert(row) else dao.update(row)
            }
        }

        reply.optJSONArray("items")?.let { arr ->
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                maxItem = maxOf(maxItem, o.optLong("seq"))
                val syncId = o.str("client_id") ?: continue
                val routineSyncId = o.str("routine_client_id") ?: continue
                val kind = RoutineItemKind.of(o.str("kind")) ?: continue
                val updatedAt = instant(o.str("updated_at")) ?: continue
                val deletedAt = instant(o.str("deleted_at"))
                val existing = dao.item(syncId)
                if (existing == null && deletedAt != null) continue
                if (existing != null && updatedAt <= existing.updatedAt) continue
                val row = RoutineItem(
                    id = existing?.id ?: 0,
                    syncId = syncId,
                    routineSyncId = routineSyncId,
                    position = o.optInt("position"),
                    kind = kind.wire,
                    title = o.str("title"),
                    habitSyncId = o.str("habit_client_id"),
                    childRoutineSyncId = o.str("child_routine_client_id"),
                    createdAt = instant(o.str("created_at")) ?: updatedAt,
                    updatedAt = updatedAt,
                    deletedAt = deletedAt,
                    dirty = false,
                )
                if (existing == null) dao.insert(row) else dao.update(row)
            }
        }

        reply.optJSONArray("checks")?.let { arr ->
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                maxCheck = maxOf(maxCheck, o.optLong("seq"))
                val target = o.str("target_client_id") ?: continue
                val date = o.str("local_date")?.take(10) ?: continue
                val updatedAt = instant(o.str("updated_at")) ?: continue
                val deletedAt = instant(o.str("deleted_at"))
                val existing = dao.check(target, date)
                if (existing == null) {
                    if (deletedAt != null) continue
                    dao.insert(
                        RoutineCheck(
                            syncId = o.str("client_id") ?: continue,
                            targetSyncId = target,
                            kind = if (o.str("kind") == "routine") "routine" else "step",
                            localDate = date,
                            createdAt = instant(o.str("created_at")) ?: updatedAt,
                            updatedAt = updatedAt,
                            dirty = false,
                        ),
                    )
                } else if (updatedAt > existing.updatedAt) {
                    dao.update(existing.copy(deletedAt = deletedAt, updatedAt = updatedAt, dirty = false))
                }
            }
        }

        prefs.edit().putLong(K_ROUTINES, maxRoutine).putLong(K_ITEMS, maxItem).putLong(K_CHECKS, maxCheck).apply()
    }

    private fun Routine.toJson() = JSONObject().apply {
        put("clientId", syncId)
        put("name", name)
        put("timeOfDay", timeOfDay)
        put("remindAt", remindAt ?: JSONObject.NULL)
        put("position", position)
        put("archivedAt", archivedAt?.let(::iso) ?: JSONObject.NULL)
        put("createdAt", iso(createdAt))
        put("updatedAt", iso(updatedAt))
        put("deletedAt", deletedAt?.let(::iso) ?: JSONObject.NULL)
        // Where this phone reads the clock, so the website's reminder rings at the same hour.
        put("tz", ZoneId.systemDefault().id)
    }

    private fun RoutineItem.toJson() = JSONObject().apply {
        put("clientId", syncId)
        put("routineClientId", routineSyncId)
        put("position", position)
        put("kind", kind)
        put("title", title ?: JSONObject.NULL)
        put("habitClientId", habitSyncId ?: JSONObject.NULL)
        put("childRoutineClientId", childRoutineSyncId ?: JSONObject.NULL)
        put("createdAt", iso(createdAt))
        put("updatedAt", iso(updatedAt))
        put("deletedAt", deletedAt?.let(::iso) ?: JSONObject.NULL)
    }

    private fun RoutineCheck.toJson() = JSONObject().apply {
        put("clientId", syncId)
        put("targetClientId", targetSyncId)
        put("kind", kind)
        put("localDate", localDate)
        put("createdAt", iso(createdAt))
        put("updatedAt", iso(updatedAt))
        put("deletedAt", deletedAt?.let(::iso) ?: JSONObject.NULL)
    }

    companion object {
        private const val PREFS = "routine_sync"
        private const val K_ROUTINES = "routines_seq"
        private const val K_ITEMS = "items_seq"
        private const val K_CHECKS = "checks_seq"

        /**
         * Forgets this phone's routine cursors, with the rest of the sync
         * positions (see AccountDeletion): the next account to sign in must
         * start from seq 0, or it would never receive its older routines.
         */
        fun forgetCursors(context: Context) {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply()
        }

        private fun iso(ms: Long) = Instant.ofEpochMilli(ms).toString()
        private fun instant(s: String?): Long? = s?.let {
            runCatching { Instant.parse(it).toEpochMilli() }.getOrNull()
                ?: runCatching { Instant.parse(it.replace(" ", "T") + "Z").toEpochMilli() }.getOrNull()
        }
        private fun JSONObject.str(key: String): String? = if (isNull(key)) null else optString(key).takeIf { it.isNotEmpty() }
    }
}

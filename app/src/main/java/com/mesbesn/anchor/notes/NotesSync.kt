package com.mesbesn.anchor.notes

import android.content.Context
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.data.ThoughtNote
import com.mesbesn.anchor.money.remoteWins
import com.mesbesn.anchor.sync.SyncApi
import java.time.Instant
import org.json.JSONArray
import org.json.JSONObject

/**
 * Two-way sync for personal notes, mirroring JarSync: dirty notes go up and the
 * server returns the full set (with tombstones and AI analyses), settling edits
 * by last-write-wins.
 */
class NotesSync(context: Context, private val api: SyncApi) {

    private val dao = AnchorDatabase.get(context).dao()

    suspend fun run() {
        val dirty = dao.dirtyThoughtNotes()
        val body = JSONObject().put("notes", JSONArray(dirty.map { it.toSyncJson() }))
        val reply = api.notesSync(body)
        dirty.forEach { dao.markThoughtNoteSynced(it.id, it.updatedAt) }
        apply(reply)
    }

    private suspend fun apply(reply: JSONObject) {
        val notes = reply.optJSONArray("notes") ?: return
        for (i in 0 until notes.length()) {
            val obj = notes.optJSONObject(i) ?: continue
            val syncId = obj.str("client_id") ?: continue
            val updatedAt = instant(obj.str("updated_at")) ?: continue
            val createdAt = instant(obj.str("created_at")) ?: updatedAt
            val deletedAt = instant(obj.str("deleted_at"))
            val remoteField = obj.optString("field", "")
            val remoteTitle = obj.optString("title", "")
            val remoteBody = obj.optString("body", "")
            val remoteAnalysis = if (obj.isNull("analysis")) null else obj.optJSONObject("analysis")?.toString()
            val remoteHash = obj.str("analyzed_body_hash")

            val existing = dao.thoughtNoteBySyncId(syncId)
            if (existing == null || remoteWins(existing.updatedAt, updatedAt)) {
                if (existing == null && deletedAt != null) continue
                val row = ThoughtNote(
                    id = existing?.id ?: 0,
                    syncId = syncId,
                    field = remoteField,
                    title = remoteTitle,
                    body = remoteBody,
                    analysisJson = remoteAnalysis,
                    analyzedBodyHash = remoteHash,
                    createdAt = createdAt,
                    updatedAt = updatedAt,
                    deletedAt = deletedAt,
                    dirty = false,
                )
                dao.upsert(row)
            } else if (
                remoteAnalysis != null &&
                remoteHash != null &&
                remoteHash == noteContentHash(existing.field, existing.body) &&
                existing.analysisJson != remoteAnalysis
            ) {
                dao.upsert(
                    existing.copy(
                        analysisJson = remoteAnalysis,
                        analyzedBodyHash = remoteHash,
                    ),
                )
            }
        }
    }

    private fun ThoughtNote.toSyncJson() = JSONObject().apply {
        put("clientId", syncId)
        put("field", field)
        put("title", title)
        put("body", body)
        put("createdAt", iso(createdAt))
        put("updatedAt", iso(updatedAt))
        put("deletedAt", deletedAt?.let(::iso) ?: JSONObject.NULL)
    }

    companion object {
        private fun iso(ms: Long) = Instant.ofEpochMilli(ms).toString()

        private fun instant(s: String?): Long? = s?.let {
            runCatching { Instant.parse(it).toEpochMilli() }.getOrNull()
                ?: runCatching { Instant.parse(it.replace(" ", "T") + "Z").toEpochMilli() }.getOrNull()
        }

        private fun JSONObject.str(key: String): String? =
            if (isNull(key)) null else optString(key).takeIf { it.isNotEmpty() }
    }
}

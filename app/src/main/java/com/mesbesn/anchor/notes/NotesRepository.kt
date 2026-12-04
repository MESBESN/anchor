package com.mesbesn.anchor.notes

import android.content.Context
import com.mesbesn.anchor.auth.AuthSettings
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.data.ThoughtNote
import com.mesbesn.anchor.sync.SyncApi
import com.mesbesn.anchor.sync.SyncApiException
import com.mesbesn.anchor.sync.SyncManager
import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.flow.Flow

class NotesRepository private constructor(private val context: Context) {

    private val dao = AnchorDatabase.get(context).dao()
    private val authSettings = AuthSettings(context)

    val notes: Flow<List<ThoughtNote>> = dao.liveThoughtNotes()

    suspend fun save(
        syncId: String?,
        field: String,
        title: String,
        body: String,
    ): String {
        val now = System.currentTimeMillis()
        val id = syncId?.takeIf { it.isNotBlank() } ?: UUID.randomUUID().toString()
        val existing = dao.thoughtNoteBySyncId(id)
        val row = ThoughtNote(
            id = existing?.id ?: 0,
            syncId = id,
            field = field.trim(),
            title = title.trim(),
            body = body,
            analysisJson = existing?.analysisJson,
            analyzedBodyHash = existing?.analyzedBodyHash,
            createdAt = existing?.createdAt ?: now,
            updatedAt = now,
            deletedAt = null,
            dirty = true,
        )
        dao.upsert(row)
        SyncManager.get(context).syncNowAsync()
        return id
    }

    suspend fun delete(syncId: String) {
        dao.softDeleteThoughtNote(syncId, System.currentTimeMillis())
        SyncManager.get(context).syncNowAsync()
    }

    /**
     * Persists the note locally, asks the server's free AI backend for
     * perspectives + YouTube topics, and stores the returned analysis in Room.
     */
    suspend fun analyze(
        syncId: String?,
        field: String,
        title: String,
        body: String,
    ): Result<String> {
        val id = save(syncId, field, title, body)
        val saved = dao.thoughtNoteBySyncId(id)
            ?: return Result.failure(IllegalStateException("Could not save note locally."))

        val auth = authSettings.snapshot()
        if (!auth.isUsable) {
            return Result.failure(IllegalStateException("Sign in from Profile to run AI analysis."))
        }

        return try {
            val reply = SyncApi(auth.serverUrl, auth.token).analyzeNote(
                clientId = saved.syncId,
                field = saved.field,
                title = saved.title,
                body = saved.body,
                createdAt = Instant.ofEpochMilli(saved.createdAt).toString(),
                updatedAt = Instant.ofEpochMilli(saved.updatedAt).toString(),
            )
            val noteObj = reply.optJSONObject("note")
            val analysisObj = reply.optJSONObject("analysis")
                ?: noteObj?.optJSONObject("analysis")
                ?: return Result.failure(IllegalStateException("AI returned an empty analysis."))
            val analysisJson = analysisObj.toString()
            val hash = noteObj?.optString("analyzed_body_hash")?.takeIf { it.isNotBlank() }
                ?: noteContentHash(saved.field, saved.body)
            val remoteUpdated = noteObj?.optString("updated_at")?.let {
                runCatching { Instant.parse(it).toEpochMilli() }.getOrNull()
            } ?: System.currentTimeMillis()
            dao.setThoughtNoteAnalysis(saved.syncId, analysisJson, hash, remoteUpdated)
            Result.success(saved.syncId)
        } catch (e: SyncApiException) {
            Result.failure(e)
        } catch (e: Exception) {
            Result.failure(IllegalStateException(e.message ?: "Could not analyze note right now."))
        }
    }

    companion object {
        @Volatile
        private var instance: NotesRepository? = null

        fun get(context: Context): NotesRepository =
            instance ?: synchronized(this) {
                instance ?: NotesRepository(context.applicationContext).also { instance = it }
            }
    }
}

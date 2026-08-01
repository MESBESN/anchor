package com.mesbesn.anchor.sync

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map

private val Context.syncDataStore by preferencesDataStore("anchor_sync")

/**
 * Website sync is entirely optional and off by default: the app works fully
 * offline until both a server URL and passcode are filled in on the Profile
 * screen. Nothing here is required for local use.
 */
class SyncSettings(private val context: Context) {

    private object Keys {
        val SERVER_URL = stringPreferencesKey("server_url")
        val PASSCODE = stringPreferencesKey("passcode")
        val LAST_PUSHED_ENTRY_ID = longPreferencesKey("last_pushed_entry_id")
        val LAST_PUSHED_REVIEW_ID = longPreferencesKey("last_pushed_review_id")
        val LAST_PULLED_AT = stringPreferencesKey("last_pulled_at")
    }

    val serverUrl: Flow<String> =
        context.syncDataStore.data.map { it[Keys.SERVER_URL]?.trimEnd('/') ?: "" }
    val passcode: Flow<String> = context.syncDataStore.data.map { it[Keys.PASSCODE] ?: "" }

    val isConfigured: Flow<Boolean> =
        context.syncDataStore.data.map {
            !it[Keys.SERVER_URL].isNullOrBlank() && !it[Keys.PASSCODE].isNullOrBlank()
        }

    suspend fun snapshot(): Config {
        val prefs = context.syncDataStore.data.first()
        return Config(
            serverUrl = prefs[Keys.SERVER_URL]?.trimEnd('/') ?: "",
            passcode = prefs[Keys.PASSCODE] ?: "",
            lastPushedEntryId = prefs[Keys.LAST_PUSHED_ENTRY_ID] ?: 0L,
            lastPushedReviewId = prefs[Keys.LAST_PUSHED_REVIEW_ID] ?: 0L,
            lastPulledAt = prefs[Keys.LAST_PULLED_AT] ?: "1970-01-01T00:00:00.000Z",
        )
    }

    suspend fun setServer(url: String, passcode: String) {
        context.syncDataStore.edit {
            it[Keys.SERVER_URL] = url.trim()
            it[Keys.PASSCODE] = passcode.trim()
        }
    }

    suspend fun clear() {
        context.syncDataStore.edit { it.clear() }
    }

    suspend fun recordPush(entryWatermark: Long?, reviewWatermark: Long?) {
        context.syncDataStore.edit {
            if (entryWatermark != null) it[Keys.LAST_PUSHED_ENTRY_ID] = entryWatermark
            if (reviewWatermark != null) it[Keys.LAST_PUSHED_REVIEW_ID] = reviewWatermark
        }
    }

    suspend fun recordPull(syncedAt: String) {
        context.syncDataStore.edit { it[Keys.LAST_PULLED_AT] = syncedAt }
    }

    data class Config(
        val serverUrl: String,
        val passcode: String,
        val lastPushedEntryId: Long,
        val lastPushedReviewId: Long,
        val lastPulledAt: String,
    ) {
        val isUsable: Boolean get() = serverUrl.isNotBlank() && passcode.isNotBlank()
    }
}

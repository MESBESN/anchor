package com.mesbesn.anchor.sync

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.first

private val Context.syncDataStore by preferencesDataStore("anchor_sync")

/**
 * Sync bookkeeping only — which server URL to talk to and the credential to
 * use come from [com.mesbesn.anchor.auth.AuthSettings], set once at sign-in.
 * This just tracks how far the last push/pull got.
 */
class SyncSettings(private val context: Context) {

    private object Keys {
        val LAST_PUSHED_ENTRY_ID = longPreferencesKey("last_pushed_entry_id")
        val LAST_PUSHED_REVIEW_ID = longPreferencesKey("last_pushed_review_id")
        val LAST_PULLED_AT = stringPreferencesKey("last_pulled_at")
    }

    suspend fun snapshot(): Config {
        val prefs = context.syncDataStore.data.first()
        return Config(
            lastPushedEntryId = prefs[Keys.LAST_PUSHED_ENTRY_ID] ?: 0L,
            lastPushedReviewId = prefs[Keys.LAST_PUSHED_REVIEW_ID] ?: 0L,
            lastPulledAt = prefs[Keys.LAST_PULLED_AT] ?: "1970-01-01T00:00:00.000Z",
        )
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
        val lastPushedEntryId: Long,
        val lastPushedReviewId: Long,
        val lastPulledAt: String,
    )
}

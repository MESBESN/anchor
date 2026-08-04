package com.mesbesn.anchor.auth

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map

private val Context.authDataStore by preferencesDataStore("anchor_auth")

/**
 * Identity for the companion website: which deployment, and the long-lived
 * token this phone was issued after verifying an emailed code. Unlike the
 * review data (always local), signing in requires the website to be
 * reachable — see AI notes in MainActivity for why that's a deliberate
 * product choice here, not an accident.
 */
class AuthSettings(private val context: Context) {

    private object Keys {
        val SERVER_URL = stringPreferencesKey("server_url")
        val TOKEN = stringPreferencesKey("token")
        val EMAIL = stringPreferencesKey("email")
        val PICTURE_URL = stringPreferencesKey("picture_url")
    }

    val serverUrl: Flow<String> =
        context.authDataStore.data.map { it[Keys.SERVER_URL]?.trimEnd('/') ?: "" }
    val email: Flow<String> = context.authDataStore.data.map { it[Keys.EMAIL] ?: "" }
    val token: Flow<String> = context.authDataStore.data.map { it[Keys.TOKEN] ?: "" }
    val pictureUrl: Flow<String?> = context.authDataStore.data.map { it[Keys.PICTURE_URL] }

    val isLoggedIn: Flow<Boolean> = context.authDataStore.data.map { !it[Keys.TOKEN].isNullOrBlank() }

    suspend fun snapshot(): Config {
        val prefs = context.authDataStore.data.first()
        return Config(
            serverUrl = prefs[Keys.SERVER_URL]?.trimEnd('/') ?: "",
            token = prefs[Keys.TOKEN] ?: "",
            email = prefs[Keys.EMAIL] ?: "",
        )
    }

    suspend fun setServerUrl(url: String) {
        context.authDataStore.edit { it[Keys.SERVER_URL] = url.trim().trimEnd('/') }
    }

    suspend fun saveSession(serverUrl: String, token: String, email: String) {
        context.authDataStore.edit {
            it[Keys.SERVER_URL] = serverUrl.trim().trimEnd('/')
            it[Keys.TOKEN] = token
            it[Keys.EMAIL] = email
        }
    }

    suspend fun setPictureUrl(url: String?) {
        context.authDataStore.edit {
            if (url != null) it[Keys.PICTURE_URL] = url else it.remove(Keys.PICTURE_URL)
        }
    }

    suspend fun signOut() {
        context.authDataStore.edit {
            it.remove(Keys.TOKEN)
            it.remove(Keys.EMAIL)
            it.remove(Keys.PICTURE_URL)
        }
    }

    data class Config(val serverUrl: String, val token: String, val email: String) {
        val isUsable: Boolean get() = serverUrl.isNotBlank() && token.isNotBlank()
    }
}

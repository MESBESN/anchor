package com.mesbesn.anchor.auth

import android.content.Context
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.settings.AppSettings
import com.mesbesn.anchor.sync.SyncSettings
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

/**
 * Deleting your account, from the phone. The server deletes the account and
 * everything synced to it; then the phone clears its own copy (the database,
 * the sync positions, the Jar's photos) and signs out, which lands on the
 * sign-in screen. The server goes first: if it cannot be reached, nothing on
 * the phone is touched.
 */
object AccountDeletion {

    /** @throws AuthApiException with a message fit to show. */
    suspend fun delete(context: Context, typedEmail: String) {
        val auth = AuthSettings(context)
        val config = auth.snapshot()
        if (!config.isUsable) throw AuthApiException("Not signed in.")
        if (typedEmail.trim().lowercase() != config.email.trim().lowercase()) {
            throw AuthApiException("Type your email exactly to confirm.")
        }
        callServer(config.serverUrl, config.token, typedEmail.trim())

        withContext(Dispatchers.IO) {
            AnchorDatabase.get(context).clearAllTables()
            File(context.filesDir, "jar").deleteRecursively()
        }
        SyncSettings(context).clear()
        com.mesbesn.anchor.habits.RoutineSync.forgetCursors(context)
        AppSettings(context).clearJarStart()
        auth.signOut()
    }

    private suspend fun callServer(serverUrl: String, token: String, email: String) = withContext(Dispatchers.IO) {
        val connection = try {
            (URL("$serverUrl/api/account").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                setRequestProperty("Authorization", "Bearer $token")
                setRequestProperty("Content-Type", "application/json")
                connectTimeout = 15_000
                readTimeout = 30_000
            }
        } catch (e: Exception) {
            throw AuthApiException("Couldn't reach the server. Check your connection.")
        }
        try {
            connection.outputStream.use { it.write(JSONObject().put("email", email).toString().toByteArray()) }
            val code = connection.responseCode
            if (code !in 200..299) {
                val text = connection.errorStream?.bufferedReader()?.use { it.readText() }
                val message = text?.let { runCatching { JSONObject(it).optString("error") }.getOrNull() }
                throw AuthApiException(message?.takeIf { it.isNotBlank() } ?: "The server could not delete the account ($code).")
            }
        } catch (e: AuthApiException) {
            throw e
        } catch (e: Exception) {
            throw AuthApiException("Couldn't reach the server. Check your connection.")
        } finally {
            connection.disconnect()
        }
    }
}

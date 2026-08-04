package com.mesbesn.anchor.sync

import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

/** A network or server-side failure worth a human-readable message in the UI. */
class SyncApiException(message: String) : Exception(message)

/**
 * Deliberately dependency-free: the Java standard library's HttpURLConnection
 * plus org.json (bundled in Android) is enough for a few small JSON calls a
 * few times an hour, and it keeps the app from pulling in OkHttp/Retrofit for
 * a feature that stays off until you sign in. [token] is the long-lived
 * credential issued by /api/auth/verify-code (see auth/AuthApi.kt) — not a
 * password, and not something the user ever types in here.
 */
class SyncApi(private val baseUrl: String, private val token: String) {

    /** @throws SyncApiException on any failure. */
    suspend fun push(entries: List<JSONObject>, reviews: List<JSONObject>) {
        if (entries.isEmpty() && reviews.isEmpty()) return
        val body = JSONObject().apply {
            put("entries", JSONArray(entries))
            put("reviews", JSONArray(reviews))
        }
        request("$baseUrl/api/sync/push", "POST", body)
    }

    /** @throws SyncApiException on any failure. */
    suspend fun pull(since: String): JSONObject =
        request("${baseUrl}/api/sync/pull?since=${java.net.URLEncoder.encode(since, "UTF-8")}", "GET", null)
            ?: throw SyncApiException("Server returned an empty response.")

    /** @throws SyncApiException on any failure. */
    suspend fun notifyDue(writtenOn: String) {
        val body = JSONObject().apply { put("writtenOn", writtenOn) }
        request("$baseUrl/api/sync/due", "POST", body)
    }

    private suspend fun request(url: String, method: String, body: JSONObject?): JSONObject? =
        withContext(Dispatchers.IO) {
            val connection = try {
                (URL(url).openConnection() as HttpURLConnection).apply {
                    requestMethod = method
                    setRequestProperty("Authorization", "Bearer $token")
                    connectTimeout = 10_000
                    readTimeout = 10_000
                    if (body != null) {
                        doOutput = true
                        setRequestProperty("Content-Type", "application/json")
                    }
                }
            } catch (e: Exception) {
                throw SyncApiException("Couldn't reach ${hostOf(url)}. Check the URL and your connection.")
            }

            try {
                if (body != null) {
                    OutputStreamWriter(connection.outputStream).use { it.write(body.toString()) }
                }
                val code = connection.responseCode
                val text = (if (code in 200..299) connection.inputStream else connection.errorStream)
                    ?.bufferedReader()?.use { it.readText() }
                when {
                    code == 401 -> throw SyncApiException("Your session isn't valid anymore. Sign in again.")
                    code !in 200..299 -> throw SyncApiException("Server error ($code). Try again shortly.")
                    text.isNullOrBlank() -> null
                    else -> JSONObject(text)
                }
            } catch (e: SyncApiException) {
                throw e
            } catch (e: Exception) {
                throw SyncApiException("Couldn't reach ${hostOf(url)}. Check the URL and your connection.")
            } finally {
                connection.disconnect()
            }
        }

    private fun hostOf(url: String): String = runCatching { URL(url).host }.getOrDefault(baseUrl)
}

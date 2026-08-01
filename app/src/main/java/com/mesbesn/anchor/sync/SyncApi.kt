package com.mesbesn.anchor.sync

import android.util.Log
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

/**
 * Deliberately dependency-free: the Java standard library's HttpURLConnection
 * plus org.json (bundled in Android) is enough for a few small JSON calls a
 * few times an hour, and it keeps the app from pulling in OkHttp/Retrofit for
 * a feature that stays off unless you opt in on the Profile screen.
 */
class SyncApi(private val baseUrl: String, private val passcode: String) {

    suspend fun push(entries: List<JSONObject>, reviews: List<JSONObject>): Boolean =
        withContext(Dispatchers.IO) {
            if (entries.isEmpty() && reviews.isEmpty()) return@withContext true
            val body = JSONObject().apply {
                put("entries", JSONArray(entries))
                put("reviews", JSONArray(reviews))
            }
            post("$baseUrl/api/sync/push", body) != null
        }

    suspend fun pull(since: String): JSONObject? = withContext(Dispatchers.IO) {
        get("$baseUrl/api/sync/pull?since=${java.net.URLEncoder.encode(since, "UTF-8")}")
    }

    suspend fun notifyDue(writtenOn: String): Boolean = withContext(Dispatchers.IO) {
        val body = JSONObject().apply { put("writtenOn", writtenOn) }
        post("$baseUrl/api/sync/due", body) != null
    }

    private fun post(url: String, body: JSONObject): JSONObject? = try {
        val connection = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            doOutput = true
            setRequestProperty("Content-Type", "application/json")
            setRequestProperty("Authorization", "Bearer $passcode")
            connectTimeout = 10_000
            readTimeout = 10_000
        }
        OutputStreamWriter(connection.outputStream).use { it.write(body.toString()) }
        readResponse(connection)
    } catch (e: Exception) {
        Log.w("SyncApi", "POST $url failed", e)
        null
    }

    private fun get(url: String): JSONObject? = try {
        val connection = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            setRequestProperty("Authorization", "Bearer $passcode")
            connectTimeout = 10_000
            readTimeout = 10_000
        }
        readResponse(connection)
    } catch (e: Exception) {
        Log.w("SyncApi", "GET $url failed", e)
        null
    }

    private fun readResponse(connection: HttpURLConnection): JSONObject? {
        val code = connection.responseCode
        val stream = if (code in 200..299) connection.inputStream else connection.errorStream
        val text = stream?.bufferedReader()?.use { it.readText() }
        connection.disconnect()
        if (code !in 200..299) {
            Log.w("SyncApi", "HTTP $code: $text")
            return null
        }
        return text?.let { JSONObject(it) }
    }
}

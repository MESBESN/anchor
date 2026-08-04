package com.mesbesn.anchor.auth

import android.content.ContentResolver
import android.net.Uri
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

/** A network or server-side failure worth a human-readable message in the UI. */
class AuthApiException(message: String) : Exception(message)

/**
 * Dependency-free like SyncApi: HttpURLConnection is enough for a handful of
 * auth calls. Not authenticated itself (there's no token yet at this point);
 * [uploadProfilePicture] is the exception, since it needs the token this
 * class exists to obtain.
 */
class AuthApi(private val baseUrl: String) {

    /** @throws AuthApiException on any failure. */
    suspend fun requestCode(email: String) {
        val body = JSONObject().apply { put("email", email) }
        request("$baseUrl/api/auth/request-code", body)
    }

    /** @throws AuthApiException on any failure. Returns the long-lived phone token. */
    suspend fun verifyCode(email: String, code: String): String {
        val body = JSONObject().apply {
            put("email", email)
            put("code", code)
            put("client", "phone")
        }
        val response = request("$baseUrl/api/auth/verify-code", body)
        return response.optString("token").takeIf { it.isNotBlank() }
            ?: throw AuthApiException("The server didn't return a token.")
    }

    /** @throws AuthApiException on any failure. Returns the picture's public URL. */
    suspend fun uploadProfilePicture(
        token: String,
        contentResolver: ContentResolver,
        uri: Uri,
    ): String = withContext(Dispatchers.IO) {
        val mimeType = contentResolver.getType(uri) ?: "image/jpeg"
        val extension = mimeType.substringAfter("/", "jpg")
        val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() }
            ?: throw AuthApiException("Couldn't read the selected image.")

        val boundary = "AnchorBoundary${UUID.randomUUID()}"
        val connection = try {
            (URL("$baseUrl/api/profile/picture").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                setRequestProperty("Authorization", "Bearer $token")
                setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
                connectTimeout = 15_000
                readTimeout = 15_000
                doOutput = true
            }
        } catch (e: Exception) {
            throw AuthApiException("Couldn't reach the server. Check your connection.")
        }

        try {
            connection.outputStream.use { out ->
                out.write(
                    (
                        "--$boundary\r\n" +
                            "Content-Disposition: form-data; name=\"file\"; filename=\"picture.$extension\"\r\n" +
                            "Content-Type: $mimeType\r\n\r\n"
                        ).toByteArray(),
                )
                out.write(bytes)
                out.write("\r\n--$boundary--\r\n".toByteArray())
            }
            val code = connection.responseCode
            val text = (if (code in 200..299) connection.inputStream else connection.errorStream)
                ?.bufferedReader()?.use { it.readText() }
            if (code !in 200..299) {
                val message = text?.let { runCatching { JSONObject(it).optString("error") }.getOrNull() }
                throw AuthApiException(message?.takeIf { it.isNotBlank() } ?: "Upload failed ($code).")
            }
            JSONObject(text ?: "{}").optString("url").takeIf { it.isNotBlank() }
                ?: throw AuthApiException("The server didn't return a picture URL.")
        } catch (e: AuthApiException) {
            throw e
        } catch (e: Exception) {
            throw AuthApiException("Couldn't reach the server. Check your connection.")
        } finally {
            connection.disconnect()
        }
    }

    private suspend fun request(url: String, body: JSONObject): JSONObject = withContext(Dispatchers.IO) {
        val connection = try {
            (URL(url).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
                connectTimeout = 10_000
                readTimeout = 10_000
            }
        } catch (e: Exception) {
            throw AuthApiException("Couldn't reach ${hostOf(url)}. Check the server URL and your connection.")
        }

        try {
            OutputStreamWriter(connection.outputStream).use { it.write(body.toString()) }
            val code = connection.responseCode
            val text = (if (code in 200..299) connection.inputStream else connection.errorStream)
                ?.bufferedReader()?.use { it.readText() }
            val parsed = text?.takeIf { it.isNotBlank() }?.let { runCatching { JSONObject(it) }.getOrNull() }
            if (code !in 200..299) {
                throw AuthApiException(parsed?.optString("error")?.takeIf { it.isNotBlank() } ?: "Server error ($code).")
            }
            parsed ?: JSONObject()
        } catch (e: AuthApiException) {
            throw e
        } catch (e: Exception) {
            throw AuthApiException("Couldn't reach ${hostOf(url)}. Check the server URL and your connection.")
        } finally {
            connection.disconnect()
        }
    }

    private fun hostOf(url: String): String = runCatching { URL(url).host }.getOrDefault(baseUrl)
}

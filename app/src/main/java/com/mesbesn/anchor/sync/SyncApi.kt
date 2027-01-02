package com.mesbesn.anchor.sync

import java.io.File
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.UUID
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
    suspend fun push(
        entries: List<JSONObject>,
        reviews: List<JSONObject>,
        habits: List<JSONObject> = emptyList(),
        habitVersions: List<JSONObject> = emptyList(),
        habitCompletions: List<JSONObject> = emptyList(),
        roadmapTimerSessions: List<JSONObject> = emptyList(),
        roadmapNodeActions: List<JSONObject> = emptyList(),
        moneyEntries: List<JSONObject> = emptyList(),
        moneySubscriptions: List<JSONObject> = emptyList(),
        moneyAccounts: List<JSONObject> = emptyList(),
        moneySettings: JSONObject? = null,
        calendarSlots: List<JSONObject> = emptyList(),
    ) {
        if (entries.isEmpty() && reviews.isEmpty() && habits.isEmpty() &&
            habitVersions.isEmpty() && habitCompletions.isEmpty() &&
            roadmapTimerSessions.isEmpty() && roadmapNodeActions.isEmpty() &&
            moneyEntries.isEmpty() && moneySubscriptions.isEmpty() && moneyAccounts.isEmpty() &&
            moneySettings == null && calendarSlots.isEmpty()
        ) {
            return
        }
        val body = JSONObject().apply {
            put("entries", JSONArray(entries))
            put("reviews", JSONArray(reviews))
            put("habits", JSONArray(habits))
            put("habitVersions", JSONArray(habitVersions))
            put("habitCompletions", JSONArray(habitCompletions))
            put("roadmapTimerSessions", JSONArray(roadmapTimerSessions))
            put("roadmapNodeActions", JSONArray(roadmapNodeActions))
            put("moneyEntries", JSONArray(moneyEntries))
            put("moneySubscriptions", JSONArray(moneySubscriptions))
            put("moneyAccounts", JSONArray(moneyAccounts))
            if (moneySettings != null) put("moneySettings", moneySettings)
            put("calendarSlots", JSONArray(calendarSlots))
        }
        request("$baseUrl/api/sync/push", "POST", body)
    }

    /** The phone's notification health, for the website's admin page. */
    suspend fun status(body: JSONObject) {
        request("$baseUrl/api/sync/status", "POST", body)
    }

    /**
     * Cursors are server-assigned sequence numbers, one per table. Asking for
     * "everything after seq N" cannot be fooled by a clock, a timezone, or a
     * record whose authored date is older than the moment it was uploaded.
     *
     * @throws SyncApiException on any failure.
     */
    suspend fun pull(cursors: SyncSettings.Cursors): JSONObject {
        val query = listOf(
            "entriesSeq" to cursors.entries,
            "reviewsSeq" to cursors.reviews,
            "habitsSeq" to cursors.habits,
            "habitVersionsSeq" to cursors.habitVersions,
            "habitCompletionsSeq" to cursors.habitCompletions,
            "projectsSeq" to cursors.projects,
            "workGoalsSeq" to cursors.workGoals,
            "workNotesSeq" to cursors.workNotes,
            "roadmapsSeq" to cursors.roadmaps,
            "roadmapCategoriesSeq" to cursors.roadmapCategories,
            "roadmapNodesSeq" to cursors.roadmapNodes,
            "roadmapTimerSessionsSeq" to cursors.roadmapTimerSessions,
            "themeItemsSeq" to cursors.themeItems,
            "peopleSeq" to cursors.people,
            "personNotesSeq" to cursors.personNotes,
            "moneyEntriesSeq" to cursors.moneyEntries,
            "moneySubscriptionsSeq" to cursors.moneySubscriptions,
            "moneyAccountsSeq" to cursors.moneyAccounts,
            "calendarSlotsSeq" to cursors.calendarSlots,
            // Says this client knows what a candidate is. Without it the
            // server sends committed entries only, which is what keeps an
            // older phone from ever seeing a quote it cannot handle.
            "pile" to 1,
        ).joinToString("&") { (key, value) -> "$key=$value" }

        return request("$baseUrl/api/sync/pull?$query", "GET", null)
            ?: throw SyncApiException("Server returned an empty response.")
    }

    /**
     * Tells the server which entry the queue just promoted, so the website can
     * offer the same review. The server records it and nothing more — it never
     * works out for itself what is due, so there is only ever one schedule.
     *
     * @throws SyncApiException on any failure.
     */
    suspend fun notifyDue(
        writtenOn: String,
        entryClientId: String?,
        appearanceIndex: Int?,
        notify: Boolean = true,
    ) {
        val body = JSONObject().apply {
            put("writtenOn", writtenOn)
            put("entryClientId", entryClientId)
            if (appearanceIndex != null) put("appearanceIndex", appearanceIndex)
            put("notify", notify)
        }
        request("$baseUrl/api/sync/due", "POST", body)
    }

    /**
     * Who the website thinks is due, and which of their sentences to say.
     *
     * The phone works this out for itself as well, from the same log, and
     * prefers its own answer — it may hold reminders it has fired and not yet
     * pushed. This call exists for the case where it holds nothing: a fresh
     * install has an empty log and would otherwise start the rotation over.
     *
     * @throws SyncApiException on any failure.
     */
    suspend fun personReminder(): JSONObject =
        request("$baseUrl/api/people/reminder", "GET", null)
            ?: throw SyncApiException("Server returned an empty response.")

    /**
     * Recording a reminder this phone delivered.
     *
     * The day travels as the phone reckoned it. A reminder belongs to the day
     * it was shown on, in the zone it was shown in, and re-deriving that on a
     * server in another timezone would move it.
     *
     * @throws SyncApiException on any failure.
     */
    suspend fun recordPersonReminder(
        clientId: String,
        personClientId: String,
        noteClientId: String,
        sentOn: String,
    ) {
        val body = JSONObject().apply {
            put("clientId", clientId)
            put("personClientId", personClientId)
            put("noteClientId", noteClientId)
            put("sentOn", sentOn)
        }
        request("$baseUrl/api/people/reminder", "POST", body)
    }

    /**
     * Every goal and the state the server worked out for it.
     *
     * Not part of pull, for the reason ideas are not: the unlocking rules live
     * in one place on the website, and rebuilding this on the phone would mean
     * a second copy of them to keep in step. The ladder itself never comes
     * down -- only what is underway and what is starred.
     *
     * @throws SyncApiException on any failure.
     */
    suspend fun goals(): JSONObject =
        request("$baseUrl/api/goals", "GET", null)
            ?: throw SyncApiException("Server returned an empty response.")

    /**
     * Every idea and the state the server worked out for it.
     *
     * Not part of pull, and deliberately so. Pull pages on a per-table cursor
     * because entries and reviews are an append-only log the phone replays;
     * an idea's state is a small computed summary that is cheaper to fetch
     * whole than to rebuild from rows. Forty of them is one small response.
     *
     * @throws SyncApiException on any failure.
     */
    suspend fun ideas(): JSONObject =
        request("$baseUrl/api/ideas", "GET", null)
            ?: throw SyncApiException("Server returned an empty response.")

    /**
     * The ten questions for an idea's next test, without their answers.
     *
     * The phone asks the server which ten rather than choosing for itself, for
     * the same reason it does not compute the schedule: the choice is derived
     * from the answer log, and two devices deriving it separately is a way for
     * them to disagree with no way to notice.
     *
     * @throws SyncApiException on any failure, including a test that is not open.
     */
    suspend fun ideaTest(ideaClientId: String): JSONObject = startTest("/api/ideas/$ideaClientId/test")

    // ---- a sitting -------------------------------------------------------
    //
    // An idea's test and a book's exam are the same three calls in the same
    // shapes under different paths (/api/ideas/<id>/test, /api/books/<slug>/exam),
    // so one set of methods sits both.

    /** @throws SyncApiException on any failure, including a sitting that is not open. */
    suspend fun startTest(path: String): JSONObject =
        request("$baseUrl$path", "GET", null) ?: throw SyncApiException("Server returned an empty response.")

    /**
     * Marks one answer, the moment it is given, and takes back that verdict.
     *
     * A round trip rather than a check on the device for the same reason the
     * questions arrive without their answers: a phone holding the key can be
     * read for it before the test is sat.
     *
     * @throws SyncApiException on any failure.
     */
    suspend fun answerTest(path: String, reviewClientId: String, questionClientId: String, chosenIndex: Int): JSONObject {
        val body = JSONObject().apply {
            put("reviewClientId", reviewClientId)
            put("questionClientId", questionClientId)
            put("chosenIndex", chosenIndex)
        }
        return request("$baseUrl$path/answer", "POST", body)
            ?: throw SyncApiException("Server returned an empty response.")
    }

    /** Throws away an unfinished sitting, so it never becomes a score. Best-effort. */
    suspend fun abandonTest(path: String, reviewClientId: String) {
        val query = URLEncoder.encode(reviewClientId, "UTF-8")
        request("$baseUrl$path/answer?reviewClientId=$query", "DELETE", null)
    }

    /**
     * Files a finished sitting: the answers were marked as they were given, so
     * this sends only the sitting's identity and takes back the score.
     *
     * @throws SyncApiException on any failure.
     */
    suspend fun submitTest(path: String, reviewClientId: String, testIndex: Int): JSONObject {
        val body = JSONObject().apply {
            put("reviewClientId", reviewClientId)
            put("testIndex", testIndex)
        }
        return request("$baseUrl$path", "POST", body) ?: throw SyncApiException("Server returned an empty response.")
    }

    // ---- books -------------------------------------------------------------
    //
    // Fetched whole when the Books page opens, like ideas and goals: the rules
    // for what a chapter or an exam can do live on the website, and every
    // action is one call that the server checks.

    /** @throws SyncApiException on any failure. */
    suspend fun books(): JSONObject =
        request("$baseUrl/api/books", "GET", null) ?: throw SyncApiException("Server returned an empty response.")

    /** @throws SyncApiException on any failure. */
    suspend fun book(slug: String): JSONObject =
        request("$baseUrl/api/books/$slug", "GET", null) ?: throw SyncApiException("Server returned an empty response.")

    /** reading or set_aside. @throws SyncApiException with the server's reason, e.g. another book is open. */
    suspend fun setBookStatus(slug: String, status: String) {
        request("$baseUrl/api/books/$slug/status", "PUT", JSONObject().put("status", status))
    }

    /** @throws SyncApiException on any failure. */
    suspend fun markChapterRead(slug: String, ordinal: Int, localDate: String) {
        val body = JSONObject().put("localDate", localDate).put("markRead", true)
        request("$baseUrl/api/books/$slug/sections/$ordinal/session", "POST", body)
    }

    /** The chapter's lesson; saving it finishes the chapter. @throws SyncApiException on any failure. */
    suspend fun saveChapterLesson(slug: String, ordinal: Int, lesson: String, quote: String) {
        val body = JSONObject().put("lesson", lesson).put("quote", quote)
        request("$baseUrl/api/books/$slug/sections/$ordinal/extract", "POST", body)
    }

    /** The optional habit. @throws SyncApiException on any failure. */
    suspend fun makeChapterHabit(slug: String, ordinal: Int, cue: String, response: String) {
        val body = JSONObject().put("cue", cue).put("response", response)
        request("$baseUrl/api/books/$slug/sections/$ordinal/commit", "POST", body)
    }

    // ---- themes (the Goals tab) ----------------------------------------------
    // Fetched whole when the Goals page opens, like Books: the limit of three
    // and when a test opens are the website's rules.

    /** @throws SyncApiException on any failure. */
    suspend fun themes(today: String): JSONObject =
        request("$baseUrl/api/themes?today=$today", "GET", null) ?: throw SyncApiException("Server returned an empty response.")

    /** retire or activate. @throws SyncApiException with the server's reason, e.g. three are active. */
    suspend fun setThemeStatus(clientId: String, action: String) {
        request("$baseUrl/api/themes/${java.net.URLEncoder.encode(clientId, "UTF-8")}", "POST", JSONObject().put("action", action))
    }

    /** A book, chapter or video done on [localDate], or undone when it is null. */
    suspend fun setThemeItemDone(clientId: String, localDate: String?) {
        val body = JSONObject().put("done", localDate != null).put("localDate", localDate ?: JSONObject.NULL)
        request("$baseUrl/api/themes/items/${java.net.URLEncoder.encode(clientId, "UTF-8")}", "POST", body)
    }

    /** Closes the open book; the reply suggests what to read next. @throws SyncApiException on any failure. */
    suspend fun finishBook(slug: String, closingNote: String): JSONObject =
        request("$baseUrl/api/books/$slug/finish", "POST", JSONObject().put("closingNote", closingNote))
            ?: throw SyncApiException("Server returned an empty response.")

    // ---- the jar ---------------------------------------------------------------

    /** What this phone changed goes up; the whole Jar, with the watched prices, comes back. */
    suspend fun jarSync(body: JSONObject): JSONObject =
        request("$baseUrl/api/jar/sync", "POST", body) ?: throw SyncApiException("Server returned an empty response.")

    // ---- routines (habits/RoutineSync.kt) ----------------------------------

    /** Dirty routine rows go up; everything past the phone's cursors comes back. */
    suspend fun routinesSync(body: JSONObject): JSONObject =
        request("$baseUrl/api/routines/sync", "POST", body) ?: throw SyncApiException("Server returned an empty response.")

    // ---- thought notes -----------------------------------------------------

    /** Dirty notes go up; all notes (including server-generated AI analyses) come back. */
    suspend fun notesSync(body: JSONObject): JSONObject =
        request("$baseUrl/api/notes/sync", "POST", body) ?: throw SyncApiException("Server returned an empty response.")

    /** Sends a note to the server AI for 3-perspective analysis and YouTube topic extraction. */
    suspend fun analyzeNote(
        clientId: String,
        field: String,
        title: String,
        body: String,
        createdAt: String,
        updatedAt: String,
    ): JSONObject {
        val payload = JSONObject().apply {
            put("clientId", clientId)
            put("field", field)
            put("title", title)
            put("body", body)
            put("createdAt", createdAt)
            put("updatedAt", updatedAt)
        }
        return request("$baseUrl/api/notes/analyze", "POST", payload, readTimeoutMs = 45_000)
            ?: throw SyncApiException("Server returned an empty response.")
    }

    /** Uploads a goal's photo and answers with its address. @throws SyncApiException on any failure. */
    suspend fun uploadJarPhoto(file: File): String = withContext(Dispatchers.IO) {
        val boundary = "anchor-${UUID.randomUUID()}"
        val connection = (URL("$baseUrl/api/jar/photo").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            setRequestProperty("Authorization", "Bearer $token")
            setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
            connectTimeout = 10_000
            readTimeout = 30_000
            doOutput = true
        }
        try {
            connection.outputStream.use { out ->
                out.write("--$boundary\r\nContent-Disposition: form-data; name=\"file\"; filename=\"goal.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n".toByteArray())
                file.inputStream().use { it.copyTo(out) }
                out.write("\r\n--$boundary--\r\n".toByteArray())
            }
            val code = connection.responseCode
            val text = (if (code in 200..299) connection.inputStream else connection.errorStream)?.bufferedReader()?.use { it.readText() }
            if (code !in 200..299) throw SyncApiException("Photo upload failed ($code).")
            JSONObject(text ?: "{}").optString("url").takeIf { it.startsWith("https://") }
                ?: throw SyncApiException("Photo upload returned no address.")
        } catch (e: SyncApiException) {
            throw e
        } catch (e: Exception) {
            throw SyncApiException("Couldn't upload the photo.")
        } finally {
            connection.disconnect()
        }
    }

    /**
     * Attaches a lesson photo (already resized here) to its entry on the
     * server. Answers with the server's view of the photo. @throws SyncApiException
     */
    suspend fun uploadEntryPhoto(
        clientId: String,
        full: File,
        thumb: File,
        palette: String,
        width: Int?,
        height: Int?,
        updatedAt: String,
    ): JSONObject = withContext(Dispatchers.IO) {
        val boundary = "anchor-${UUID.randomUUID()}"
        val connection = (URL("$baseUrl/api/entries/photo").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            setRequestProperty("Authorization", "Bearer $token")
            setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
            connectTimeout = 10_000
            readTimeout = 30_000
            doOutput = true
        }
        fun type(f: File) = when (f.extension.lowercase()) {
            "webp" -> "image/webp"
            "png" -> "image/png"
            else -> "image/jpeg"
        }
        try {
            connection.outputStream.use { out ->
                fun field(name: String, value: String) =
                    out.write("--$boundary\r\nContent-Disposition: form-data; name=\"$name\"\r\n\r\n$value\r\n".toByteArray())
                fun file(name: String, f: File) {
                    out.write("--$boundary\r\nContent-Disposition: form-data; name=\"$name\"; filename=\"${f.name}\"\r\nContent-Type: ${type(f)}\r\n\r\n".toByteArray())
                    f.inputStream().use { it.copyTo(out) }
                    out.write("\r\n".toByteArray())
                }
                field("clientId", clientId)
                field("palette", palette)
                width?.let { field("width", it.toString()) }
                height?.let { field("height", it.toString()) }
                field("updatedAt", updatedAt)
                file("full", full)
                file("thumb", thumb)
                out.write("--$boundary--\r\n".toByteArray())
            }
            val code = connection.responseCode
            val text = (if (code in 200..299) connection.inputStream else connection.errorStream)?.bufferedReader()?.use { it.readText() }
            if (code !in 200..299) throw SyncApiException("Photo upload failed ($code).")
            JSONObject(text ?: "{}")
        } catch (e: SyncApiException) {
            throw e
        } catch (e: Exception) {
            throw SyncApiException("Couldn't upload the photo.")
        } finally {
            connection.disconnect()
        }
    }

    /** A lesson photo from the private store, through the signed-in route. */
    suspend fun downloadEntryPhoto(path: String, into: File): Boolean = withContext(Dispatchers.IO) {
        runCatching {
            val url = "$baseUrl/api/entries/photo?path=${URLEncoder.encode(path, "UTF-8")}"
            val connection = (URL(url).openConnection() as HttpURLConnection).apply {
                setRequestProperty("Authorization", "Bearer $token")
                connectTimeout = 10_000
                readTimeout = 30_000
            }
            try {
                if (connection.responseCode !in 200..299) return@runCatching false
                val tmp = File(into.parentFile, into.name + ".part")
                connection.inputStream.use { input -> tmp.outputStream().use { input.copyTo(it) } }
                tmp.renameTo(into)
            } finally {
                connection.disconnect()
            }
        }.getOrDefault(false)
    }

    /** A photo from blob storage, at most 8 MB. Public, so no token: it would only leak to the blob host. */
    suspend fun download(url: String, into: File): Boolean = withContext(Dispatchers.IO) {
        runCatching {
            val connection = (URL(url).openConnection() as HttpURLConnection).apply {
                connectTimeout = 10_000
                readTimeout = 30_000
            }
            try {
                if (connection.responseCode !in 200..299 || connection.contentLengthLong > 8L * 1024 * 1024) return@runCatching false
                val tmp = File(into.parentFile, into.name + ".part")
                connection.inputStream.use { input -> tmp.outputStream().use { input.copyTo(it) } }
                tmp.renameTo(into)
            } finally {
                connection.disconnect()
            }
        }.getOrDefault(false)
    }

    private suspend fun request(url: String, method: String, body: JSONObject?, readTimeoutMs: Int = 10_000): JSONObject? =
        withContext(Dispatchers.IO) {
            val connection = try {
                (URL(url).openConnection() as HttpURLConnection).apply {
                    requestMethod = method
                    setRequestProperty("Authorization", "Bearer $token")
                    connectTimeout = 10_000
                    readTimeout = readTimeoutMs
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
                    // The routes explain a refusal in plain words ("You are
                    // already reading Chatter"); show that rather than a code.
                    code !in 200..299 -> throw SyncApiException(
                        text?.let { runCatching { JSONObject(it).optString("error") }.getOrNull() }
                            ?.takeIf { it.isNotBlank() }
                            ?: "Server error ($code). Try again shortly.",
                    )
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

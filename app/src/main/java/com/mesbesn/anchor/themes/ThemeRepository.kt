package com.mesbesn.anchor.themes

import android.content.Context
import android.util.Log
import com.mesbesn.anchor.auth.AuthSettings
import com.mesbesn.anchor.ideas.LoadedTest
import com.mesbesn.anchor.ideas.TestOutcome
import com.mesbesn.anchor.ideas.TestSource
import com.mesbesn.anchor.ideas.Verdict
import com.mesbesn.anchor.ideas.parseLoadedTest
import com.mesbesn.anchor.ideas.parseOutcome
import com.mesbesn.anchor.ideas.parseVerdict
import com.mesbesn.anchor.sync.SyncApi
import com.mesbesn.anchor.sync.SyncApiException
import java.net.URLEncoder
import java.time.LocalDate
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONArray
import org.json.JSONObject

/** At most this many themes are active at once; the website enforces it too (lib/themes.ts). */
const val MAX_ACTIVE_THEMES = 3

/** A test attached to a step, book, chapter or video; see testSummary in lib/themes.ts. */
data class ThemeTest(
    val kind: String,
    val target: String,
    val questionCount: Int,
    val ready: Boolean,
    val nextAvailableAt: Long?,
    val testsTaken: Int,
    val lastScore: Int?,
    val lastOutOf: Int?,
    val passScore: Int,
)

data class ThemeEntry(
    val clientId: String,
    val kind: String,
    val title: String,
    val author: String?,
    val url: String?,
    val minutes: Double?,
    val week: Int?,
    val done: Boolean,
    val doneOn: String?,
    val test: ThemeTest?,
)

data class ThemeBook(val book: ThemeEntry, val chapters: List<ThemeEntry>) {
    val chaptersDone: Int get() = chapters.count { it.done }
}

data class ThemeStep(val clientId: String, val title: String, val state: String, val bonus: Boolean, val test: ThemeTest?)

data class Theme(
    val clientId: String,
    val title: String,
    /** "#rrggbb". */
    val color: String,
    val retired: Boolean,
    /** Active by status but past the first three. */
    val waiting: Boolean,
    val retiredAt: String?,
    val progress: Float,
    val summary: String,
    val blockTitle: String?,
    val motto: String?,
    val steps: List<ThemeStep>,
    val books: List<ThemeBook>,
    val videos: List<ThemeEntry>,
) {
    val active: Boolean get() = !retired && !waiting
    val tests: List<Pair<String, ThemeTest>>
        get() = steps.mapNotNull { s -> s.test?.let { s.title to it } } +
            books.flatMap { b ->
                listOfNotNull(b.book.test?.let { b.book.title to it }) +
                    b.chapters.mapNotNull { c -> c.test?.let { "${b.book.title}: ${c.title}" to it } }
            } +
            videos.mapNotNull { v -> v.test?.let { v.title to it } }
}

data class ThemesState(val loaded: Boolean = false, val themes: List<Theme> = emptyList()) {
    val active: List<Theme> get() = themes.filter { it.active }
    val waiting: List<Theme> get() = themes.filter { it.waiting }
    val retired: List<Theme> get() = themes.filter { it.retired }
    val full: Boolean get() = active.size >= MAX_ACTIVE_THEMES
}

/**
 * The phone's Goals page: up to three themes, each a roadmap with its books,
 * videos and tests. Fetched whole from the website, like Books, because the
 * limit and when a test opens are the server's rules; the last copy is kept so
 * the page opens offline. Tests run through the one IdeaTestFlow.
 */
class ThemeRepository private constructor(private val context: Context) {

    private val authSettings = AuthSettings(context)
    private val _state = MutableStateFlow(cached())
    val state: StateFlow<ThemesState> = _state.asStateFlow()

    private suspend fun api(): SyncApi? {
        val config = authSettings.snapshot()
        return if (config.isUsable) SyncApi(config.serverUrl, config.token) else null
    }

    private suspend fun requireApi(): SyncApi = api() ?: throw SyncApiException("Sign in to use Goals.")

    private fun cached(): ThemesState {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_CACHE, null) ?: return ThemesState()
        return runCatching { ThemesState(loaded = true, themes = parseThemes(JSONObject(raw))) }.getOrDefault(ThemesState())
    }

    /** Quiet on failure: the last state stays on screen. */
    suspend fun refresh(): Boolean = try {
        val json = requireApi().themes(LocalDate.now().toString())
        _state.value = ThemesState(loaded = true, themes = parseThemes(json))
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_CACHE, json.toString()).apply()
        true
    } catch (e: SyncApiException) {
        Log.w(TAG, "refresh failed", e)
        _state.value = _state.value.copy(loaded = true)
        false
    } catch (e: org.json.JSONException) {
        Log.w(TAG, "unreadable themes", e)
        false
    }

    suspend fun retire(clientId: String) { requireApi().setThemeStatus(clientId, "retire"); refresh() }

    suspend fun bringBack(clientId: String) { requireApi().setThemeStatus(clientId, "activate"); refresh() }

    suspend fun setDone(item: ThemeEntry, done: Boolean) {
        requireApi().setThemeItemDone(item.clientId, if (done) LocalDate.now().toString() else null)
        refresh()
    }

    /** A theme test, as something IdeaTestFlow can sit. */
    fun testSource(kind: String, target: String): TestSource = object : TestSource {
        private val path = "/api/themes/tests/$kind/${URLEncoder.encode(target, "UTF-8")}"
        override suspend fun start(): LoadedTest = parseLoadedTest(requireApi().startTest(path))
        override suspend fun answer(reviewClientId: String, questionClientId: String, chosenIndex: Int): Verdict =
            parseVerdict(requireApi().answerTest(path, reviewClientId, questionClientId, chosenIndex), chosenIndex)
        override suspend fun abandon(reviewClientId: String) {
            runCatching { api()?.abandonTest(path, reviewClientId) }.onFailure { Log.w(TAG, "abandon failed", it) }
        }
        override suspend fun submit(reviewClientId: String, testIndex: Int): TestOutcome =
            parseOutcome(requireApi().submitTest(path, reviewClientId, testIndex))
    }

    companion object {
        private const val TAG = "ThemeRepository"
        private const val PREFS = "anchor_themes"
        private const val KEY_CACHE = "themes_json"

        @Volatile
        private var instance: ThemeRepository? = null

        fun get(context: Context): ThemeRepository =
            instance ?: synchronized(this) {
                instance ?: ThemeRepository(context.applicationContext).also { instance = it }
            }

        private fun JSONObject.textOrNull(key: String): String? =
            if (isNull(key)) null else optString(key).ifBlank { null }

        private fun JSONArray.objects(): List<JSONObject> = (0 until length()).map { getJSONObject(it) }

        internal fun parseTest(json: JSONObject?): ThemeTest? {
            if (json == null) return null
            return ThemeTest(
                kind = json.optString("kind"),
                target = json.optString("target"),
                questionCount = json.optInt("questionCount"),
                ready = json.optString("state") == "ready",
                nextAvailableAt = if (json.isNull("nextAvailableAt")) null else json.optLong("nextAvailableAt"),
                testsTaken = json.optInt("testsTaken"),
                lastScore = if (json.isNull("lastScore")) null else json.optInt("lastScore"),
                lastOutOf = if (json.isNull("lastOutOf")) null else json.optInt("lastOutOf"),
                passScore = json.optInt("passScore", 8),
            )
        }

        private fun parseEntry(json: JSONObject) = ThemeEntry(
            clientId = json.getString("clientId"),
            kind = json.optString("kind"),
            title = json.optString("title"),
            author = json.textOrNull("author"),
            url = json.textOrNull("url"),
            minutes = if (json.isNull("minutes")) null else json.optDouble("minutes"),
            week = if (json.isNull("week")) null else json.optInt("week"),
            done = json.optBoolean("done"),
            doneOn = json.textOrNull("doneOn"),
            test = parseTest(json.optJSONObject("test")),
        )

        /** The reply of GET /api/themes. */
        internal fun parseThemes(json: JSONObject): List<Theme> =
            json.optJSONArray("themes")?.objects().orEmpty().map { t ->
                val roadmap = t.optJSONObject("roadmap") ?: JSONObject()
                val stepTests = t.optJSONObject("stepTests") ?: JSONObject()
                val levels = roadmap.optJSONArray("levels")?.objects().orEmpty()
                val block = t.textOrNull("blockTitle")
                Theme(
                    clientId = t.getString("clientId"),
                    title = t.optString("title"),
                    color = t.optString("color", "#c9a227"),
                    retired = t.optString("status") == "retired",
                    waiting = t.optBoolean("waiting"),
                    retiredAt = t.textOrNull("retiredAt"),
                    progress = t.optDouble("progress", 0.0).toFloat(),
                    summary = t.optString("summary"),
                    blockTitle = block,
                    motto = levels.firstOrNull { it.optString("title") == block }?.textOrNull("motto"),
                    steps = roadmap.optJSONArray("nodes")?.objects().orEmpty().map { n ->
                        val id = n.getString("clientId")
                        ThemeStep(
                            clientId = id,
                            title = n.optString("title"),
                            state = n.optString("state"),
                            bonus = n.optBoolean("bonus"),
                            test = parseTest(stepTests.optJSONObject(id)),
                        )
                    },
                    books = t.optJSONArray("books")?.objects().orEmpty().map { b ->
                        ThemeBook(parseEntry(b), b.optJSONArray("chapters")?.objects().orEmpty().map { parseEntry(it) })
                    },
                    videos = t.optJSONArray("videos")?.objects().orEmpty().map { parseEntry(it) },
                )
            }
    }
}

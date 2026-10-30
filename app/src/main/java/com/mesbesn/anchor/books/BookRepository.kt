package com.mesbesn.anchor.books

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
import java.time.LocalDate
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONObject

/** Where a book's exam stands; see bookExam in the website's lib/books.ts. */
enum class ExamState { LOCKED, COMING, READY, WAITING }

data class BookExam(val state: ExamState, val nextAvailableAt: Long?, val testsTaken: Int, val lastScore: Int?)

data class BookSummary(
    val slug: String,
    val number: Int,
    val title: String,
    val author: String,
    val level: String,
    val unit: String,
    val status: String,
    val pendingContents: String?,
    val sectionCount: Int,
    val completedCount: Int,
    val exam: BookExam,
) {
    val reading: Boolean get() = status == "reading"
    val startable: Boolean get() = pendingContents == null && (status == "unread" || status == "set_aside")
}

/** One chapter (or a group heading, [isGroup]) of the open book. */
data class Chapter(
    val ordinal: Int,
    val isGroup: Boolean,
    val label: String,
    val title: String,
    val blurb: String,
    /** "act" or "notice": what its habit would be. */
    val commitKind: String,
    /** "read", "lesson" or "done"; null before it is touched. */
    val step: String?,
    val complete: Boolean,
    val lesson: String?,
    val habit: String?,
)

data class BookDetail(val book: BookSummary, val chapters: List<Chapter>, val nextOrdinal: Int?) {
    val nextChapter: Chapter? get() = chapters.firstOrNull { it.ordinal == nextOrdinal }
}

data class BooksState(
    val loaded: Boolean = false,
    val shelf: List<BookSummary> = emptyList(),
    /** The book being read, with its chapters. Null when none is open. */
    val open: BookDetail? = null,
) {
    val readyExams: List<BookSummary> get() = shelf.filter { it.exam.state == ExamState.READY }
}

/**
 * The phone's Books page: the open book, its chapters, the shelf and the
 * exams. Fetched whole from the website when the page opens and after every
 * action, like Ideas and Goals, and held in memory rather than in the
 * database: every rule (one book at a time, read before the lesson, when an
 * exam opens) lives on the server, and each action is one call it checks.
 * Offline, the page shows what it last loaded and actions say why they failed.
 */
class BookRepository private constructor(private val context: Context) {

    private val authSettings = AuthSettings(context)
    private val _state = MutableStateFlow(BooksState())
    val state: StateFlow<BooksState> = _state.asStateFlow()

    private suspend fun api(): SyncApi? {
        val config = authSettings.snapshot()
        return if (config.isUsable) SyncApi(config.serverUrl, config.token) else null
    }

    private suspend fun requireApi(): SyncApi = api() ?: throw SyncApiException("Sign in to use Books.")

    /** Quiet on failure: the last state stays on screen. */
    suspend fun refresh(): Boolean = try {
        val api = requireApi()
        val shelf = parseShelf(api.books())
        val open = shelf.firstOrNull { it.reading }?.let { parseDetail(api.book(it.slug)) }
        _state.value = BooksState(loaded = true, shelf = shelf, open = open)
        true
    } catch (e: SyncApiException) {
        Log.w(TAG, "refresh failed", e)
        false
    }

    // Each action is one call, then a refresh so the page shows what the
    // server now says. Failures throw with the server's reason.

    suspend fun start(slug: String) { requireApi().setBookStatus(slug, "reading"); refresh() }

    suspend fun setAside(slug: String) { requireApi().setBookStatus(slug, "set_aside"); refresh() }

    suspend fun markRead(slug: String, ordinal: Int) {
        requireApi().markChapterRead(slug, ordinal, LocalDate.now().toString())
        refresh()
    }

    suspend fun saveLesson(slug: String, ordinal: Int, lesson: String, quote: String) {
        requireApi().saveChapterLesson(slug, ordinal, lesson.trim(), quote.trim())
        refresh()
    }

    suspend fun makeHabit(slug: String, ordinal: Int, cue: String, response: String) {
        requireApi().makeChapterHabit(slug, ordinal, cue.trim(), response.trim())
        refresh()
    }

    /** Closes the open book and returns what the server suggests reading next. */
    suspend fun finish(slug: String, closingNote: String): List<BookSummary> {
        val reply = requireApi().finishBook(slug, closingNote.trim())
        refresh()
        val next = reply.optJSONArray("next") ?: return emptyList()
        val bySlug = _state.value.shelf.associateBy { it.slug }
        return (0 until next.length()).mapNotNull { bySlug[next.getJSONObject(it).optString("slug")] }.take(3)
    }

    /** A finished book's exam, as something IdeaTestFlow can sit. */
    fun examSource(slug: String): TestSource = object : TestSource {
        private val path = "/api/books/$slug/exam"
        override suspend fun start(): LoadedTest = parseLoadedTest(requireApi().startTest(path))
        override suspend fun answer(reviewClientId: String, questionClientId: String, chosenIndex: Int): Verdict =
            parseVerdict(requireApi().answerTest(path, reviewClientId, questionClientId, chosenIndex), chosenIndex)
        override suspend fun abandon(reviewClientId: String) {
            runCatching { api()?.abandonTest(path, reviewClientId) }.onFailure { Log.w(TAG, "abandon failed", it) }
        }
        override suspend fun submit(reviewClientId: String, testIndex: Int): TestOutcome =
            parseOutcome(requireApi().submitTest(path, reviewClientId, testIndex))
    }

    /**
     * Exams that have opened and not been announced yet, marked announced as
     * they are returned. Keyed to the time each opened, so an exam is named
     * once rather than every hour, and named again when it comes back round.
     */
    fun takeUnannouncedExams(): List<BookSummary> {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val seen = prefs.getStringSet(KEY_ANNOUNCED, emptySet()).orEmpty()
        val ready = _state.value.readyExams
        val fresh = ready.filter { "${it.slug}@${it.exam.nextAvailableAt}" !in seen }
        if (fresh.isNotEmpty()) {
            // Only the current openings are kept, so the set stays one entry per book.
            prefs.edit().putStringSet(KEY_ANNOUNCED, ready.map { "${it.slug}@${it.exam.nextAvailableAt}" }.toSet()).apply()
        }
        return fresh
    }

    companion object {
        private const val TAG = "BookRepository"
        private const val PREFS = "anchor_books"
        private const val KEY_ANNOUNCED = "announced_exams"

        @Volatile
        private var instance: BookRepository? = null

        fun get(context: Context): BookRepository =
            instance ?: synchronized(this) {
                instance ?: BookRepository(context.applicationContext).also { instance = it }
            }

        internal fun parseSummary(json: JSONObject): BookSummary {
            val exam = json.optJSONObject("exam")
            return BookSummary(
                slug = json.getString("slug"),
                number = json.optInt("number"),
                title = json.optString("title"),
                author = json.optString("author"),
                level = json.optString("level"),
                unit = json.optString("unit", "chapter"),
                status = json.optString("status", "unread"),
                pendingContents = json.optString("pendingContents").takeIf { !json.isNull("pendingContents") && it.isNotBlank() },
                sectionCount = json.optInt("sectionCount"),
                completedCount = json.optInt("completedCount"),
                exam = BookExam(
                    state = when (exam?.optString("state")) {
                        "coming" -> ExamState.COMING
                        "ready" -> ExamState.READY
                        "waiting" -> ExamState.WAITING
                        else -> ExamState.LOCKED
                    },
                    nextAvailableAt = exam?.takeIf { !it.isNull("nextAvailableAt") }?.optLong("nextAvailableAt"),
                    testsTaken = exam?.optInt("testsTaken") ?: 0,
                    lastScore = exam?.takeIf { !it.isNull("lastScore") }?.optInt("lastScore"),
                ),
            )
        }

        internal fun parseShelf(json: JSONObject): List<BookSummary> {
            val books = json.optJSONArray("books") ?: return emptyList()
            return (0 until books.length()).map { parseSummary(books.getJSONObject(it)) }
        }

        internal fun parseDetail(json: JSONObject): BookDetail {
            val detail = json.getJSONObject("detail")
            val lessons = detail.optJSONArray("harvest")?.let { a ->
                (0 until a.length()).associate { a.getJSONObject(it).let { h -> h.optInt("sectionOrdinal") to h.optString("lesson") } }
            }.orEmpty()
            val habits = detail.optJSONArray("commits")?.let { a ->
                (0 until a.length()).associate {
                    a.getJSONObject(it).let { c ->
                        val cue = c.optString("cue").replace(Regex("^when\\s+", RegexOption.IGNORE_CASE), "")
                        val joiner = if (c.optString("kind") == "act") "I" else "I see it as"
                        c.optInt("sectionOrdinal") to "When $cue, $joiner ${c.optString("response")}"
                    }
                }
            }.orEmpty()
            val sections = detail.getJSONArray("sections")
            return BookDetail(
                book = parseSummary(detail.getJSONObject("book")),
                chapters = (0 until sections.length()).map { i ->
                    val s = sections.getJSONObject(i)
                    val ordinal = s.getInt("ordinal")
                    Chapter(
                        ordinal = ordinal,
                        isGroup = s.optString("kind") == "group",
                        label = s.optString("label"),
                        title = s.optString("title"),
                        blurb = s.optString("blurb"),
                        commitKind = s.optString("commitKind", "act"),
                        step = s.optString("step").takeIf { !s.isNull("step") && it.isNotBlank() },
                        complete = s.optBoolean("complete"),
                        lesson = lessons[ordinal],
                        habit = habits[ordinal],
                    )
                },
                nextOrdinal = if (detail.isNull("nextOrdinal")) null else detail.optInt("nextOrdinal"),
            )
        }
    }
}

package com.mesbesn.anchor.ideas

import android.content.Context
import android.util.Log
import com.mesbesn.anchor.auth.AuthSettings
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.data.Idea
import com.mesbesn.anchor.sync.SyncApi
import com.mesbesn.anchor.sync.SyncApiException
import java.util.UUID
import kotlinx.coroutines.flow.Flow

/** One question of a test, as it arrives: no answer key, options in server order. */
data class TestQuestion(
    val clientId: String,
    val stem: String,
    val options: List<String>,
)

data class LoadedTest(
    val testIndex: Int,
    val questions: List<TestQuestion>,
)

/** What one question turned out to be, once the server marked it. */
data class TestResult(
    val stem: String,
    val options: List<String>,
    val answerIndex: Int,
    val chosenIndex: Int,
    val correct: Boolean,
    val why: String,
)

/** One question's marking, as it comes back the instant it is answered. */
data class Verdict(
    val correct: Boolean,
    val chosenIndex: Int,
    val answerIndex: Int,
    val why: String,
)

data class TestOutcome(
    val score: Int,
    val passed: Boolean,
    val passScore: Int,
    val results: List<TestResult>,
) {
    val missed: List<TestResult> get() = results.filter { !it.correct }
}

/**
 * Reads the ideas and sits their tests.
 *
 * The phone's half of this feature is remembering, not learning: no playlist,
 * no video list, no way to mark one watched. That is the website's job, where
 * you actually are while watching. Here an idea is its notes, its state, and a
 * test when one is open.
 *
 * Nothing about the schedule is worked out on this device. The state is pulled
 * as the server computed it and stored so the notes and the countdown survive
 * being offline; the ten questions and the marking are fetched when you sit
 * down, which is the one moment you can be assumed to have a connection.
 */
class IdeaRepository private constructor(context: Context) {

    private val dao = AnchorDatabase.get(context).dao()
    private val authSettings = AuthSettings(context)

    fun ideas(): Flow<List<Idea>> = dao.allIdeas()

    fun idea(clientId: String): Flow<Idea?> = dao.ideaFlow(clientId)

    private suspend fun api(): SyncApi? {
        val auth = authSettings.snapshot()
        return if (auth.isUsable) SyncApi(auth.serverUrl, auth.token) else null
    }

    /**
     * Takes the server's view of every idea.
     *
     * Whole-list rather than paged: forty summaries is one small response, and
     * a summary has no seq to page on because it is computed rather than
     * stored. An idea the website no longer has is deleted here too — keeping
     * a dead one greyed out would invent a state the website does not have.
     *
     * Returns false when there is no account or the network is unreachable,
     * which is not an error worth showing: the stored copy is still good.
     */
    suspend fun refresh(): Boolean {
        val api = api() ?: return false
        return try {
            val payload = api.ideas()
            val array = payload.optJSONArray("ideas") ?: return false
            val seen = mutableListOf<String>()

            for (i in 0 until array.length()) {
                val json = array.getJSONObject(i)
                val clientId = json.getString("clientId")
                seen.add(clientId)
                val videos = json.optJSONArray("videos")
                val watched = (0 until (videos?.length() ?: 0))
                    .count { videos!!.getJSONObject(it).optBoolean("watched") }

                // notifiedFor belongs to this device, so it is carried across
                // rather than taken from the server, which has never heard of it.
                val existing = dao.idea(clientId)
                dao.putIdea(
                    Idea(
                        id = existing?.id ?: 0,
                        clientId = clientId,
                        title = json.getString("title"),
                        position = i,
                        notes = json.optString("notes", ""),
                        nextAvailableAt = if (json.isNull("nextAvailableAt")) {
                            null
                        } else {
                            json.getLong("nextAvailableAt")
                        },
                        videoCount = videos?.length() ?: 0,
                        watchedCount = watched,
                        testsTaken = json.optInt("testsTaken", 0),
                        lastScore = if (json.isNull("lastScore")) null else json.getInt("lastScore"),
                        notifiedFor = existing?.notifiedFor,
                    ),
                )
            }
            if (seen.isNotEmpty()) dao.deleteIdeasMissingFrom(seen)
            true
        } catch (e: SyncApiException) {
            Log.w(TAG, "idea refresh failed", e)
            false
        }
    }

    /** @throws SyncApiException when the test cannot be fetched. */
    suspend fun startTest(ideaClientId: String): LoadedTest {
        val api = api() ?: throw SyncApiException("Sign in to take a test.")
        val payload = api.ideaTest(ideaClientId)
        val array = payload.getJSONArray("questions")
        val questions = (0 until array.length()).map { i ->
            val json = array.getJSONObject(i)
            val options = json.getJSONArray("options")
            TestQuestion(
                clientId = json.getString("clientId"),
                stem = json.getString("stem"),
                options = (0 until options.length()).map { options.getString(it) },
            )
        }
        return LoadedTest(testIndex = payload.getInt("testIndex"), questions = questions)
    }

    /**
     * Answers one question and takes back its marking straight away.
     *
     * The correction is worth more here than in a summary at the end: it
     * arrives while you can still feel why you picked what you picked. The
     * server keeps the verdict as well as returning it, so the score filed at
     * the end is built from what was answered cold rather than from anything
     * this device sends back once it knows which answers were wrong.
     *
     * @throws SyncApiException when the answer cannot be marked.
     */
    suspend fun answer(
        ideaClientId: String,
        reviewClientId: String,
        questionClientId: String,
        chosenIndex: Int,
    ): Verdict {
        val api = api() ?: throw SyncApiException("Sign in to take a test.")
        val payload = api.answerIdeaQuestion(
            ideaClientId = ideaClientId,
            reviewClientId = reviewClientId,
            questionClientId = questionClientId,
            chosenIndex = chosenIndex,
        )
        return Verdict(
            correct = payload.getBoolean("correct"),
            chosenIndex = payload.optInt("chosenIndex", chosenIndex),
            answerIndex = payload.getInt("answerIndex"),
            why = payload.optString("why", ""),
        )
    }

    /**
     * Leaves a test unfinished, which costs nothing.
     *
     * The answers so far are deleted and the idea stays exactly where it was,
     * still open, its schedule untouched. Best-effort: if the call cannot be
     * made, the rows are simply never read, because a test is filed against
     * its own sitting id.
     */
    suspend fun abandon(ideaClientId: String, reviewClientId: String) {
        runCatching { api()?.abandonIdeaTest(ideaClientId, reviewClientId) }
            .onFailure { Log.w(TAG, "abandon failed", it) }
    }

    /**
     * Files the finished test and takes back the marking.
     *
     * [reviewClientId] is minted once per sitting and reused on a retry, so a
     * dropped reply followed by a second attempt records one test rather than
     * two. Counting it twice would move every later due time.
     *
     * @throws SyncApiException when the test cannot be recorded.
     */
    suspend fun submitTest(
        ideaClientId: String,
        reviewClientId: String,
        testIndex: Int,
    ): TestOutcome {
        val api = api() ?: throw SyncApiException("Sign in to take a test.")
        val payload = api.submitIdeaTest(
            ideaClientId = ideaClientId,
            reviewClientId = reviewClientId,
            testIndex = testIndex,
        )

        // The reply carries the idea's recomputed state, so the phone does not
        // have to work out what finishing a test did to the schedule.
        payload.optJSONObject("idea")?.let { updated ->
            val existing = dao.idea(ideaClientId)
            if (existing != null) {
                val nextAt = if (updated.isNull("nextAvailableAt")) null else updated.getLong("nextAvailableAt")
                dao.putIdea(
                    existing.copy(
                        nextAvailableAt = nextAt,
                        testsTaken = updated.optInt("testsTaken", existing.testsTaken),
                        lastScore = if (updated.isNull("lastScore")) null else updated.getInt("lastScore"),
                        // The announcement is spent. Clearing it lets the next
                        // opening raise one of its own.
                        notifiedFor = null,
                    ),
                )
            }
        }

        val results = payload.getJSONArray("results")
        return TestOutcome(
            score = payload.getInt("score"),
            passed = payload.getBoolean("passed"),
            passScore = payload.optInt("passScore", 8),
            results = (0 until results.length()).map { i ->
                val json = results.getJSONObject(i)
                val options = json.getJSONArray("options")
                TestResult(
                    stem = json.getString("stem"),
                    options = (0 until options.length()).map { options.getString(it) },
                    answerIndex = json.getInt("answerIndex"),
                    chosenIndex = json.optInt("chosenIndex", -1),
                    correct = json.getBoolean("correct"),
                    why = json.optString("why", ""),
                )
            },
        )
    }

    companion object {
        private const val TAG = "IdeaRepository"

        @Volatile
        private var instance: IdeaRepository? = null

        fun get(context: Context): IdeaRepository =
            instance ?: synchronized(this) {
                instance ?: IdeaRepository(context.applicationContext).also { instance = it }
            }

        fun newReviewClientId(): String = UUID.randomUUID().toString()

        /** "in 3 days", "in 4 hours" — coarse, because the exact minute is noise. */
        fun waitLabel(millis: Long): String {
            if (millis <= 0) return "now"
            val minutes = Math.round(millis / 60_000.0)
            if (minutes < 60) return "in $minutes minute${if (minutes == 1L) "" else "s"}"
            val hours = Math.round(millis / 3_600_000.0)
            if (hours < 48) return "in $hours hour${if (hours == 1L) "" else "s"}"
            val days = Math.round(millis / 86_400_000.0)
            return "in $days day${if (days == 1L) "" else "s"}"
        }
    }
}

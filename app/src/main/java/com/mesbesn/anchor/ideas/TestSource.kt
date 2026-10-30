package com.mesbesn.anchor.ideas

import org.json.JSONObject

/**
 * Something that can be sat: an idea's test, or a finished book's exam. Both
 * are ten questions marked one at a time on the server and filed whole at the
 * end, in the same request and reply shapes, so one flow and one pair of
 * screens (IdeaTestFlow) sit either.
 */
interface TestSource {
    /** @throws com.mesbesn.anchor.sync.SyncApiException when it cannot be fetched or is not open. */
    suspend fun start(): LoadedTest

    /** @throws com.mesbesn.anchor.sync.SyncApiException when the answer cannot be marked. */
    suspend fun answer(reviewClientId: String, questionClientId: String, chosenIndex: Int): Verdict

    /** Throws an unfinished sitting away. Best-effort. */
    suspend fun abandon(reviewClientId: String)

    /** @throws com.mesbesn.anchor.sync.SyncApiException when it cannot be recorded. */
    suspend fun submit(reviewClientId: String, testIndex: Int): TestOutcome
}

fun parseLoadedTest(payload: JSONObject): LoadedTest {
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

fun parseVerdict(payload: JSONObject, chosenIndex: Int): Verdict = Verdict(
    correct = payload.getBoolean("correct"),
    chosenIndex = payload.optInt("chosenIndex", chosenIndex),
    answerIndex = payload.getInt("answerIndex"),
    why = payload.optString("why", ""),
)

fun parseOutcome(payload: JSONObject): TestOutcome {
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

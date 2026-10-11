package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import com.mesbesn.anchor.ideas.IdeaRepository
import com.mesbesn.anchor.ideas.LoadedTest
import com.mesbesn.anchor.ideas.TestOutcome
import com.mesbesn.anchor.ideas.Verdict
import com.mesbesn.anchor.sync.SyncApiException
import kotlinx.coroutines.launch

/**
 * Sitting one test, start to finish.
 *
 * The state lives here rather than in the view model because it belongs to the
 * sitting, not to the app: leaving halfway through should lose it, and it now
 * loses it on the server too — quitting deletes the answers given so far, so
 * a half-done test is no test rather than a bad score.
 *
 * [reviewClientId] is minted once and survives configuration changes, so a
 * rotation mid-test cannot turn one sitting into two records.
 */
@Composable
fun IdeaTestFlow(
    ideaClientId: String,
    title: String,
    onFinished: () -> Unit,
) {
    val context = LocalContext.current
    val repository = remember { IdeaRepository.get(context) }
    val scope = rememberCoroutineScope()

    val reviewClientId = rememberSaveable(ideaClientId) { IdeaRepository.newReviewClientId() }
    var test by remember { mutableStateOf<LoadedTest?>(null) }
    var answered by rememberSaveable(ideaClientId) { mutableStateOf(0) }
    var verdict by remember { mutableStateOf<Verdict?>(null) }
    var outcome by remember { mutableStateOf<TestOutcome?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var marking by remember { mutableStateOf(false) }

    LaunchedEffect(ideaClientId) {
        if (test != null) return@LaunchedEffect
        try {
            test = repository.startTest(ideaClientId)
        } catch (e: SyncApiException) {
            error = e.message
        }
    }

    // A shuffle per sitting, so a question met three times cannot be answered
    // from the shape of the list rather than from the material. Keyed to the
    // sitting so redrawing does not reshuffle under a half-read question.
    val orders = remember(test) {
        test?.questions?.map { question -> question.options.indices.shuffled() } ?: emptyList()
    }

    fun finish() {
        val loaded = test ?: return
        marking = true
        error = null
        scope.launch {
            try {
                outcome = repository.submitTest(
                    ideaClientId = ideaClientId,
                    reviewClientId = reviewClientId,
                    testIndex = loaded.testIndex,
                )
            } catch (e: SyncApiException) {
                error = e.message
            } finally {
                marking = false
            }
        }
    }

    fun answer(optionIndex: Int) {
        val loaded = test ?: return
        val question = loaded.questions.getOrNull(answered) ?: return
        marking = true
        error = null
        scope.launch {
            try {
                verdict = repository.answer(
                    ideaClientId = ideaClientId,
                    reviewClientId = reviewClientId,
                    questionClientId = question.clientId,
                    chosenIndex = optionIndex,
                )
            } catch (e: SyncApiException) {
                error = e.message
            } finally {
                marking = false
            }
        }
    }

    fun next() {
        val loaded = test ?: return
        verdict = null
        answered += 1
        if (answered == loaded.questions.size) finish()
    }

    /** Quitting throws the sitting away rather than banking it as a score. */
    fun quit() {
        scope.launch { repository.abandon(ideaClientId, reviewClientId) }
        onFinished()
    }

    val finished = outcome
    if (finished != null) {
        IdeaTestResultScreen(outcome = finished, onDone = onFinished)
        return
    }

    val loaded = test
    if (loaded == null) {
        Box(
            Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background),
            contentAlignment = Alignment.Center,
        ) {
            if (error == null) {
                androidx.compose.material3.CircularProgressIndicator(color = com.mesbesn.anchor.ui.theme.Gold)
            } else {
                Text(
                    error ?: "",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        return
    }

    IdeaTestScreen(
        title = title,
        question = loaded.questions.getOrNull(answered),
        order = orders.getOrNull(answered) ?: emptyList(),
        index = answered,
        total = loaded.questions.size,
        // Marking one answer keeps the question on screen; it is only the
        // wait after the tenth that has nothing left to show.
        marking = marking && verdict == null && answered >= loaded.questions.size,
        verdict = verdict,
        error = error,
        onAnswer = { optionIndex -> answer(optionIndex) },
        onNext = { next() },
        onRetry = { finish() },
        onQuit = { quit() },
    )
}

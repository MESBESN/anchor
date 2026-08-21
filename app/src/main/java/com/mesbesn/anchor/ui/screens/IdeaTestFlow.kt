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
import com.mesbesn.anchor.sync.SyncApiException
import kotlinx.coroutines.launch

/**
 * Sitting one test, start to finish.
 *
 * The state lives here rather than in the view model because it belongs to the
 * sitting, not to the app: leaving halfway through should lose it, which is
 * exactly what the doc means by nothing counting until all ten are answered.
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
    var chosen by rememberSaveable(ideaClientId) { mutableStateOf(listOf<Int>()) }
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

    fun submit(answers: List<Int>) {
        val loaded = test ?: return
        marking = true
        error = null
        scope.launch {
            try {
                outcome = repository.submitTest(
                    ideaClientId = ideaClientId,
                    reviewClientId = reviewClientId,
                    testIndex = loaded.testIndex,
                    answers = loaded.questions.mapIndexed { i, question ->
                        question.clientId to answers[i]
                    },
                )
            } catch (e: SyncApiException) {
                error = e.message
            } finally {
                marking = false
            }
        }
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
            Text(
                error ?: "Loading…",
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        return
    }

    val index = chosen.size
    IdeaTestScreen(
        title = title,
        question = loaded.questions.getOrNull(index),
        order = orders.getOrNull(index) ?: emptyList(),
        index = index,
        total = loaded.questions.size,
        marking = marking,
        error = error,
        onAnswer = { optionIndex ->
            val next = chosen + optionIndex
            chosen = next
            if (next.size == loaded.questions.size) submit(next)
        },
        onRetry = { submit(chosen) },
        onQuit = onFinished,
    )
}

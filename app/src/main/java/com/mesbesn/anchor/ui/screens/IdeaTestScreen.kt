package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mesbesn.anchor.ideas.TestOutcome
import com.mesbesn.anchor.ideas.TestQuestion
import com.mesbesn.anchor.ideas.Verdict
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.theme.Ember
import com.mesbesn.anchor.ui.theme.Gold

/**
 * One question at a time, marked the moment it is answered.
 *
 * Until an answer is given the four options are drawn identically on purpose.
 * Any styling that separates them — a highlight, a letter in bolder type, one
 * sitting apart — gives away more than the words do, and the whole point of
 * the exercise is that the words are all you get.
 *
 * Afterwards the opposite is true: the list stops being a choice and becomes
 * a correction, naming the right option beside the one that was picked. That
 * is where the learning is, and it only works while the guess is still fresh.
 */
@Composable
fun IdeaTestScreen(
    title: String,
    question: TestQuestion?,
    order: List<Int>,
    index: Int,
    total: Int,
    marking: Boolean,
    verdict: Verdict?,
    error: String?,
    onAnswer: (Int) -> Unit,
    onNext: () -> Unit,
    onRetry: () -> Unit,
    onQuit: () -> Unit,
) {
    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .padding(horizontal = 20.dp)
            .verticalScroll(rememberScrollState()),
    ) {
        Spacer(Modifier.height(16.dp))
        Text(
            title,
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(4.dp))

        if (question == null || marking) {
            // The last answer is chosen before the marking comes back, so for
            // that moment there is no next question to draw.
            Text(
                if (error == null) "Marking…" else "That did not send.",
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (error != null) {
                Spacer(Modifier.height(12.dp))
                Text(error, style = MaterialTheme.typography.bodyMedium, color = Ember)
                Spacer(Modifier.height(16.dp))
                Text(
                    "Try again",
                    style = MaterialTheme.typography.titleMedium,
                    color = Gold,
                    modifier = Modifier.clickable(onClick = onRetry).padding(vertical = 12.dp),
                )
            }
            return@Column
        }

        Text(
            "Question ${index + 1} of $total",
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(16.dp))
        Text(question.stem, style = MaterialTheme.typography.titleLarge)
        Spacer(Modifier.height(24.dp))

        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            order.forEach { optionIndex ->
                val isAnswer = verdict != null && optionIndex == verdict.answerIndex
                val isChosen = verdict != null && optionIndex == verdict.chosenIndex
                val tint = when {
                    isAnswer -> Gold
                    isChosen -> Ember
                    else -> MaterialTheme.colorScheme.onBackground
                }
                Text(
                    question.options[optionIndex],
                    style = MaterialTheme.typography.bodyLarge,
                    color = if (verdict != null && !isAnswer && !isChosen) {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    } else {
                        tint
                    },
                    fontWeight = if (isAnswer) FontWeight.SemiBold else FontWeight.Normal,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .border(
                            1.dp,
                            when {
                                isAnswer -> Gold
                                isChosen -> Ember
                                else -> MaterialTheme.colorScheme.outlineVariant
                            },
                            RoundedCornerShape(10.dp),
                        )
                        // Answered is answered. Letting a second tap through
                        // would let the correction be traded for a better mark.
                        .clickable(enabled = verdict == null) { onAnswer(optionIndex) }
                        .padding(16.dp),
                )
            }
        }

        if (verdict != null) {
            Spacer(Modifier.height(20.dp))
            Text(
                if (verdict.correct) "Right" else "Wrong",
                style = MaterialTheme.typography.titleMedium,
                color = if (verdict.correct) Gold else Ember,
            )
            if (verdict.why.isNotBlank()) {
                Spacer(Modifier.height(6.dp))
                Text(
                    verdict.why,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Spacer(Modifier.height(12.dp))
            Text(
                if (index + 1 == total) "Finish" else "Next",
                style = MaterialTheme.typography.titleMedium,
                color = Gold,
                modifier = Modifier.clickable(onClick = onNext).padding(vertical = 12.dp),
            )
        }

        Spacer(Modifier.height(24.dp))
        Text(
            "Stop — an unfinished test is thrown away, not scored",
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.clickable(onClick = onQuit).padding(vertical = 8.dp),
        )
        Spacer(Modifier.height(32.dp))
    }
}

/**
 * The score, and every question that was missed.
 *
 * Only the misses are listed. A question you answered right needs nothing said
 * about it, and a full list would bury the four that actually want reading.
 */
@Composable
fun IdeaTestResultScreen(outcome: TestOutcome, onDone: () -> Unit) {
    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .padding(horizontal = 20.dp)
            .verticalScroll(rememberScrollState()),
    ) {
        Spacer(Modifier.height(24.dp))
        Text(
            "${outcome.score} of ${outcome.results.size}",
            style = MaterialTheme.typography.headlineMedium,
            color = if (outcome.passed) Gold else MaterialTheme.colorScheme.onBackground,
        )
        Spacer(Modifier.height(6.dp))
        Text(
            if (outcome.passed) {
                "That clears the bar — the gap widens."
            } else {
                "Below ${outcome.passScore}, so this one comes back on the same gap."
            },
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        if (outcome.missed.isNotEmpty()) {
            Spacer(Modifier.height(28.dp))
            SectionLabel("What you missed")
            Spacer(Modifier.height(12.dp))
            outcome.missed.forEach { result ->
                Text(result.stem, style = MaterialTheme.typography.bodyLarge)
                Spacer(Modifier.height(6.dp))
                if (result.chosenIndex in result.options.indices) {
                    Text(
                        "You said: ${result.options[result.chosenIndex]}",
                        style = MaterialTheme.typography.bodyMedium,
                        color = Ember,
                    )
                }
                Text(
                    result.options[result.answerIndex],
                    style = MaterialTheme.typography.bodyMedium,
                    color = Gold,
                    fontWeight = FontWeight.SemiBold,
                )
                if (result.why.isNotBlank()) {
                    Spacer(Modifier.height(4.dp))
                    Text(
                        result.why,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Spacer(Modifier.height(20.dp))
            }
        }

        Spacer(Modifier.height(8.dp))
        Text(
            "Done",
            style = MaterialTheme.typography.titleMedium,
            color = Gold,
            modifier = Modifier.clickable(onClick = onDone).padding(vertical = 12.dp),
        )
        Spacer(Modifier.height(32.dp))
    }
}

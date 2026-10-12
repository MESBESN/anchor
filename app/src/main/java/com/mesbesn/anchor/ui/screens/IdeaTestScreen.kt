package com.mesbesn.anchor.ui.screens

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Cancel
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mesbesn.anchor.ideas.TestOutcome
import com.mesbesn.anchor.ideas.TestQuestion
import com.mesbesn.anchor.ideas.Verdict
import com.mesbesn.anchor.ui.AnchorBar
import com.mesbesn.anchor.ui.Buzz
import com.mesbesn.anchor.ui.Confetti
import com.mesbesn.anchor.ui.Lip
import com.mesbesn.anchor.ui.LipButton
import com.mesbesn.anchor.ui.Motion
import com.mesbesn.anchor.ui.RollingText
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.rememberBuzz
import com.mesbesn.anchor.ui.theme.Ember
import com.mesbesn.anchor.ui.theme.Gold
import com.mesbesn.anchor.ui.theme.GoldFace
import kotlin.math.roundToInt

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
    val buzz = rememberBuzz()
    LaunchedEffect(verdict) {
        if (verdict != null) buzz(if (verdict.correct) Buzz.Confirm else Buzz.Reject)
    }

    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        Column(
            Modifier
                .fillMaxSize()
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
            Spacer(Modifier.height(10.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                // Answered questions count, so the bar moves the moment you answer.
                AnchorBar(
                    (index + if (verdict != null) 1 else 0).toFloat() / total.coerceAtLeast(1),
                    modifier = Modifier.weight(1f),
                    height = 14.dp,
                )
                Spacer(Modifier.width(12.dp))
                RollingText(
                    "${(index + 1).coerceAtMost(total)}/$total",
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Spacer(Modifier.height(24.dp))

            if (question == null || marking) {
                // The last answer is chosen before the marking comes back, so for
                // that moment there is no next question to draw.
                Text(
                    if (error == null) "Marking…" else "That did not send.",
                    style = MaterialTheme.typography.headlineSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (error != null) {
                    Spacer(Modifier.height(12.dp))
                    Text(error, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error)
                    Spacer(Modifier.height(20.dp))
                    LipButton("Try again", onClick = onRetry, modifier = Modifier.fillMaxWidth())
                }
                return@Column
            }

            AnimatedContent(
                targetState = index,
                transitionSpec = {
                    (slideInHorizontally(Motion.settle()) { it / 3 } + fadeIn(tween(200))) togetherWith
                        (slideOutHorizontally(Motion.settle()) { -it / 3 } + fadeOut(tween(120)))
                },
                label = "question",
            ) { shownIndex ->
                // A question that has moved on is drawn from its own index, so
                // the outgoing one does not flash the incoming text.
                if (shownIndex != index) return@AnimatedContent
                Column {
                    Text(question.stem, style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.onBackground)
                    Spacer(Modifier.height(24.dp))

                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        order.forEach { optionIndex ->
                            Option(
                                text = question.options[optionIndex],
                                isAnswer = verdict != null && optionIndex == verdict.answerIndex,
                                isChosen = verdict != null && optionIndex == verdict.chosenIndex,
                                answered = verdict != null,
                                // Answered is answered. Letting a second tap through
                                // would let the correction be traded for a better mark.
                                onClick = { if (verdict == null) onAnswer(optionIndex) },
                            )
                        }
                    }
                }
            }

            Spacer(Modifier.height(24.dp))
            Text(
                "Stop — an unfinished test is thrown away, not scored",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.clickable(onClick = onQuit).padding(vertical = 12.dp),
            )
            // Room for the verdict sheet, so it never covers an option.
            Spacer(Modifier.height(if (verdict != null) 240.dp else 32.dp))
        }

        AnimatedVisibility(
            visible = verdict != null,
            modifier = Modifier.align(Alignment.BottomCenter),
            enter = slideInVertically(Motion.settle()) { it } + fadeIn(tween(120)),
            exit = slideOutVertically(tween(180)) { it } + fadeOut(tween(180)),
        ) {
            val shown = verdict
            if (shown != null) VerdictSheet(shown, last = index + 1 == total, onNext = onNext)
        }
    }
}

/**
 * One option. Before the answer every option looks the same -- see above --
 * and afterwards the right one turns gold and a wrong pick turns ember.
 */
@Composable
private fun Option(text: String, isAnswer: Boolean, isChosen: Boolean, answered: Boolean, onClick: () -> Unit) {
    val face by animateColorAsState(
        when {
            isAnswer -> MaterialTheme.colorScheme.primaryContainer
            isChosen -> MaterialTheme.colorScheme.errorContainer
            else -> MaterialTheme.colorScheme.surface
        },
        tween(200),
        label = "option-face",
    )
    val edge by animateColorAsState(
        when {
            isAnswer -> GoldFace
            isChosen -> Ember
            else -> MaterialTheme.colorScheme.outline
        },
        tween(200),
        label = "option-edge",
    )
    Lip(
        Modifier.fillMaxWidth().graphicsLayer { alpha = if (answered && !isAnswer && !isChosen) 0.55f else 1f },
        face = face,
        edge = edge,
        depth = 4.dp,
        onClick = onClick,
        enabled = !answered,
        buzz = Buzz.Tap,
    ) {
        Text(
            text,
            style = MaterialTheme.typography.bodyLarge,
            color = when {
                isAnswer -> MaterialTheme.colorScheme.onPrimaryContainer
                isChosen -> MaterialTheme.colorScheme.onErrorContainer
                else -> MaterialTheme.colorScheme.onSurface
            },
            fontWeight = if (isAnswer) FontWeight.SemiBold else FontWeight.Normal,
            modifier = Modifier.fillMaxWidth().padding(18.dp),
        )
    }
}

/** The verdict rises from the bottom, tinted by how it went, with the way on. */
@Composable
private fun VerdictSheet(verdict: Verdict, last: Boolean, onNext: () -> Unit) {
    val tint = if (verdict.correct) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.errorContainer
    val ink = if (verdict.correct) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onErrorContainer
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp))
            .background(tint)
            .navigationBarsPadding()
            .padding(horizontal = 20.dp, vertical = 20.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(
                if (verdict.correct) Icons.Rounded.CheckCircle else Icons.Rounded.Cancel,
                contentDescription = null,
                tint = if (verdict.correct) Gold else MaterialTheme.colorScheme.error,
                modifier = Modifier.size(28.dp),
            )
            Spacer(Modifier.width(10.dp))
            Text(
                if (verdict.correct) "Right" else "Not quite",
                style = MaterialTheme.typography.headlineSmall,
                color = ink,
            )
        }
        if (verdict.why.isNotBlank()) {
            Spacer(Modifier.height(8.dp))
            Text(verdict.why, style = MaterialTheme.typography.bodyMedium, color = ink)
        }
        Spacer(Modifier.height(16.dp))
        LipButton(if (last) "Finish" else "Next", onClick = onNext, modifier = Modifier.fillMaxWidth())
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
    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
    Column(
        Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(horizontal = 20.dp)
            .verticalScroll(rememberScrollState()),
    ) {
        Spacer(Modifier.height(32.dp))
        // The score counts up to itself.
        val counted = remember { Animatable(0f) }
        LaunchedEffect(outcome) { counted.animateTo(outcome.score.toFloat(), tween(700, easing = FastOutSlowInEasing)) }
        Text(
            "${counted.value.roundToInt()} of ${outcome.results.size}",
            style = MaterialTheme.typography.displayMedium,
            color = if (outcome.passed) Gold else MaterialTheme.colorScheme.onBackground,
        )
        Spacer(Modifier.height(12.dp))
        AnchorBar(
            outcome.score.toFloat() / outcome.results.size.coerceAtLeast(1),
            color = if (outcome.passed) GoldFace else Ember,
            height = 14.dp,
        )
        Spacer(Modifier.height(12.dp))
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
                Text(result.stem, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onBackground)
                Spacer(Modifier.height(6.dp))
                if (result.chosenIndex in result.options.indices) {
                    Text(
                        "You said: ${result.options[result.chosenIndex]}",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.error,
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
        LipButton("Done", onClick = onDone, modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(32.dp))
    }
    if (outcome.passed) Confetti(trigger = 1)
    }
}

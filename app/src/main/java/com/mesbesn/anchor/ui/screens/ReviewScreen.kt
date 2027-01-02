package com.mesbesn.anchor.ui.screens

import com.mesbesn.anchor.ui.PhotoAskCard
import com.mesbesn.anchor.ui.PhotoQuote
import com.mesbesn.anchor.ui.rememberPhotoPicker
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.togetherWith
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.graphics.graphicsLayer
import com.mesbesn.anchor.ui.AnchorBar
import com.mesbesn.anchor.ui.Buzz
import com.mesbesn.anchor.ui.Lip
import com.mesbesn.anchor.ui.LipButton
import com.mesbesn.anchor.ui.Motion
import com.mesbesn.anchor.ui.theme.GoldFace
import com.mesbesn.anchor.ui.theme.GoldLip
import com.mesbesn.anchor.ui.theme.OnGold
import kotlinx.coroutines.delay
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mesbesn.anchor.data.Entry
import com.mesbesn.anchor.review.Schedule
import com.mesbesn.anchor.ui.EmptyState
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.formatDay
import com.mesbesn.anchor.ui.theme.Gold
import com.mesbesn.anchor.ui.theme.QuoteStyle

/**
 * Recall first, then reveal, then rate. The quote stays hidden until you say
 * you are ready — the pause is the whole point of the exercise.
 */
@Composable
fun ReviewScreen(
    entry: Entry?,
    onRate: (Long, Int) -> Unit,
    onBack: () -> Unit,
    onPickPhoto: (Long, android.net.Uri) -> Unit = { _, _ -> },
) {
    if (entry == null) {
        Column(
            Modifier.fillMaxSize().statusBarsPadding(),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            EmptyState(
                title = "Nothing waiting",
                body = "The next lesson arrives an hour after your last one.",
            )
            LipButton("Go back", onClick = onBack, secondary = true)
        }
        return
    }

    var revealed by remember(entry.id) { mutableStateOf(false) }
    var rated by remember(entry.id) { mutableStateOf<Int?>(null) }
    // A beat to see your answer land before the screen closes.
    LaunchedEffect(rated) {
        val r = rated ?: return@LaunchedEffect
        delay(650)
        onRate(entry.id, r)
    }

    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp)
            .navigationBarsPadding(),
    ) {
        Spacer(Modifier.height(16.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            SectionLabel("Written ${formatDay(entry.createdAt)}")
            Spacer(Modifier.weight(1f))
            SectionLabel("${entry.appearances + 1} of ${Schedule.MAX_APPEARANCES}")
        }
        Spacer(Modifier.height(10.dp))
        // How far along its ladder this lesson is, the way a lesson's progress
        // bar reads: it steps forward as soon as you rate.
        AnchorBar((entry.appearances + if (rated != null) 1 else 0).toFloat() / Schedule.MAX_APPEARANCES, height = 12.dp)

        // An entry without a photo asks for one every time it comes up,
        // until it has one.
        if (!entry.hasPhoto) {
            val pickPhoto = rememberPhotoPicker { onPickPhoto(entry.id, it) }
            Spacer(Modifier.height(20.dp))
            PhotoAskCard(onPick = pickPhoto)
            Spacer(Modifier.height(8.dp))
        }

        Spacer(Modifier.height(if (entry.hasPhoto) 28.dp else 20.dp))

        AnimatedContent(
            targetState = revealed,
            transitionSpec = {
                (fadeIn(tween(300, delayMillis = 80)) + slideInVertically(Motion.settle()) { it / 10 }) togetherWith
                    fadeOut(tween(150))
            },
            label = "reveal",
        ) { open ->
            if (!open) {
                RecallPrompt(entry = entry, onReady = { revealed = true })
            } else {
                Revealed(entry = entry, rated = rated, onRate = { if (rated == null) rated = it })
            }
        }

        Spacer(Modifier.height(40.dp))
    }
}

/**
 * The quote is the cue; the lesson is what you are trying to retrieve.
 *
 * Hiding both showed you a date and asked you to remember something with
 * nothing to remember it from, which tests nothing. The quote is the handle
 * you filed the lesson under, so it is what you get — and the lesson, the
 * thing you actually want to keep, stays behind the reveal where recalling it
 * costs you the effort that makes it stick.
 */
@Composable
private fun RecallPrompt(entry: Entry, onReady: () -> Unit) {
    Column(
        Modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        PhotoQuote(entry) { colors ->
            Text(
                "\u201c${entry.quote}\u201d",
                style = QuoteStyle,
                textAlign = TextAlign.Center,
                color = colors.text,
                modifier = Modifier.fillMaxWidth(),
            )
            entry.quoteAuthor?.let {
                Spacer(Modifier.height(12.dp))
                Text(
                    "\u2014 $it",
                    style = MaterialTheme.typography.bodyMedium,
                    textAlign = TextAlign.Center,
                    color = colors.subtle,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }

        Spacer(Modifier.height(40.dp))

        Text(
            "What was the lesson?",
            style = MaterialTheme.typography.headlineMedium,
            textAlign = TextAlign.Center,
            color = MaterialTheme.colorScheme.onBackground,
        )
        Spacer(Modifier.height(14.dp))
        Text(
            "Take a moment. Say it to yourself before you look.",
            style = MaterialTheme.typography.bodyMedium,
            textAlign = TextAlign.Center,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        Spacer(Modifier.height(48.dp))

        LipButton("I'm ready", onClick = onReady, modifier = Modifier.fillMaxWidth())
    }
}

@Composable
private fun Revealed(entry: Entry, rated: Int?, onRate: (Int) -> Unit) {
    run {
        Column(Modifier.fillMaxWidth()) {
            PhotoQuote(entry) { colors ->
                Text(
                    "“${entry.quote}”",
                    style = QuoteStyle,
                    color = colors.text,
                )
                entry.quoteAuthor?.let {
                    Spacer(Modifier.height(12.dp))
                    Text(
                        "— $it",
                        style = MaterialTheme.typography.bodyLarge,
                        color = colors.subtle,
                    )
                }
            }

            Spacer(Modifier.height(36.dp))
            SectionLabel("The lesson")
            Spacer(Modifier.height(10.dp))
            Text(
                entry.lesson,
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onBackground,
            )

            entry.whatHappened?.let {
                Spacer(Modifier.height(28.dp))
                SectionLabel("What happened")
                Spacer(Modifier.height(8.dp))
                Text(
                    it,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            entry.whatIFelt?.let {
                Spacer(Modifier.height(20.dp))
                SectionLabel("What you felt")
                Spacer(Modifier.height(8.dp))
                Text(
                    it,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            Spacer(Modifier.height(48.dp))
            SectionLabel("Where does it sit with you now?")
            Spacer(Modifier.height(16.dp))

            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                RatingButton(1, "Still hits hard", rated, Modifier.weight(1f)) { onRate(1) }
                RatingButton(2, "Settling", rated, Modifier.weight(1f)) { onRate(2) }
                RatingButton(3, "Part of me", rated, Modifier.weight(1f)) { onRate(3) }
            }
            AnimatedVisibility(
                visible = rated != null,
                enter = fadeIn(tween(200)) + slideInVertically(Motion.pop()) { it },
            ) {
                Text(
                    "Noted. It will come back when it is due.",
                    style = MaterialTheme.typography.titleSmall,
                    color = Gold,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth().padding(top = 20.dp),
                )
            }
        }
    }
}

@Composable
private fun RatingButton(
    value: Int,
    label: String,
    rated: Int?,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val chosen = rated == value
    val scale = remember { Animatable(1f) }
    LaunchedEffect(chosen) {
        if (chosen) {
            scale.snapTo(0.85f)
            scale.animateTo(1f, Motion.pop())
        }
    }
    Lip(
        modifier.graphicsLayer {
            scaleX = scale.value
            scaleY = scale.value
            alpha = if (rated != null && !chosen) 0.45f else 1f
        },
        face = if (chosen) GoldFace else MaterialTheme.colorScheme.surface,
        edge = if (chosen) GoldLip else MaterialTheme.colorScheme.outline,
        outlined = !chosen,
        depth = 4.dp,
        onClick = onClick,
        enabled = rated == null,
        buzz = Buzz.Confirm,
    ) {
        Column(
            Modifier.fillMaxWidth().padding(vertical = 18.dp, horizontal = 8.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                value.toString(),
                style = MaterialTheme.typography.displaySmall,
                color = if (chosen) OnGold else Gold,
            )
            Spacer(Modifier.height(8.dp))
            Text(
                label,
                style = MaterialTheme.typography.labelSmall,
                textAlign = TextAlign.Center,
                color = if (chosen) OnGold else MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

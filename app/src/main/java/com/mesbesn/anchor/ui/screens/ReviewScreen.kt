package com.mesbesn.anchor.ui.screens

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
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mesbesn.anchor.data.Entry
import com.mesbesn.anchor.review.Schedule
import com.mesbesn.anchor.ui.EmptyState
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.formatDay
import com.mesbesn.anchor.ui.theme.AnchorTheme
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
            TextButton(onClick = onBack) { Text("Go back", color = AnchorTheme.colors.accentInk) }
        }
        return
    }

    var revealed by remember(entry.id) { mutableStateOf(false) }

    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp)
            .navigationBarsPadding(),
    ) {
        Spacer(Modifier.height(20.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            SectionLabel("Written ${formatDay(entry.createdAt)}")
            Spacer(Modifier.weight(1f))
            SectionLabel("${entry.appearances + 1} of ${Schedule.MAX_APPEARANCES}")
        }

        Spacer(Modifier.height(56.dp))

        if (!revealed) {
            RecallPrompt(entry = entry, onReady = { revealed = true })
        } else {
            Revealed(entry = entry, onRate = { onRate(entry.id, it) })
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
        Text(
            "\u201c${entry.quote}\u201d",
            style = QuoteStyle,
            textAlign = TextAlign.Center,
            color = MaterialTheme.colorScheme.onBackground,
        )
        entry.quoteAuthor?.let {
            Spacer(Modifier.height(12.dp))
            Text(
                "\u2014 $it",
                style = MaterialTheme.typography.bodyMedium,
                textAlign = TextAlign.Center,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        Spacer(Modifier.height(40.dp))

        Text(
            "What was the lesson?",
            fontFamily = FontFamily.Serif,
            fontSize = 26.sp,
            lineHeight = 34.sp,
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

        Button(
            onClick = onReady,
            modifier = Modifier.fillMaxWidth().height(54.dp),
            shape = RoundedCornerShape(16.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = AnchorTheme.colors.ink,
                contentColor = AnchorTheme.colors.textInverse,
            ),
        ) {
            Text("I'm ready", style = MaterialTheme.typography.labelLarge)
        }
    }
}

@Composable
private fun Revealed(entry: Entry, onRate: (Int) -> Unit) {
    AnimatedVisibility(
        visible = true,
        enter = fadeIn(tween(400)) + slideInVertically(tween(400)) { it / 12 },
        exit = fadeOut(),
    ) {
        Column(Modifier.fillMaxWidth()) {
            Text(
                "“${entry.quote}”",
                style = QuoteStyle,
                color = MaterialTheme.colorScheme.onBackground,
            )
            entry.quoteAuthor?.let {
                Spacer(Modifier.height(12.dp))
                Text(
                    "— $it",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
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
                RatingButton(1, "Still hits hard", Modifier.weight(1f)) { onRate(1) }
                RatingButton(2, "Settling", Modifier.weight(1f)) { onRate(2) }
                RatingButton(3, "Part of me", Modifier.weight(1f)) { onRate(3) }
            }
        }
    }
}

@Composable
private fun RatingButton(
    value: Int,
    label: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Column(
        modifier
            .clip(RoundedCornerShape(16.dp))
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(16.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 18.dp, horizontal = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            value.toString(),
            fontFamily = FontFamily.Serif,
            fontSize = 30.sp,
            color = AnchorTheme.colors.accentInk,
        )
        Spacer(Modifier.height(8.dp))
        Text(
            label,
            style = MaterialTheme.typography.labelSmall,
            textAlign = TextAlign.Center,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

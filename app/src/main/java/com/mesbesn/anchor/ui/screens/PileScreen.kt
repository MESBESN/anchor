package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.ui.unit.dp
import com.mesbesn.anchor.data.Entry
import com.mesbesn.anchor.ui.theme.QuoteStyleSmall

/**
 * Everything written down and not taken on.
 *
 * A clever person learns from their own mistakes; the pile is where the rest
 * of it comes from — a sentence you agreed with rather than a mistake you paid
 * for. Nothing here is scheduled and nothing here is counted.
 *
 * The silence is the feature. The failure mode of learning from other people
 * is hoarding, and a pile that nagged would be one you emptied carelessly to
 * make it stop. So there is no badge on the way in, no "12 waiting", and no
 * reminder — you come here when you want something, or you do not come.
 *
 * Committing to one happens on the website, where there is a keyboard: taking
 * a lesson on means writing what it is for, and the phone would only offer a
 * button that skipped that.
 */
@Composable
fun PileScreen(
    pile: List<Entry>,
    onBack: () -> Unit,
) {
    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 16.dp),
    ) {
        Text(
            "Back",
            style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.clickable(onClick = onBack),
        )
        Spacer(Modifier.height(20.dp))

        Text(
            "Pile",
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onBackground,
        )
        Spacer(Modifier.height(4.dp))
        Text(
            "Written down, not taken on. Nothing here is scheduled.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(20.dp))

        if (pile.isEmpty()) {
            Text(
                "Nothing waiting.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        pile.forEach { entry ->
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(MaterialTheme.colorScheme.surface)
                    .padding(16.dp),
            ) {
                Text(
                    entry.quote,
                    style = QuoteStyleSmall,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                entry.quoteAuthor?.takeIf { it.isNotBlank() }?.let { author ->
                    Spacer(Modifier.height(6.dp))
                    Text(
                        author,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                if (entry.lesson.isNotBlank()) {
                    Spacer(Modifier.height(10.dp))
                    Text(
                        entry.lesson,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onBackground,
                    )
                }
            }
            Spacer(Modifier.height(10.dp))
        }
    }
}

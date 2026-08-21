package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mesbesn.anchor.data.Idea
import com.mesbesn.anchor.ideas.IdeaRepository
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.theme.Gold

/**
 * The ideas, and which of them is ready.
 *
 * Two states reach the screen and no more: ready, or waiting with a time on
 * it. An idea still being watched shows its count and nothing else, because
 * the watching happens on the website and there is nothing to do about it
 * here. The thing this feature fights is inconsistency, and a screen that
 * offered more to look at would be a way of not sitting the test.
 */
@Composable
fun IdeasScreen(
    ideas: List<Idea>,
    now: Long,
    onOpen: (String) -> Unit,
    onBack: () -> Unit,
) {
    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .padding(horizontal = 20.dp),
    ) {
        Spacer(Modifier.height(12.dp))
        Text(
            "Back",
            style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.clickable(onClick = onBack).padding(vertical = 8.dp),
        )
        Spacer(Modifier.height(4.dp))
        Text("Ideas", style = MaterialTheme.typography.headlineMedium)

        val ready = ideas.count { it.availableAt(now) }
        Spacer(Modifier.height(4.dp))
        Text(
            if (ready == 0) {
                "Nothing to answer for yet."
            } else if (ready == 1) {
                "1 idea is ready."
            } else {
                "$ready ideas are ready."
            },
            style = MaterialTheme.typography.bodyMedium,
            color = if (ready > 0) Gold else MaterialTheme.colorScheme.onSurfaceVariant,
        )

        Spacer(Modifier.height(16.dp))
        LazyColumn(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            items(ideas, key = { it.clientId }) { idea ->
                IdeaRow(idea = idea, now = now, onClick = { onOpen(idea.clientId) })
            }
            item { Spacer(Modifier.height(32.dp)) }
        }
    }
}

@Composable
private fun IdeaRow(idea: Idea, now: Long, onClick: () -> Unit) {
    val ready = idea.availableAt(now)
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            idea.title,
            style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onBackground,
            modifier = Modifier.weight(1f),
        )
        Spacer(Modifier.width(12.dp))
        Text(
            when {
                ready -> "Ready"
                idea.watching -> "${idea.watchedCount} of ${idea.videoCount}"
                else -> IdeaRepository.waitLabel(idea.nextAvailableAt!! - now)
            },
            style = MaterialTheme.typography.labelMedium,
            color = if (ready) Gold else MaterialTheme.colorScheme.onSurfaceVariant,
            fontWeight = if (ready) FontWeight.SemiBold else FontWeight.Normal,
        )
    }
}

/**
 * One idea: its notes, and a test when one is open.
 *
 * There is no playlist here and no way to tick a video off. That is not an
 * omission — following a learning path is a thing you do at a desk, and
 * putting it on the phone would turn a recall companion into a second place
 * to manage YouTube.
 */
@Composable
fun IdeaDetailScreen(
    idea: Idea,
    now: Long,
    onStartTest: () -> Unit,
    onBack: () -> Unit,
    scroll: ScrollState,
) {
    val ready = idea.availableAt(now)
    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .padding(horizontal = 20.dp)
            .verticalScroll(scroll),
    ) {
        Spacer(Modifier.height(12.dp))
        Text(
            "Ideas",
            style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.clickable(onClick = onBack).padding(vertical = 8.dp),
        )
        Spacer(Modifier.height(4.dp))
        Text(idea.title, style = MaterialTheme.typography.headlineMedium)
        Spacer(Modifier.height(16.dp))

        when {
            ready -> {
                Text(
                    "Start the test",
                    style = MaterialTheme.typography.titleMedium,
                    color = Gold,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(onClick = onStartTest)
                        .padding(vertical = 14.dp),
                )
                Text(
                    "Ten questions.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            idea.watching -> Text(
                "Watch the ${idea.videoCount} videos on the website first — " +
                    "${idea.watchedCount} ticked off so far.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            else -> Text(
                buildString {
                    append("Next test ")
                    append(IdeaRepository.waitLabel(idea.nextAvailableAt!! - now))
                    append(".")
                    idea.lastScore?.let { append("  Last score $it of 10.") }
                },
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        if (idea.notes.isNotBlank()) {
            Spacer(Modifier.height(28.dp))
            SectionLabel("Notes")
            Spacer(Modifier.height(8.dp))
            // The website writes these with markdown emphasis; the phone reads
            // them as plain text rather than carrying a renderer for two stars.
            idea.notes.split("\n\n").forEach { paragraph ->
                Text(
                    paragraph.replace("**", "").trim(),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onBackground,
                )
                Spacer(Modifier.height(10.dp))
            }
        }

        Spacer(Modifier.height(40.dp))
    }
}

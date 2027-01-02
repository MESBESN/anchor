package com.mesbesn.anchor.ui.screens

import com.mesbesn.anchor.ui.ScreenHeader
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.mesbesn.anchor.data.Entry
import com.mesbesn.anchor.review.Schedule
import com.mesbesn.anchor.ui.ProgressBar
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.formatDay
import com.mesbesn.anchor.ui.theme.QuoteStyle
import com.mesbesn.anchor.ui.PhotoAskCard
import com.mesbesn.anchor.ui.PhotoQuote
import com.mesbesn.anchor.ui.rememberPhotoPicker

@Composable
fun EntryDetailScreen(entry: Entry?, onBack: () -> Unit, onPickPhoto: (android.net.Uri) -> Unit = {}) {
    if (entry == null) return
    val pickPhoto = rememberPhotoPicker(onPickPhoto)

    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp)
            .navigationBarsPadding(),
    ) {
        ScreenHeader(title = null, onBack = onBack, modifier = Modifier.padding(top = 8.dp))

        Spacer(Modifier.height(12.dp))
        if (!entry.hasPhoto) {
            PhotoAskCard(onPick = pickPhoto, title = "Add a photo", body = "The quote will sit on it, in its colours.")
            Spacer(Modifier.height(16.dp))
        }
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
        if (entry.hasPhoto) {
            TextButton(onClick = pickPhoto) {
                Text("Change photo", color = MaterialTheme.colorScheme.onSurfaceVariant)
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
            Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        entry.whatIFelt?.let {
            Spacer(Modifier.height(20.dp))
            SectionLabel("What you felt")
            Spacer(Modifier.height(8.dp))
            Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }

        Spacer(Modifier.height(36.dp))
        SectionLabel("Journey")
        Spacer(Modifier.height(12.dp))
        ProgressBar(entry.appearances, Modifier.fillMaxWidth())
        Spacer(Modifier.height(12.dp))
        Text(
            "Seen ${entry.appearances} of ${Schedule.MAX_APPEARANCES} times " +
                "since ${formatDay(entry.createdAt)}.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        entry.retirementNote?.let {
            Spacer(Modifier.height(28.dp))
            SectionLabel("One last word")
            Spacer(Modifier.height(8.dp))
            Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }

        Spacer(Modifier.height(48.dp))
    }
}

package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.background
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mesbesn.anchor.data.Entry
import com.mesbesn.anchor.data.Review
import com.mesbesn.anchor.review.Schedule
import com.mesbesn.anchor.ui.ProgressBar
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.formatDay
import com.mesbesn.anchor.ui.theme.Ember
import com.mesbesn.anchor.ui.theme.Gold
import com.mesbesn.anchor.ui.theme.QuoteStyle

@Composable
fun EntryDetailScreen(entry: Entry?, reviews: List<Review>, onBack: () -> Unit) {
    if (entry == null) return

    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp)
            .navigationBarsPadding(),
    ) {
        TextButton(onClick = onBack) {
            Text("← Back", color = MaterialTheme.colorScheme.onSurfaceVariant)
        }

        Spacer(Modifier.height(20.dp))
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
        ProgressBar(entry.appearances)
        Spacer(Modifier.height(14.dp))
        Row {
            Text(
                "${entry.scoreSum}",
                fontFamily = FontFamily.Serif,
                fontSize = 26.sp,
                color = Gold,
            )
            Spacer(Modifier.width(10.dp))
            Column {
                Text(
                    "points",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Text(
                    "seen ${entry.appearances} of ${Schedule.MAX_APPEARANCES} " +
                        "since ${formatDay(entry.createdAt)}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        if (reviews.isNotEmpty()) {
            Spacer(Modifier.height(24.dp))
            SectionLabel("Every rating you gave it")
            Spacer(Modifier.height(12.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                reviews.forEach { review ->
                    Box(
                        Modifier
                            .size(30.dp)
                            .clip(CircleShape)
                            .background(
                                when (review.rating) {
                                    1 -> Ember
                                    2 -> Gold.copy(alpha = 0.7f)
                                    else -> Gold
                                },
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            review.rating.toString(),
                            style = MaterialTheme.typography.labelSmall,
                            color = androidx.compose.ui.graphics.Color.Black,
                        )
                    }
                }
            }
        }

        entry.retirementNote?.let {
            Spacer(Modifier.height(28.dp))
            SectionLabel("One last word")
            Spacer(Modifier.height(8.dp))
            Box(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(MaterialTheme.colorScheme.surface)
                    .padding(16.dp),
            ) {
                Text(
                    it,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        Spacer(Modifier.height(48.dp))
    }
}

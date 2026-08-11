package com.mesbesn.anchor.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mesbesn.anchor.data.Entry
import com.mesbesn.anchor.review.Schedule
import com.mesbesn.anchor.ui.theme.AnchorTheme
import com.mesbesn.anchor.ui.theme.QuoteStyleSmall
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

private val dayFormat = DateTimeFormatter.ofPattern("d MMM yyyy")

fun formatDay(millis: Long): String =
    Instant.ofEpochMilli(millis).atZone(ZoneId.systemDefault()).format(dayFormat)

/** A slim 20-segment bar showing how far an entry has walked its ladder. */
@Composable
fun ProgressBar(appearances: Int, modifier: Modifier = Modifier) {
    Row(
        modifier = modifier.height(3.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        repeat(Schedule.MAX_APPEARANCES) { index ->
            Box(
                Modifier
                    .weight(1f)
                    .height(3.dp)
                    .clip(RoundedCornerShape(2.dp))
                    .background(
                        // Readable accent: how many pips are filled is the
                        // information here, so it cannot be a pale wash against
                        // the unfilled ones.
                        if (index < appearances) AnchorTheme.colors.accentInk
                        else MaterialTheme.colorScheme.outlineVariant,
                    ),
            )
        }
    }
}

@Composable
fun SectionLabel(text: String, modifier: Modifier = Modifier) {
    Text(
        text = text.uppercase(),
        style = MaterialTheme.typography.labelSmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = modifier,
    )
}

/**
 * One entry in a list. [showQuote] picks which face of the pair leads — the
 * Quotes tab leads with the quote, the Lessons tab with the lesson.
 */
@Composable
fun EntryCard(
    entry: Entry,
    showQuote: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(MaterialTheme.colorScheme.surface)
            .border(
                1.dp,
                MaterialTheme.colorScheme.outlineVariant,
                RoundedCornerShape(18.dp),
            )
            .clickable(onClick = onClick)
            .padding(18.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            SectionLabel(if (showQuote) "Quote" else "Lesson")
            Spacer(Modifier.weight(1f))
            if (entry.retired) {
                Icon(
                    Icons.Outlined.AutoAwesome,
                    contentDescription = "Retired",
                    tint = AnchorTheme.colors.accentInk,
                    modifier = Modifier.size(14.dp),
                )
                Spacer(Modifier.width(6.dp))
            }
            Text(
                text = "${entry.appearances}/${Schedule.MAX_APPEARANCES}",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        Spacer(Modifier.height(10.dp))

        if (showQuote) {
            Text(
                text = "“${entry.quote}”",
                style = QuoteStyleSmall,
                color = MaterialTheme.colorScheme.onSurface,
            )
            entry.quoteAuthor?.let {
                Spacer(Modifier.height(6.dp))
                Text(
                    text = "— $it",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        } else {
            Text(
                text = entry.lesson,
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurface,
            )
        }

        Spacer(Modifier.height(14.dp))
        ProgressBar(entry.appearances, Modifier.fillMaxWidth())
        Spacer(Modifier.height(10.dp))
        Text(
            text = formatDay(entry.createdAt),
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

/** The call to action shown whenever a review is waiting to be rated. */
@Composable
fun ReviewBanner(onClick: () -> Unit, modifier: Modifier = Modifier) {
    Row(
        modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(AnchorTheme.colors.highlight)
            .clickable(onClick = onClick)
            .padding(horizontal = 20.dp, vertical = 18.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(
                "A lesson is waiting",
                style = MaterialTheme.typography.titleMedium,
                color = AnchorTheme.colors.onHighlight,
                fontWeight = FontWeight.SemiBold,
            )
            Spacer(Modifier.height(2.dp))
            Text(
                "Try to recall it before you open it",
                style = MaterialTheme.typography.bodyMedium,
                color = AnchorTheme.colors.onHighlight.copy(alpha = 0.7f),
            )
        }
        Box(
            Modifier
                .size(34.dp)
                .clip(CircleShape)
                .background(AnchorTheme.colors.onHighlight.copy(alpha = 0.12f)),
            contentAlignment = Alignment.Center,
        ) {
            Text("→", fontSize = 18.sp, color = AnchorTheme.colors.onHighlight)
        }
    }
}

/** Warns that a review notification would not actually reach the user right now. */
@Composable
fun NotificationsBlockedBanner(onClick: () -> Unit, modifier: Modifier = Modifier) {
    Row(
        modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(MaterialTheme.colorScheme.errorContainer)
            .clickable(onClick = onClick)
            .padding(horizontal = 20.dp, vertical = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(
                "Notifications are off",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onErrorContainer,
                fontWeight = FontWeight.SemiBold,
            )
            Spacer(Modifier.height(2.dp))
            Text(
                "Reviews are queuing up but nothing will ping you. Tap to fix it in Settings.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onErrorContainer,
            )
        }
    }
}

@Composable
fun EmptyState(title: String, body: String, modifier: Modifier = Modifier) {
    Column(
        modifier.fillMaxWidth().padding(horizontal = 32.dp, vertical = 64.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            title,
            style = MaterialTheme.typography.displaySmall,
            color = MaterialTheme.colorScheme.onSurface,
        )
        Spacer(Modifier.height(10.dp))
        Text(
            body,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

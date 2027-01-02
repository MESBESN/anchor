package com.mesbesn.anchor.ui

import androidx.compose.foundation.background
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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.sp
import androidx.compose.ui.unit.dp
import com.mesbesn.anchor.data.Entry
import com.mesbesn.anchor.review.Schedule
import com.mesbesn.anchor.ui.theme.Gold
import com.mesbesn.anchor.ui.theme.GoldFace
import com.mesbesn.anchor.ui.theme.GoldLip
import com.mesbesn.anchor.ui.theme.OnGold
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
        modifier = modifier.height(5.dp),
        horizontalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        repeat(Schedule.MAX_APPEARANCES) { index ->
            Box(
                Modifier
                    .weight(1f)
                    .height(5.dp)
                    .clip(CircleShape)
                    .background(
                        if (index < appearances) GoldFace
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
        // Capitals want air between them; the same style in a sentence does not.
        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold, fontSize = 11.sp, letterSpacing = 1.sp),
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
    AnchorCard(modifier, onClick = onClick) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            SectionLabel(if (showQuote) "Quote" else "Lesson")
            Spacer(Modifier.weight(1f))
            if (entry.retired) {
                Icon(
                    Icons.Rounded.AutoAwesome,
                    contentDescription = "Retired",
                    tint = Gold,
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

        Row(verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f)) {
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
            }
            if (entry.hasCachedPhoto()) {
                Spacer(Modifier.width(12.dp))
                PhotoThumb(entry)
            }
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
    Lip(
        modifier.fillMaxWidth(),
        face = GoldFace,
        edge = GoldLip,
        depth = 4.dp,
        outlined = false,
        onClick = onClick,
        buzz = Buzz.Tap,
    ) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 18.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text(
                    "A lesson is waiting",
                    style = MaterialTheme.typography.titleMedium,
                    color = OnGold,
                )
                Spacer(Modifier.height(2.dp))
                Text(
                    "Try to recall it before you open it",
                    style = MaterialTheme.typography.bodyMedium,
                    color = OnGold.copy(alpha = 0.7f),
                )
            }
            Box(
                Modifier
                    .size(36.dp)
                    .clip(CircleShape)
                    .background(OnGold.copy(alpha = 0.12f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    Icons.AutoMirrored.Rounded.ArrowForward,
                    contentDescription = null,
                    tint = OnGold,
                    modifier = Modifier.size(20.dp),
                )
            }
        }
    }
}

/** Warns that a review notification would not actually reach the user right now. */
@Composable
fun NotificationsBlockedBanner(onClick: () -> Unit, modifier: Modifier = Modifier) {
    Lip(
        modifier.fillMaxWidth(),
        face = MaterialTheme.colorScheme.errorContainer,
        edge = MaterialTheme.colorScheme.error.copy(alpha = 0.5f),
        outlined = false,
        onClick = onClick,
    ) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 16.dp)) {
            Text(
                "Notifications are off",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onErrorContainer,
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
            style = MaterialTheme.typography.headlineMedium,
            color = MaterialTheme.colorScheme.onSurface,
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(10.dp))
        Text(
            body,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
        )
    }
}

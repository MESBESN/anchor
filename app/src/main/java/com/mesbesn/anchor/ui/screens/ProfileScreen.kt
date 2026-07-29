package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mesbesn.anchor.data.Entry
import com.mesbesn.anchor.review.Schedule
import com.mesbesn.anchor.ui.AnchorUiState
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.formatDay
import com.mesbesn.anchor.ui.theme.Cream
import com.mesbesn.anchor.ui.theme.Ember
import com.mesbesn.anchor.ui.theme.Gold
import com.mesbesn.anchor.ui.theme.QuoteStyleSmall
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

private val clockFormat = DateTimeFormatter.ofPattern("HH:mm")

/**
 * Everything the app knows about you, in one place: totals, the queue's current
 * state, which lessons you have carried furthest, and which ones still cut.
 */
@Composable
fun ProfileScreen(
    ui: AnchorUiState,
    onBack: () -> Unit,
    onOpen: (Long) -> Unit,
) {
    val counts = ui.ratingCounts
    val heaviest = ui.byPoints.firstOrNull()

    LazyColumn(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding(),
        contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 4.dp, bottom = 48.dp),
    ) {
        item {
            TextButton(onClick = onBack) {
                Text("← Back", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Spacer(Modifier.height(8.dp))
            Text(
                "Where things stand",
                fontFamily = FontFamily.Serif,
                fontSize = 30.sp,
                color = MaterialTheme.colorScheme.onBackground,
            )
            Spacer(Modifier.height(24.dp))
        }

        // ---- totals ----------------------------------------------------
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Stat("Kept", ui.entries.size.toString(), Modifier.weight(1f))
                Stat("Reviews", ui.state.globalCount.toString(), Modifier.weight(1f))
                Stat("Part of you", ui.retired.size.toString(), Modifier.weight(1f))
            }
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Stat("Today", ui.reviewsToday.toString(), Modifier.weight(1f))
                Stat(
                    "Average",
                    if (ui.reviews.isEmpty()) "—" else String.format("%.2f", ui.averageRating),
                    Modifier.weight(1f),
                )
                Stat("Still owed", ui.appearancesRemaining.toString(), Modifier.weight(1f))
            }
            Spacer(Modifier.height(28.dp))
        }

        // ---- the queue right now ---------------------------------------
        item {
            SectionLabel("The queue")
            Spacer(Modifier.height(10.dp))
            QueueCard(ui)
            Spacer(Modifier.height(28.dp))
        }

        // ---- the heaviest one ------------------------------------------
        if (heaviest != null) {
            item {
                SectionLabel("Carried heaviest")
                Spacer(Modifier.height(4.dp))
                Text(
                    "The lesson that has collected the most points across all its returns.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(12.dp))
                HeaviestCard(heaviest, onClick = { onOpen(heaviest.id) })
                Spacer(Modifier.height(28.dp))
            }
        }

        // ---- how you have been rating ----------------------------------
        if (ui.reviews.isNotEmpty()) {
            item {
                SectionLabel("How you have been rating")
                Spacer(Modifier.height(4.dp))
                Text(
                    "1 still hits hard · 2 settling · 3 part of me",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(16.dp))
                DistributionRow(counts)
                Spacer(Modifier.height(28.dp))
            }
        }

        // ---- full ranking ----------------------------------------------
        item {
            SectionLabel("Every lesson by points")
            Spacer(Modifier.height(4.dp))
            Text(
                "Points are the sum of every rating a lesson has ever received, so a " +
                    "high total means it has been carried far, not that it hurt most. " +
                    "The average beside it is the truer measure of where it sits.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(16.dp))
        }

        if (ui.byPoints.isEmpty()) {
            item {
                Text(
                    "Nothing rated yet. This fills in as lessons come back to you.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        items(ui.byPoints, key = { it.id }) { entry ->
            RankRow(entry, onClick = { onOpen(entry.id) })
        }

        // ---- the ladder -------------------------------------------------
        item {
            Spacer(Modifier.height(28.dp))
            SectionLabel("The ladder")
            Spacer(Modifier.height(4.dp))
            Text(
                "Gaps are counted in reviews, not days. After each return a lesson " +
                    "waits this many reviews before the next one:",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(12.dp))
            Text(
                Schedule.ladder().joinToString("  ·  "),
                style = MaterialTheme.typography.bodyMedium,
                color = Gold,
            )
            Spacer(Modifier.height(16.dp))
            Text(
                "One lesson at a time, never more than one an hour, and the next only " +
                    "unlocks once you have rated the last. Nothing stacks up while you " +
                    "are away.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun QueueCard(ui: AnchorUiState) {
    val pending = ui.pending
    val unlockAt = ui.nextUnlockAt

    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(16.dp))
            .padding(18.dp),
    ) {
        when {
            pending != null -> {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Dot(Gold)
                    Spacer(Modifier.width(10.dp))
                    Text(
                        "One lesson is waiting to be rated",
                        style = MaterialTheme.typography.titleMedium,
                        color = Cream,
                    )
                }
                Spacer(Modifier.height(8.dp))
                Text(
                    "Nothing else will arrive until you answer it.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            unlockAt == null || unlockAt == 0L -> {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Dot(MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.width(10.dp))
                    Text(
                        "Ready for the next one",
                        style = MaterialTheme.typography.titleMedium,
                        color = Cream,
                    )
                }
            }

            else -> {
                val time = Instant.ofEpochMilli(unlockAt)
                    .atZone(ZoneId.systemDefault()).format(clockFormat)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Dot(Ember)
                    Spacer(Modifier.width(10.dp))
                    Text(
                        "Next unlocks at $time",
                        style = MaterialTheme.typography.titleMedium,
                        color = Cream,
                    )
                }
                Spacer(Modifier.height(8.dp))
                Text(
                    "An hour has to pass after each rating.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        Spacer(Modifier.height(16.dp))
        Box(
            Modifier.fillMaxWidth().height(1.dp)
                .background(MaterialTheme.colorScheme.outlineVariant),
        )
        Spacer(Modifier.height(14.dp))
        Text(
            "${ui.active.size} in rotation · ${ui.appearancesRemaining} returns still to come",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun Dot(color: androidx.compose.ui.graphics.Color) {
    Box(Modifier.size(8.dp).clip(CircleShape).background(color))
}

@Composable
private fun HeaviestCard(entry: Entry, onClick: () -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(Gold.copy(alpha = 0.10f))
            .border(1.dp, Gold.copy(alpha = 0.5f), RoundedCornerShape(18.dp))
            .clickable(onClick = onClick)
            .padding(20.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(
                Icons.Outlined.AutoAwesome,
                contentDescription = null,
                tint = Gold,
                modifier = Modifier.size(16.dp),
            )
            Spacer(Modifier.width(8.dp))
            Text(
                "${entry.scoreSum} points over ${entry.appearances} returns",
                style = MaterialTheme.typography.labelSmall,
                color = Gold,
            )
        }
        Spacer(Modifier.height(14.dp))
        Text(
            "“${entry.quote}”",
            style = QuoteStyleSmall,
            color = Cream,
        )
        entry.quoteAuthor?.let {
            Spacer(Modifier.height(8.dp))
            Text(
                "— $it",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Spacer(Modifier.height(14.dp))
        Text(
            "Kept ${formatDay(entry.createdAt)}",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

/** Three stacked bars: how often you reached for 1, 2 and 3. */
@Composable
private fun DistributionRow(counts: List<Int>) {
    val total = counts.sum().coerceAtLeast(1)
    val labels = listOf("1  still hits hard", "2  settling", "3  part of me")
    val colors = listOf(Ember, Gold.copy(alpha = 0.75f), Gold)

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        labels.forEachIndexed { index, label ->
            val count = counts[index]
            Column {
                Row {
                    Text(
                        label,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                    Spacer(Modifier.weight(1f))
                    Text(
                        "$count  ·  ${count * 100 / total}%",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Spacer(Modifier.height(6.dp))
                Box(
                    Modifier
                        .fillMaxWidth()
                        .height(8.dp)
                        .clip(RoundedCornerShape(4.dp))
                        .background(MaterialTheme.colorScheme.surfaceVariant),
                ) {
                    if (count > 0) {
                        Box(
                            Modifier
                                .fillMaxWidth(count.toFloat() / total)
                                .height(8.dp)
                                .clip(RoundedCornerShape(4.dp))
                                .background(colors[index]),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun RankRow(entry: Entry, onClick: () -> Unit) {
    val average = entry.scoreSum.toFloat() / entry.appearances
    val fraction = ((average - 1f) / 2f).coerceIn(0f, 1f)
    val maxPoints = Schedule.MAX_APPEARANCES * 3

    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 10.dp),
    ) {
        Row(verticalAlignment = Alignment.Top) {
            Text(
                "${entry.scoreSum}",
                fontFamily = FontFamily.Serif,
                fontSize = 22.sp,
                color = Gold,
                modifier = Modifier.width(46.dp),
            )
            Column(Modifier.weight(1f)) {
                Text(
                    entry.lesson,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(8.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        Modifier
                            .weight(1f)
                            .height(6.dp)
                            .clip(RoundedCornerShape(3.dp))
                            .background(MaterialTheme.colorScheme.surfaceVariant),
                    ) {
                        Box(
                            Modifier
                                .fillMaxWidth(
                                    (entry.scoreSum.toFloat() / maxPoints).coerceIn(0.02f, 1f),
                                )
                                .height(6.dp)
                                .clip(RoundedCornerShape(3.dp))
                                .background(if (fraction < 0.5f) Ember else Gold),
                        )
                    }
                    Spacer(Modifier.width(12.dp))
                    Text(
                        "avg ${String.format("%.1f", average)}  ·  ${entry.appearances}/20",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}

@Composable
private fun Stat(label: String, value: String, modifier: Modifier = Modifier) {
    Column(
        modifier
            .clip(RoundedCornerShape(16.dp))
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(16.dp))
            .padding(vertical = 16.dp, horizontal = 12.dp),
    ) {
        Text(
            value,
            fontFamily = FontFamily.Serif,
            fontSize = 24.sp,
            color = Gold,
        )
        Spacer(Modifier.height(4.dp))
        Text(
            label,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

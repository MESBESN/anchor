package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mesbesn.anchor.data.MoneyEntry
import com.mesbesn.anchor.data.Subscription
import com.mesbesn.anchor.money.formatMoney
import com.mesbesn.anchor.money.summarize
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.theme.Gold
import java.time.YearMonth

/**
 * The Money tab: this month at a glance, the way into the subscription
 * calendar and the cards, and every entry newest first.
 *
 * Entries can be removed (long-press), unlike lessons: a mistyped amount is a
 * typo, not a piece of the past, and money that cannot be corrected cannot be
 * trusted.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun MoneyScreen(
    entries: List<MoneyEntry>,
    subscriptions: List<Subscription>,
    reminderOn: Boolean,
    contentPadding: PaddingValues,
    onToggleReminder: (Boolean) -> Unit,
    onOpenCalendar: () -> Unit,
    onOpenCards: () -> Unit,
    onDelete: (Long) -> Unit,
) {
    val month = YearMonth.now()
    val summary = summarize(entries, subscriptions, month)
    var toDelete by remember { mutableStateOf<MoneyEntry?>(null) }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = 20.dp,
            end = 20.dp,
            top = contentPadding.calculateTopPadding() + 8.dp,
            bottom = contentPadding.calculateBottomPadding() + 24.dp,
        ),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(MaterialTheme.colorScheme.surface)
                    .padding(18.dp),
            ) {
                SectionLabel("This month")
                Spacer(Modifier.height(6.dp))
                Text(
                    formatMoney(summary.net),
                    fontFamily = FontFamily.Serif,
                    fontSize = 32.sp,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                Spacer(Modifier.height(14.dp))
                Row(Modifier.fillMaxWidth()) {
                    Figure("In", formatMoney(summary.income), IncomeGreen, Modifier.weight(1f))
                    Figure("Out", formatMoney(summary.spent), MaterialTheme.colorScheme.onSurface, Modifier.weight(1f))
                    Figure("Subscriptions", formatMoney(summary.subscriptions), Gold, Modifier.weight(1f))
                }
            }
        }

        item {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                LinkTile("Subscription calendar", onOpenCalendar, Modifier.weight(1f))
                LinkTile("Cards & cashback", onOpenCards, Modifier.weight(1f))
            }
        }

        item {
            Row(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(MaterialTheme.colorScheme.surface)
                    .clickable { onToggleReminder(!reminderOn) }
                    .padding(14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text("Daily reminder", style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurface)
                    Spacer(Modifier.height(2.dp))
                    Text(
                        "One nudge a day, at your reminder hour, only if you have noted nothing yet.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Text(
                    if (reminderOn) "On" else "Off",
                    style = MaterialTheme.typography.labelLarge,
                    color = if (reminderOn) Gold else MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        item {
            Spacer(Modifier.height(8.dp))
            SectionLabel("Noted")
        }

        if (entries.isEmpty()) {
            item {
                Text(
                    "Nothing yet. Tap + to note the first one.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        items(entries, key = { it.id }) { entry ->
            Row(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(MaterialTheme.colorScheme.surface)
                    .combinedClickable(onClick = {}, onLongClick = { toDelete = entry })
                    .padding(14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        entry.category,
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Spacer(Modifier.height(3.dp))
                    Text(
                        listOfNotNull(entry.localDate, entry.account, entry.note).joinToString("  ·  "),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Text(
                    (if (entry.income) "+" else "−") + formatMoney(entry.amountMinor),
                    style = MaterialTheme.typography.titleMedium,
                    color = if (entry.income) IncomeGreen else MaterialTheme.colorScheme.onSurface,
                )
            }
        }
    }

    toDelete?.let { entry ->
        AlertDialog(
            onDismissRequest = { toDelete = null },
            title = { Text("Remove this entry?") },
            text = { Text("${entry.category}, ${formatMoney(entry.amountMinor)}, ${entry.localDate}. This cannot be undone.") },
            confirmButton = {
                TextButton(onClick = { onDelete(entry.id); toDelete = null }) { Text("Remove") }
            },
            dismissButton = { TextButton(onClick = { toDelete = null }) { Text("Keep") } },
        )
    }
}

@Composable
private fun Figure(label: String, value: String, color: androidx.compose.ui.graphics.Color, modifier: Modifier) {
    Column(modifier) {
        Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(2.dp))
        Text(value, style = MaterialTheme.typography.bodyMedium, color = color)
    }
}

@Composable
private fun LinkTile(label: String, onClick: () -> Unit, modifier: Modifier) {
    Text(
        "$label  ›",
        style = MaterialTheme.typography.labelLarge,
        color = Gold,
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .background(MaterialTheme.colorScheme.surface)
            .clickable(onClick = onClick)
            .padding(14.dp),
    )
}

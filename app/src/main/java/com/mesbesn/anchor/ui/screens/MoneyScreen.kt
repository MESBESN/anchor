package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mesbesn.anchor.data.MoneyEntry
import com.mesbesn.anchor.data.Subscription
import com.mesbesn.anchor.money.breakdown
import com.mesbesn.anchor.money.budgetFor
import com.mesbesn.anchor.money.formatMoney
import com.mesbesn.anchor.money.minorToInput
import com.mesbesn.anchor.money.parseMinor
import com.mesbesn.anchor.money.summarize
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.theme.Gold
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.TextStyle
import java.util.Locale

/**
 * The Money tab: the week against its budget, a month at a glance (any
 * month, via the arrows), where it went, the way into the subscription
 * calendar and the cards, and that month's entries newest first.
 *
 * Tap an entry to correct it, long-press to remove it, unlike lessons: a mistyped amount is a
 * typo, not a piece of the past, and money that cannot be corrected cannot be
 * trusted.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun MoneyScreen(
    entries: List<MoneyEntry>,
    subscriptions: List<Subscription>,
    reminderOn: Boolean,
    weeklyBudget: Long,
    contentPadding: PaddingValues,
    onToggleReminder: (Boolean) -> Unit,
    onSetBudget: (Long) -> Unit,
    onEdit: (Long) -> Unit,
    onOpenWeek: () -> Unit,
    onExport: () -> Unit,
    onOpenCalendar: () -> Unit,
    onOpenCards: () -> Unit,
    onDelete: (Long) -> Unit,
) {
    val today = LocalDate.now()
    var month by remember { mutableStateOf(YearMonth.from(today)) }
    val summary = summarize(entries, subscriptions, month)
    val budget = budgetFor(entries, weeklyBudget, today)
    val shown = entries.filter { it.localDate.startsWith(month.toString()) }
    var toDelete by remember { mutableStateOf<MoneyEntry?>(null) }
    var editingBudget by remember { mutableStateOf(false) }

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
                    .clickable(onClick = onOpenWeek)
                    .padding(18.dp),
            ) {
                SectionLabel("Left today")
                Spacer(Modifier.height(6.dp))
                Text(
                    formatMoney(budget.todayLeft),
                    fontFamily = FontFamily.Serif,
                    fontSize = 32.sp,
                    color = if (budget.todayLeft < 0) OverBudget else MaterialTheme.colorScheme.onSurface,
                )
                Spacer(Modifier.height(12.dp))
                val used = (budget.spentWeek.toFloat() / budget.limit.coerceAtLeast(1)).coerceIn(0f, 1f)
                Box(Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(3.dp)).background(MaterialTheme.colorScheme.outline)) {
                    Box(
                        Modifier
                            .fillMaxWidth(used)
                            .height(6.dp)
                            .background(if (budget.weekLeft < 0) OverBudget else Gold),
                    )
                }
                Spacer(Modifier.height(10.dp))
                Row(Modifier.fillMaxWidth()) {
                    Figure("Spent this week", formatMoney(budget.spentWeek), MaterialTheme.colorScheme.onSurface, Modifier.weight(1f))
                    Figure("Week left", formatMoney(budget.weekLeft), if (budget.weekLeft < 0) OverBudget else IncomeGreen, Modifier.weight(1f))
                    Figure("Days left", "${budget.daysLeft}", MaterialTheme.colorScheme.onSurface, Modifier.weight(1f))
                }
                Spacer(Modifier.height(10.dp))
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        "Limit ${formatMoney(budget.limit)} a week, Saturday to Friday.",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.weight(1f),
                    )
                    // Its own target, so the whole card can open the report.
                    Text(
                        "Change",
                        style = MaterialTheme.typography.labelLarge,
                        color = Gold,
                        modifier = Modifier.clickable { editingBudget = true }.padding(start = 12.dp, top = 4.dp, bottom = 4.dp),
                    )
                }
                Spacer(Modifier.height(4.dp))
                Text(
                    "Day by day  ›",
                    style = MaterialTheme.typography.labelLarge,
                    color = Gold,
                )
            }
        }

        item {
            Row(Modifier.fillMaxWidth().padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    "‹",
                    style = MaterialTheme.typography.titleLarge,
                    color = Gold,
                    modifier = Modifier.clickable { month = month.minusMonths(1) }.padding(horizontal = 12.dp, vertical = 4.dp),
                )
                Text(
                    "${month.month.getDisplayName(TextStyle.FULL, Locale.getDefault())} ${month.year}",
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    "›",
                    style = MaterialTheme.typography.titleLarge,
                    color = if (month < YearMonth.from(today)) Gold else MaterialTheme.colorScheme.outline,
                    modifier = Modifier
                        .clickable(enabled = month < YearMonth.from(today)) { month = month.plusMonths(1) }
                        .padding(horizontal = 12.dp, vertical = 4.dp),
                )
            }
        }

        item {
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(MaterialTheme.colorScheme.surface)
                    .padding(18.dp),
            ) {
                SectionLabel("Net")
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
                if (summary.subscriptions > 0) {
                    Spacer(Modifier.height(10.dp))
                    Text(
                        "After subscriptions  ${formatMoney(summary.afterSubscriptions)}",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }

        val byCategory = breakdown(entries, month, income = false) { it.category }
        if (byCategory.isNotEmpty()) {
            item {
                Column(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(MaterialTheme.colorScheme.surface)
                        .padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    SectionLabel("Spent on")
                    byCategory.forEach { (name, minor) -> BreakdownRow(name, minor) }
                    Spacer(Modifier.height(6.dp))
                    SectionLabel("Spent with")
                    breakdown(entries, month, income = false) { it.account }.forEach { (name, minor) -> BreakdownRow(name, minor) }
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
            Text(
                "Export a backup (JSON)  ›",
                style = MaterialTheme.typography.labelLarge,
                color = Gold,
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(MaterialTheme.colorScheme.surface)
                    .clickable(onClick = onExport)
                    .padding(14.dp),
            )
        }

        item {
            Spacer(Modifier.height(8.dp))
            SectionLabel("Noted")
        }

        if (shown.isEmpty()) {
            item {
                Text(
                    if (entries.isEmpty()) "Nothing yet. Tap + to note the first one." else "Nothing noted this month.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        items(shown, key = { it.id }) { entry ->
            Row(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(MaterialTheme.colorScheme.surface)
                    .combinedClickable(onClick = { onEdit(entry.id) }, onLongClick = { toDelete = entry })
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

    if (editingBudget) {
        var text by remember { mutableStateOf(minorToInput(weeklyBudget)) }
        val minor = parseMinor(text)
        AlertDialog(
            onDismissRequest = { editingBudget = false },
            title = { Text("Weekly budget") },
            text = { MoneyField(text, { text = it }, keyboard = KeyboardType.Decimal) },
            confirmButton = {
                TextButton(enabled = minor != null, onClick = { if (minor != null) onSetBudget(minor); editingBudget = false }) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { editingBudget = false }) { Text("Cancel") } },
        )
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

/** Spending past the limit reads red; the amount is never clamped to zero. */
private val OverBudget = Color(0xFFE5736A)

@Composable
private fun BreakdownRow(name: String, minor: Long) {
    Row(Modifier.fillMaxWidth()) {
        Text(name, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface, modifier = Modifier.weight(1f))
        Text(formatMoney(minor), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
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

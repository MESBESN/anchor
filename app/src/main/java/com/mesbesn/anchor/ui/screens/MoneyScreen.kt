package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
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
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.mesbesn.anchor.data.Account
import com.mesbesn.anchor.data.MoneyEntry
import com.mesbesn.anchor.data.Subscription
import com.mesbesn.anchor.money.balances
import com.mesbesn.anchor.money.breakdown
import com.mesbesn.anchor.money.budgetFor
import com.mesbesn.anchor.money.formatMoney
import com.mesbesn.anchor.money.minorToInput
import com.mesbesn.anchor.money.monthTotals
import com.mesbesn.anchor.money.parseMinor
import com.mesbesn.anchor.money.spendByDay
import com.mesbesn.anchor.money.summarize
import com.mesbesn.anchor.money.weekLimit
import com.mesbesn.anchor.money.weekReport
import com.mesbesn.anchor.money.weekStart
import com.mesbesn.anchor.money.worthByDay
import com.mesbesn.anchor.ui.AnchorBar
import com.mesbesn.anchor.ui.AnchorCard
import com.mesbesn.anchor.ui.AnchorSwitch
import com.mesbesn.anchor.ui.Buzz
import com.mesbesn.anchor.ui.CardShape
import com.mesbesn.anchor.ui.Lip
import com.mesbesn.anchor.ui.Motion
import com.mesbesn.anchor.ui.RollingText
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.StepButton
import com.mesbesn.anchor.ui.rememberBuzz
import com.mesbesn.anchor.ui.theme.Ember
import com.mesbesn.anchor.ui.theme.Gold
import com.mesbesn.anchor.ui.theme.GoldFace
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.TextStyle
import java.util.Locale

/**
 * The Money tab, top to bottom: the week against its budget (which a monthly
 * budget sets, when there is one), where the money is, a month at a glance
 * with its charts (any month, via the arrows), the ways into subscriptions and
 * accounts, and that month's entries newest first.
 *
 * Tap an entry to correct it, long-press to remove it (with Undo), unlike
 * lessons: a mistyped amount is a typo, not a piece of the past, and money
 * that cannot be corrected cannot be trusted.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun MoneyScreen(
    entries: List<MoneyEntry>,
    subscriptions: List<Subscription>,
    accounts: List<Account>,
    reminderOn: Boolean,
    weeklyBudget: Long,
    monthlyBudget: Long,
    contentPadding: PaddingValues,
    onToggleReminder: (Boolean) -> Unit,
    onSetBudgets: (weekly: Long, monthly: Long) -> Unit,
    onEdit: (Long) -> Unit,
    onOpenWeek: () -> Unit,
    onExport: () -> Unit,
    onOpenCalendar: () -> Unit,
    onOpenAccounts: () -> Unit,
    onOpenAccount: (name: String) -> Unit,
    onTransfer: () -> Unit,
    onDelete: (Long) -> Unit,
) {
    val today = LocalDate.now()
    var month by rememberSaveable { mutableStateOf(YearMonth.from(today)) }
    val limit = weekLimit(entries, weeklyBudget, monthlyBudget, today)
    val budget = budgetFor(entries, limit, today)
    val summary = summarize(entries, subscriptions, month)
    val shown = entries.filter { it.localDate.startsWith(month.toString()) }
    val held = balances(accounts, entries)
    val isCurrentMonth = month >= YearMonth.from(today)
    val lastDay = if (isCurrentMonth) today.dayOfMonth else month.lengthOfMonth()
    val buzz = rememberBuzz()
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
            MoneyCard {
                SectionLabel("Left today")
                Spacer(Modifier.height(6.dp))
                Hero(formatMoney(budget.todayLeft), over = budget.todayLeft < 0)
                Spacer(Modifier.height(12.dp))
                Meter(budget.spentWeek, budget.limit)
                Spacer(Modifier.height(10.dp))
                Row(Modifier.fillMaxWidth()) {
                    Figure("Spent this week", formatMoney(budget.spentWeek), MaterialTheme.colorScheme.onSurface, Modifier.weight(1f))
                    Figure("Week left", formatMoney(budget.weekLeft), if (budget.weekLeft < 0) MaterialTheme.colorScheme.error else IncomeGreen, Modifier.weight(1f))
                    Figure("Days left", "${budget.daysLeft}", MaterialTheme.colorScheme.onSurface, Modifier.weight(1f))
                }
                Spacer(Modifier.height(16.dp))
                WeekBarsChart(weekReport(entries, weekStart(today)), budget.limit, today)
                Spacer(Modifier.height(10.dp))
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        if (monthlyBudget > 0) "${formatMoney(budget.limit)} this week, from the ${formatMoney(monthlyBudget)} month."
                        else "Limit ${formatMoney(budget.limit)} a week, Friday to Thursday.",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.weight(1f).padding(end = 12.dp),
                    )
                    GoldLink("Budgets") { editingBudget = true }
                }
                Spacer(Modifier.height(4.dp))
                GoldLink("Day by day  ›", onOpenWeek)
            }
        }

        item {
            MoneyCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SectionLabel("Where it is", Modifier.weight(1f))
                    GoldLink("Transfer", onTransfer)
                }
                Spacer(Modifier.height(6.dp))
                Hero(formatMoney(held.sumOf { it.balance }), over = held.sumOf { it.balance } < 0)
                Spacer(Modifier.height(14.dp))
                if (held.isEmpty()) {
                    Text(
                        "Add your accounts (cash, each bank, each card) and their balances, and this shows where every lira is.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                } else {
                    AccountBars(held, onOpenAccount)
                }
                Spacer(Modifier.height(12.dp))
                GoldLink(if (accounts.isEmpty()) "Add accounts  ›" else "Accounts & cards  ›", onOpenAccounts)
            }
        }

        item {
            Row(Modifier.fillMaxWidth().padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                StepButton(Icons.Rounded.ChevronLeft, "Previous month", enabled = true) { month = month.minusMonths(1) }
                AnimatedContent(
                    targetState = month,
                    modifier = Modifier.weight(1f),
                    transitionSpec = {
                        val forward = targetState > initialState
                        (slideInHorizontally(Motion.settle()) { if (forward) it / 3 else -it / 3 } + fadeIn(tween(180))) togetherWith
                            (slideOutHorizontally(Motion.settle()) { if (forward) -it / 3 else it / 3 } + fadeOut(tween(120)))
                    },
                    label = "month",
                ) { shownMonth ->
                    Text(
                        "${shownMonth.month.getDisplayName(TextStyle.FULL, Locale.getDefault())} ${shownMonth.year}",
                        style = MaterialTheme.typography.titleLarge,
                        color = MaterialTheme.colorScheme.onSurface,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                StepButton(Icons.Rounded.ChevronRight, "Next month", enabled = !isCurrentMonth) { month = month.plusMonths(1) }
            }
        }

        item {
            MoneyCard {
                SectionLabel("Net")
                Spacer(Modifier.height(6.dp))
                Hero(formatMoney(summary.net), over = false)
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
                if (monthlyBudget > 0) {
                    val left = monthlyBudget - summary.spent
                    Spacer(Modifier.height(14.dp))
                    Meter(summary.spent, monthlyBudget)
                    Spacer(Modifier.height(6.dp))
                    Text(
                        "Budget ${formatMoney(monthlyBudget)}  ·  " + if (left < 0) "${formatMoney(-left)} over" else "${formatMoney(left)} left",
                        style = MaterialTheme.typography.labelSmall,
                        color = if (left < 0) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Spacer(Modifier.height(16.dp))
                BurnChart(month, spendByDay(entries, month), monthlyBudget, lastDay)
            }
        }

        val byCategory = breakdown(entries, month, income = false) { it.category }
        if (byCategory.isNotEmpty()) {
            item {
                MoneyCard {
                    SectionLabel("Spent on")
                    Spacer(Modifier.height(12.dp))
                    CategoryDonut(byCategory)
                }
            }
        }

        if (accounts.isNotEmpty()) {
            item {
                MoneyCard {
                    SectionLabel("What you hold, day by day")
                    Spacer(Modifier.height(10.dp))
                    WorthLine(month, worthByDay(accounts, entries, month, lastDay))
                }
            }
        }

        item {
            MoneyCard {
                SectionLabel("Six months")
                Spacer(Modifier.height(10.dp))
                MonthPairs(monthTotals(entries, (5L downTo 0L).map { month.minusMonths(it) }))
            }
        }

        item {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                LinkTile("Subscriptions", onOpenCalendar, Modifier.weight(1f))
                LinkTile("Accounts & cards", onOpenAccounts, Modifier.weight(1f))
            }
        }

        item {
            AnchorCard(onClick = { onToggleReminder(!reminderOn) }, padding = 16.dp) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("Daily reminder", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                        Spacer(Modifier.height(2.dp))
                        Text(
                            "One nudge a day, at your reminder hour, only if you have noted nothing yet.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Spacer(Modifier.width(12.dp))
                    AnchorSwitch(reminderOn) { onToggleReminder(it) }
                }
            }
        }

        item {
            LinkTile("Export a backup (JSON)", onExport, Modifier.fillMaxWidth())
        }

        item {
            Spacer(Modifier.height(8.dp))
            SectionLabel("Noted")
        }

        if (shown.isEmpty()) {
            item(key = "none") {
                Text(
                    if (entries.isEmpty()) "Nothing yet. Tap + to note the first one." else "Nothing noted this month.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        items(shown, key = { it.id }) { entry ->
            val transfer = entry.toAccount
            Lip(
                Modifier
                    .animateItem()
                    .clip(CardShape)
                    .combinedClickable(
                        onClick = { onEdit(entry.id) },
                        onLongClick = {
                            buzz(Buzz.Confirm)
                            onDelete(entry.id)
                        },
                    ),
            ) {
                Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            if (transfer != null) "${entry.account} → $transfer" else entry.category,
                            style = MaterialTheme.typography.titleMedium,
                            color = MaterialTheme.colorScheme.onSurface,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Spacer(Modifier.height(3.dp))
                        Text(
                            listOfNotNull(entry.localDate, if (transfer != null) "Transfer" else entry.account, entry.note).joinToString("  ·  "),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Text(
                        (if (transfer != null) "" else if (entry.income) "+" else "−") + formatMoney(entry.amountMinor),
                        style = MaterialTheme.typography.titleLarge,
                        color = if (entry.income) IncomeGreen else MaterialTheme.colorScheme.onSurface,
                    )
                }
            }
        }
    }

    if (editingBudget) {
        var monthText by remember { mutableStateOf(if (monthlyBudget > 0) minorToInput(monthlyBudget) else "") }
        var weekText by remember { mutableStateOf(minorToInput(weeklyBudget)) }
        val monthly = if (monthText.isBlank()) 0L else parseMinor(monthText)
        val weekly = parseMinor(weekText)
        AlertDialog(
            onDismissRequest = { editingBudget = false },
            title = { Text("Budgets") },
            text = {
                Column {
                    SectionLabel("Monthly (empty for none)")
                    Spacer(Modifier.height(6.dp))
                    MoneyField(monthText, { monthText = it }, keyboard = KeyboardType.Decimal)
                    Spacer(Modifier.height(6.dp))
                    Text(
                        "Set, it decides each week: what the month has left is shared over its remaining days. Overspend this week and the next starts lower.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Spacer(Modifier.height(16.dp))
                    SectionLabel("Weekly (used when there is no monthly)")
                    Spacer(Modifier.height(6.dp))
                    MoneyField(weekText, { weekText = it }, keyboard = KeyboardType.Decimal)
                }
            },
            confirmButton = {
                TextButton(
                    enabled = weekly != null && monthly != null,
                    onClick = {
                        if (weekly != null && monthly != null) onSetBudgets(weekly, monthly)
                        editingBudget = false
                    },
                ) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { editingBudget = false }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun MoneyCard(content: @Composable ColumnScope.() -> Unit) = AnchorCard(content = content)

/** The big figure of a card; it rolls to its new value rather than blinking. */
@Composable
private fun Hero(text: String, over: Boolean) {
    RollingText(
        text,
        style = MaterialTheme.typography.displayMedium,
        color = if (over) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
    )
}

/**
 * How much of [limit] is gone. Gold while there is room, ember near the end,
 * the error colour once it is all gone -- the bar warns before the number does.
 */
@Composable
private fun Meter(used: Long, limit: Long) {
    val share = used.toFloat() / limit.coerceAtLeast(1)
    AnchorBar(
        share,
        color = when {
            used > limit -> MaterialTheme.colorScheme.error
            share >= 0.85f -> Ember
            else -> GoldFace
        },
    )
}

@Composable
private fun GoldLink(text: String, onClick: () -> Unit) {
    Text(
        text,
        style = MaterialTheme.typography.labelLarge,
        color = Gold,
        modifier = Modifier
            .clip(RoundedCornerShape(10.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 10.dp, horizontal = 4.dp),
    )
}

@Composable
private fun Figure(label: String, value: String, color: Color, modifier: Modifier) {
    Column(modifier) {
        Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(2.dp))
        RollingText(value, style = MaterialTheme.typography.titleMedium, color = color)
    }
}

@Composable
private fun LinkTile(label: String, onClick: () -> Unit, modifier: Modifier) {
    AnchorCard(modifier, onClick = onClick, padding = 16.dp) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(label, style = MaterialTheme.typography.labelLarge, color = Gold, modifier = Modifier.weight(1f))
            Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = Gold, modifier = Modifier.size(18.dp))
        }
    }
}

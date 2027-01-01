package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.material3.TextButton
import com.mesbesn.anchor.money.accountDebt
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.mesbesn.anchor.data.Account
import com.mesbesn.anchor.data.AccountKind
import com.mesbesn.anchor.data.MoneyEntry
import com.mesbesn.anchor.money.accountByDay
import com.mesbesn.anchor.money.accountMoves
import com.mesbesn.anchor.money.cardSummaries
import com.mesbesn.anchor.money.formatMoney
import com.mesbesn.anchor.ui.AnchorCard
import com.mesbesn.anchor.ui.RollingText
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.StepButton
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.util.Locale

private val MoveDay = DateTimeFormatter.ofPattern("EEE d MMM")

/**
 * One account or card: what it holds now, what it held on each day of a month,
 * and every movement in that month with the balance it left behind.
 *
 * [key] is the account's syncId, or a plain name for money noted against an
 * account that is gone; that one can be read but not edited.
 */
@Composable
fun AccountScreen(
    key: String,
    accounts: List<Account>,
    entries: List<MoneyEntry>,
    onSave: (existing: Account, name: String, kind: AccountKind, openingMinor: Long, percent: Double, color: String?, done: (Boolean) -> Unit) -> Unit,
    onRemove: (Account) -> Unit,
    onEditEntry: (Long) -> Unit,
    onBack: () -> Unit,
    /** Inside the accounts pager: [top] (the colour card) replaces the header, and the page shows debt and type. */
    top: (@Composable () -> Unit)? = null,
) {
    val embedded = top != null
    val account = accounts.firstOrNull { it.syncId == key }
    val name = account?.name ?: key
    val opening = account?.openingMinor ?: 0L
    val moves = remember(name, opening, entries) { accountMoves(name, opening, entries) }
    val today = LocalDate.now()
    val thisMonth = YearMonth.from(today)
    var month by rememberSaveable { mutableStateOf(thisMonth) }
    var editing by remember { mutableStateOf(false) }

    val shown = moves.filter { it.entry.localDate.startsWith(month.toString()) }
    val balance = moves.firstOrNull()?.after ?: opening
    val owed = account?.kind == AccountKind.CARD.name && balance < 0
    // An entry can be dated ahead; its month has to be reachable, since the balance counts it.
    val lastMonth = maxOf(thisMonth, moves.firstOrNull()?.let { YearMonth.parse(it.entry.localDate.take(7)) } ?: thisMonth)
    val lastDay = if (month == thisMonth) today.dayOfMonth else month.lengthOfMonth()
    val cashback = account?.let { cardSummaries(listOf(it), entries, month).firstOrNull() }

    LazyColumn(
        modifier = if (embedded) Modifier.fillMaxSize() else Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).statusBarsPadding(),
        contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = if (embedded) 4.dp else 16.dp, bottom = 40.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            if (top != null) top()
            else MoneyHeader(back = "Back", onBack = onBack, action = if (account != null) "Edit" else null, onAction = { editing = true })
        }

        if (account == null && moves.isEmpty()) {
            item {
                Text("This account is no longer here.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            return@LazyColumn
        }

        if (!embedded) item {
            Text(name, style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground)
            Spacer(Modifier.height(6.dp))
            Text(
                if (account == null) "Not one of your accounts, but entries still name it."
                else "${runCatching { AccountKind.valueOf(account.kind).label }.getOrDefault(account.kind)}  ·  opened at ${formatMoney(opening)}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        item {
            AnchorCard {
                if (embedded) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.weight(1f)) { SectionLabel("Balance now") }
                        if (account != null) TextButton(onClick = { editing = true }) { Text("Edit") }
                    }
                    RollingText(
                        formatMoney(balance),
                        style = MaterialTheme.typography.displayMedium,
                        color = if (balance < 0) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
                    )
                    Spacer(Modifier.height(12.dp))
                    Row(Modifier.fillMaxWidth()) {
                        MoneyStat(
                            "Debt",
                            formatMoney(accountDebt(balance)),
                            Modifier.weight(1f),
                            if (balance < 0) MaterialTheme.colorScheme.error else androidx.compose.ui.graphics.Color.Unspecified,
                        )
                        MoneyStat(
                            "Type",
                            account?.let { runCatching { AccountKind.valueOf(it.kind).label }.getOrDefault(it.kind) } ?: "Removed",
                            Modifier.weight(1f),
                        )
                        MoneyStat("Opened at", formatMoney(opening), Modifier.weight(1f))
                    }
                } else {
                    SectionLabel(if (owed) "You owe" else "Balance now")
                    Spacer(Modifier.height(6.dp))
                    RollingText(
                        formatMoney(if (owed) -balance else balance),
                        style = MaterialTheme.typography.displayMedium,
                        color = if (balance < 0) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
                    )
                }
            }
        }

        item {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                StepButton(Icons.Rounded.ChevronLeft, "Previous month", enabled = true) { month = month.minusMonths(1) }
                Text(
                    "${month.month.getDisplayName(TextStyle.FULL, Locale.getDefault())} ${month.year}",
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.weight(1f),
                )
                StepButton(Icons.Rounded.ChevronRight, "Next month", enabled = month < lastMonth) { month = month.plusMonths(1) }
            }
        }

        item {
            AnchorCard {
                Row(Modifier.fillMaxWidth()) {
                    MoneyStat("In", formatMoney(shown.filter { it.change > 0 }.sumOf { it.change }), Modifier.weight(1f), IncomeGreen)
                    MoneyStat("Out", formatMoney(-shown.filter { it.change < 0 }.sumOf { it.change }), Modifier.weight(1f))
                }
                Spacer(Modifier.height(14.dp))
                WorthLine(month, accountByDay(moves, opening, month, lastDay))
            }
        }

        if (account != null && cashback != null && (account.cashbackPercent > 0 || cashback.received > 0)) {
            item {
                AnchorCard {
                    SectionLabel("Cashback")
                    Spacer(Modifier.height(10.dp))
                    Row(Modifier.fillMaxWidth()) {
                        MoneyStat("Spent", formatMoney(cashback.spent), Modifier.weight(1f))
                        MoneyStat("Should earn ${account.cashbackPercent}%", formatMoney(cashback.expected), Modifier.weight(1f))
                        MoneyStat("Received", formatMoney(cashback.received), Modifier.weight(1f), IncomeGreen)
                    }
                }
            }
        }

        item {
            Spacer(Modifier.height(8.dp))
            SectionLabel("What moved it")
        }

        if (shown.isEmpty()) {
            item {
                Text("Nothing moved this month.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }

        items(shown, key = { it.entry.id }) { move ->
            val e = move.entry
            AnchorCard(onClick = { onEditEntry(e.id) }, padding = 16.dp) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            when {
                                e.toAccount == null -> e.category
                                move.change > 0 -> "From ${e.account}"
                                else -> "To ${e.toAccount}"
                            },
                            style = MaterialTheme.typography.titleMedium,
                            color = MaterialTheme.colorScheme.onSurface,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Spacer(Modifier.height(3.dp))
                        Text(
                            listOfNotNull(LocalDate.parse(e.localDate).format(MoveDay), e.note).joinToString("  ·  "),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            (if (move.change > 0) "+" else "−") + formatMoney(e.amountMinor),
                            style = MaterialTheme.typography.titleMedium,
                            color = if (move.change > 0) IncomeGreen else MaterialTheme.colorScheme.onSurface,
                        )
                        Spacer(Modifier.height(3.dp))
                        Text(
                            "then ${formatMoney(move.after)}",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
    }

    if (editing && account != null) {
        AccountDialog(
            account = account,
            taken = accounts.map { it.name }.filter { it != account.name },
            onDismiss = { editing = false },
            onRemove = { editing = false; onRemove(account) },
        ) { newName, kind, openingMinor, percent, color ->
            onSave(account, newName, kind, openingMinor, percent, color) { if (it) editing = false }
        }
    }
}

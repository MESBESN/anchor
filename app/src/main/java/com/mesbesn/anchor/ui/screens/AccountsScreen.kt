package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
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
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mesbesn.anchor.data.Account
import com.mesbesn.anchor.data.AccountKind
import com.mesbesn.anchor.data.MoneyEntry
import com.mesbesn.anchor.money.balances
import com.mesbesn.anchor.money.cardSummaries
import com.mesbesn.anchor.money.formatMoney
import com.mesbesn.anchor.money.minorToInput
import com.mesbesn.anchor.money.parseSignedMinor
import com.mesbesn.anchor.ui.SectionLabel
import java.time.YearMonth

/**
 * Where money sits: cash, each bank account, each card, with its balance now.
 *
 * A balance is the opening amount you give an account plus everything noted
 * against it since, so it is only as true as what you note. A card opens at
 * what you owe on it, as a minus; paying it off is a transfer from the bank.
 * Cards also show their cashback: what the percentage says you should have
 * earned this month, and the Cashback or Bonus income actually noted on it.
 */
@Composable
fun AccountsScreen(
    accounts: List<Account>,
    entries: List<MoneyEntry>,
    onSave: (existing: Account?, name: String, kind: AccountKind, openingMinor: Long, percent: Double, done: (Boolean) -> Unit) -> Unit,
    onRemove: (Long) -> Unit,
    onBack: () -> Unit,
) {
    var adding by remember { mutableStateOf(false) }
    var removing by remember { mutableStateOf<Account?>(null) }
    var editing by remember { mutableStateOf<Account?>(null) }
    val held = balances(accounts, entries).associateBy { it.name }
    val cashback = cardSummaries(accounts, entries, YearMonth.now()).associateBy { it.card.name }

    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 16.dp),
    ) {
        MoneyHeader(back = "Back", onBack = onBack, action = "Add account", onAction = { adding = true })

        Spacer(Modifier.height(24.dp))
        Text("Accounts & cards", fontFamily = FontFamily.Serif, fontSize = 24.sp, color = MaterialTheme.colorScheme.onBackground)
        Spacer(Modifier.height(6.dp))
        Text(
            "Give each one the balance it has today; everything you note from here moves it. Moving money between them (cash from the bank, paying a card off) is a Transfer.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        Spacer(Modifier.height(24.dp))
        if (accounts.isEmpty()) {
            Text("No accounts yet. Tap Add account: Cash, Bank A, Bank B, a card.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            accounts.forEach { account ->
                val balance = held[account.name]?.balance ?: account.openingMinor
                Column(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(MaterialTheme.colorScheme.surface)
                        .clickable { editing = account }
                        .padding(16.dp),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(account.name, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                            Text(
                                (runCatching { AccountKind.valueOf(account.kind).label }.getOrDefault(account.kind)) +
                                    "  ·  opened at ${formatMoney(account.openingMinor)}",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Text(
                            formatMoney(balance),
                            style = MaterialTheme.typography.titleMedium,
                            color = if (balance < 0) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
                        )
                    }
                    cashback[account.name]?.let { s ->
                        Spacer(Modifier.height(12.dp))
                        Row(Modifier.fillMaxWidth()) {
                            Stat("Spent this month", formatMoney(s.spent), Modifier.weight(1f))
                            Stat("Should earn ${account.cashbackPercent}%", formatMoney(s.expected), Modifier.weight(1f))
                            Stat("Received", formatMoney(s.received), Modifier.weight(1f), IncomeGreen)
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(40.dp))
    }

    if (adding) {
        AccountDialog(taken = accounts.map { it.name }, onDismiss = { adding = false }) { name, kind, opening, percent ->
            onSave(null, name, kind, opening, percent) { adding = !it }
        }
    }

    editing?.let { account ->
        AccountDialog(
            account = account,
            taken = accounts.map { it.name }.filter { it != account.name },
            onDismiss = { editing = null },
            onRemove = { removing = account; editing = null },
        ) { name, kind, opening, percent ->
            onSave(account, name, kind, opening, percent) { if (it) editing = null }
        }
    }

    removing?.let { account ->
        AlertDialog(
            onDismissRequest = { removing = null },
            title = { Text("Remove ${account.name}?") },
            text = { Text("Entries noted against it stay as they are, and so does their money in the total.") },
            confirmButton = { TextButton(onClick = { onRemove(account.id); removing = null }) { Text("Remove") } },
            dismissButton = { TextButton(onClick = { removing = null }) { Text("Keep") } },
        )
    }
}

@Composable
private fun Stat(label: String, value: String, modifier: Modifier, color: androidx.compose.ui.graphics.Color = androidx.compose.ui.graphics.Color.Unspecified) {
    Column(modifier) {
        Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(2.dp))
        Text(
            value,
            style = MaterialTheme.typography.bodyMedium,
            color = if (color == androidx.compose.ui.graphics.Color.Unspecified) MaterialTheme.colorScheme.onSurface else color,
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AccountDialog(
    account: Account? = null,
    taken: List<String>,
    onDismiss: () -> Unit,
    onRemove: (() -> Unit)? = null,
    onSave: (name: String, kind: AccountKind, openingMinor: Long, percent: Double) -> Unit,
) {
    var name by remember { mutableStateOf(account?.name ?: "") }
    var kind by remember { mutableStateOf(account?.let { runCatching { AccountKind.valueOf(it.kind) }.getOrNull() } ?: AccountKind.BANK) }
    var opening by remember { mutableStateOf(account?.let { minorToInput(it.openingMinor) } ?: "") }
    var percent by remember { mutableStateOf(account?.cashbackPercent?.takeIf { it > 0 }?.toString() ?: "") }
    val openingMinor = if (opening.isBlank()) 0L else parseSignedMinor(opening)
    val p = if (percent.isBlank()) 0.0 else percent.trim().replace(',', '.').toDoubleOrNull()
    // Names are unique: entries point at an account by name.
    val ok = name.isNotBlank() && name.trim() !in taken && openingMinor != null && p != null && p in 0.0..100.0

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (account == null) "New account" else "Edit account") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SectionLabel("Name")
                MoneyField(name, { name = it })
                SectionLabel("Kind")
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    AccountKind.entries.forEach { MoneyChip(it.label, selected = kind == it, onClick = { kind = it }) }
                }
                SectionLabel(if (kind == AccountKind.CARD) "Owed today, as a minus (e.g. -1500)" else "Balance today")
                MoneyField(opening, { opening = it }, keyboard = KeyboardType.Text)
                if (kind == AccountKind.CARD) {
                    SectionLabel("Cashback % (0 if none)")
                    MoneyField(percent, { percent = it }, keyboard = KeyboardType.Decimal)
                }
                if (name.trim() in taken) {
                    Text("Another account already has that name.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                }
            }
        },
        confirmButton = {
            TextButton(enabled = ok, onClick = { if (openingMinor != null && p != null) onSave(name, kind, openingMinor, p) }) {
                Text(if (account == null) "Add" else "Save")
            }
        },
        dismissButton = {
            Row {
                if (onRemove != null) TextButton(onClick = onRemove) { Text("Remove") }
                TextButton(onClick = onDismiss) { Text("Cancel") }
            }
        },
    )
}

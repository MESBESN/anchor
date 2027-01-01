package com.mesbesn.anchor.ui.screens

import com.mesbesn.anchor.ui.AnchorCard
import com.mesbesn.anchor.ui.RollingText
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
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mesbesn.anchor.data.Account
import com.mesbesn.anchor.data.AccountKind
import com.mesbesn.anchor.data.MoneyEntry
import com.mesbesn.anchor.money.accountColor
import com.mesbesn.anchor.money.balances
import com.mesbesn.anchor.money.cardSummaries
import com.mesbesn.anchor.money.formatMoney
import com.mesbesn.anchor.money.minorToInput
import com.mesbesn.anchor.money.parseSignedMinor
import com.mesbesn.anchor.ui.SectionLabel
import java.time.YearMonth

// The accounts list became the accounts pager (AccountsPager.kt). What is
// left here is shared by it and AccountScreen: the stat cell and the dialog.

@Composable
internal fun MoneyStat(label: String, value: String, modifier: Modifier, color: androidx.compose.ui.graphics.Color = androidx.compose.ui.graphics.Color.Unspecified) {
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
internal fun AccountDialog(
    account: Account? = null,
    taken: List<String>,
    onDismiss: () -> Unit,
    onRemove: (() -> Unit)? = null,
    onSave: (name: String, kind: AccountKind, openingMinor: Long, percent: Double, color: String?) -> Unit,
) {
    var name by remember { mutableStateOf(account?.name ?: "") }
    var kind by remember { mutableStateOf(account?.let { runCatching { AccountKind.valueOf(it.kind) }.getOrNull() } ?: AccountKind.BANK) }
    var opening by remember { mutableStateOf(account?.let { minorToInput(it.openingMinor) } ?: "") }
    var percent by remember { mutableStateOf(account?.cashbackPercent?.takeIf { it > 0 }?.toString() ?: "") }
    var color by remember { mutableStateOf(account?.color) }
    val openingMinor = if (opening.isBlank()) 0L else parseSignedMinor(opening)
    val p = if (percent.isBlank()) 0.0 else percent.trim().replace(',', '.').toDoubleOrNull()
    // Names are unique: entries point at an account by name.
    val ok = name.isNotBlank() && name.trim() !in taken && openingMinor != null && p != null && p in 0.0..100.0

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (account == null) "New account" else "Edit account") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SectionLabel("Name")
                MoneyField(name, { name = it })
                SectionLabel("Kind")
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    AccountKind.entries.forEach { MoneyChip(it.label, selected = kind == it, onClick = { kind = it }) }
                }
                SectionLabel(if (kind == AccountKind.CARD) "Owed today, as a minus (e.g. -1500)" else "Balance today")
                MoneyField(opening, { opening = it }, keyboard = KeyboardType.Text)
                SectionLabel("Card colour")
                AccountColorPicker(color, fallback = accountColor(null, kind.name), onChange = { color = it })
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
            TextButton(enabled = ok, onClick = { if (openingMinor != null && p != null) onSave(name, kind, openingMinor, p, color) }) {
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

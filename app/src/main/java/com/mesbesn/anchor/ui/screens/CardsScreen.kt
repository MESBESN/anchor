package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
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
import com.mesbesn.anchor.data.Card
import com.mesbesn.anchor.data.MoneyEntry
import com.mesbesn.anchor.money.cardSummaries
import com.mesbesn.anchor.money.formatMoney
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.theme.Gold
import java.time.YearMonth

/**
 * Credit cards and the cashback they earn.
 *
 * Two numbers, kept apart on purpose: what the card's percentage says you
 * should have earned on this month's spending, and the cashback or bonus
 * income you actually noted against it. The gap between them is the money
 * still waiting to land -- or a statement worth checking.
 */
@Composable
fun CardsScreen(
    cards: List<Card>,
    entries: List<MoneyEntry>,
    onAdd: (name: String, percent: Double) -> Unit,
    onEdit: (Card, name: String, percent: Double) -> Unit,
    onRemove: (Long) -> Unit,
    onBack: () -> Unit,
) {
    var adding by remember { mutableStateOf(false) }
    var removing by remember { mutableStateOf<Card?>(null) }
    var editing by remember { mutableStateOf<Card?>(null) }
    val month = YearMonth.now()
    val summaries = cardSummaries(cards, entries, month)

    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 16.dp),
    ) {
        MoneyHeader(back = "Back", onBack = onBack, action = "Add card", onAction = { adding = true })

        Spacer(Modifier.height(24.dp))
        Text("Cards & cashback", fontFamily = FontFamily.Serif, fontSize = 24.sp, color = MaterialTheme.colorScheme.onBackground)
        Spacer(Modifier.height(6.dp))
        Text(
            "Spend with a card to count toward it. Note cashback and sign-up bonuses as income, category Cashback or Bonus, on that card.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        Spacer(Modifier.height(24.dp))
        SectionLabel("This month")
        Spacer(Modifier.height(10.dp))
        if (summaries.isEmpty()) {
            Text("No cards yet. Tap Add card.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            summaries.forEach { s ->
                Column(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(MaterialTheme.colorScheme.surface)
                        .clickable { editing = s.card }
                        .padding(16.dp),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(s.card.name, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface, modifier = Modifier.weight(1f))
                        Text("${s.card.cashbackPercent}%", style = MaterialTheme.typography.labelLarge, color = Gold)
                    }
                    Spacer(Modifier.height(12.dp))
                    Row(Modifier.fillMaxWidth()) {
                        Stat("Spent", formatMoney(s.spent), Modifier.weight(1f))
                        Stat("Should earn", formatMoney(s.expected), Modifier.weight(1f))
                        Stat("Received", formatMoney(s.received), Modifier.weight(1f), IncomeGreen)
                    }
                }
            }
        }
        Spacer(Modifier.height(40.dp))
    }

    if (adding) AddCardDialog(taken = cards.map { it.name }, onDismiss = { adding = false }, onSave = { n, p -> onAdd(n, p); adding = false })

    editing?.let { card ->
        AddCardDialog(
            card = card,
            taken = cards.map { it.name }.filter { it != card.name },
            onDismiss = { editing = null },
            onSave = { n, p -> onEdit(card, n, p); editing = null },
            onRemove = { removing = card; editing = null },
        )
    }

    removing?.let { card ->
        AlertDialog(
            onDismissRequest = { removing = null },
            title = { Text("Remove ${card.name}?") },
            text = { Text("Entries noted against it stay as they are.") },
            confirmButton = { TextButton(onClick = { onRemove(card.id); removing = null }) { Text("Remove") } },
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

@Composable
private fun AddCardDialog(
    card: Card? = null,
    taken: List<String>,
    onDismiss: () -> Unit,
    onSave: (String, Double) -> Unit,
    onRemove: (() -> Unit)? = null,
) {
    var name by remember { mutableStateOf(card?.name ?: "") }
    var percent by remember { mutableStateOf(card?.cashbackPercent?.toString() ?: "") }
    val p = percent.trim().replace(',', '.').toDoubleOrNull()
    // Names are unique: a clash would otherwise replace the other card.
    val ok = name.isNotBlank() && name.trim() !in taken && p != null && p in 0.0..100.0

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (card == null) "New card" else "Edit card") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SectionLabel("Name")
                MoneyField(name, { name = it })
                SectionLabel("Cashback % (0 if none)")
                MoneyField(percent, { percent = it }, keyboard = KeyboardType.Decimal)
            }
        },
        confirmButton = { TextButton(enabled = ok, onClick = { if (p != null) onSave(name, p) }) { Text(if (card == null) "Add" else "Save") } },
        dismissButton = {
            Row {
                if (onRemove != null) TextButton(onClick = onRemove) { Text("Remove") }
                TextButton(onClick = onDismiss) { Text("Cancel") }
            }
        },
    )
}

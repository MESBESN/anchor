package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.clickable
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mesbesn.anchor.data.CASH
import com.mesbesn.anchor.data.Card
import com.mesbesn.anchor.data.MoneyEntry
import com.mesbesn.anchor.money.CURRENCY
import com.mesbesn.anchor.money.minorToInput
import com.mesbesn.anchor.money.parseMinor
import com.mesbesn.anchor.ui.SectionLabel
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

private val SPEND_CATEGORIES = listOf("Food", "Transport", "Bills", "Shopping", "Other")
private val INCOME_CATEGORIES = listOf("Salary", "Cashback", "Bonus", "Gift", "Other")

/**
 * Noting one income or one spend.
 *
 * Built for ten seconds: amount first, a tap for the category and the account,
 * nothing else required. The date starts as today and is only there to be
 * changed when you are catching up on yesterday. Given an [editing] entry it
 * starts from that entry instead, and saving rewrites it.
 */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
fun AddMoneyScreen(
    startIncome: Boolean,
    cards: List<Card>,
    editing: MoneyEntry? = null,
    onSave: (amountMinor: Long, income: Boolean, category: String, account: String, note: String?, localDate: String) -> Unit,
    onCancel: () -> Unit,
) {
    var income by remember { mutableStateOf(editing?.income ?: startIncome) }
    var amount by remember { mutableStateOf(editing?.let { minorToInput(it.amountMinor) } ?: "") }
    var category by remember { mutableStateOf(editing?.category ?: "") }
    var account by remember { mutableStateOf(editing?.account ?: CASH) }
    var note by remember { mutableStateOf(editing?.note ?: "") }
    var date by remember { mutableStateOf(editing?.localDate ?: LocalDate.now().toString()) }
    var picking by remember { mutableStateOf(false) }

    val minor = parseMinor(amount)
    val day = parseDate(date)
    val valid = minor != null && day != null

    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 16.dp),
    ) {
        MoneyHeader(
            back = "Cancel",
            onBack = onCancel,
            action = "Save",
            actionEnabled = valid,
            onAction = { if (minor != null && day != null) onSave(minor, income, category, account, note.ifBlank { null }, day.toString()) },
        )

        Spacer(Modifier.height(24.dp))
        Text(
            (if (editing != null) "Edit: " else "") + if (income) "Money in" else "Money out",
            fontFamily = FontFamily.Serif,
            fontSize = 24.sp,
            color = MaterialTheme.colorScheme.onBackground,
        )

        Spacer(Modifier.height(16.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            MoneyChip("Spend", selected = !income, onClick = { income = false })
            MoneyChip("Income", selected = income, onClick = { income = true })
        }

        Spacer(Modifier.height(20.dp))
        SectionLabel("Amount ($CURRENCY)")
        Spacer(Modifier.height(8.dp))
        MoneyField(amount, { amount = it }, keyboard = KeyboardType.Decimal)

        Spacer(Modifier.height(20.dp))
        SectionLabel("Category")
        Spacer(Modifier.height(8.dp))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            (if (income) INCOME_CATEGORIES else SPEND_CATEGORIES).forEach {
                MoneyChip(it, selected = category == it, onClick = { category = it })
            }
        }
        Spacer(Modifier.height(8.dp))
        MoneyField(category, { category = it })

        Spacer(Modifier.height(20.dp))
        SectionLabel("Account")
        Spacer(Modifier.height(8.dp))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            (listOf(CASH) + cards.map { it.name }.plus(listOfNotNull(editing?.account)).distinct().filter { it != CASH }).forEach {
                MoneyChip(it, selected = account == it, onClick = { account = it })
            }
        }
        if (income && account != CASH) {
            Spacer(Modifier.height(6.dp))
            Text(
                "Category Cashback or Bonus counts toward this card's cashback.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        Spacer(Modifier.height(20.dp))
        SectionLabel("Note (optional)")
        Spacer(Modifier.height(8.dp))
        MoneyField(note, { note = it })

        Spacer(Modifier.height(20.dp))
        SectionLabel("Date")
        Spacer(Modifier.height(8.dp))
        MoneyField(date, { date = it })
        Spacer(Modifier.height(6.dp))
        Text(
            "Pick from calendar",
            style = MaterialTheme.typography.labelLarge,
            color = com.mesbesn.anchor.ui.theme.Gold,
            modifier = Modifier.clickable { picking = true },
        )
        if (day == null) {
            Spacer(Modifier.height(6.dp))
            Text("Use yyyy-mm-dd.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
        }

        Spacer(Modifier.height(40.dp))
    }

    if (picking) {
        // The picker speaks UTC midnights; a local date round-trips through them unchanged.
        val state = rememberDatePickerState(initialSelectedDateMillis = (day ?: LocalDate.now()).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli())
        DatePickerDialog(
            onDismissRequest = { picking = false },
            confirmButton = {
                TextButton(onClick = {
                    state.selectedDateMillis?.let { date = Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString() }
                    picking = false
                }) { Text("OK") }
            },
            dismissButton = { TextButton(onClick = { picking = false }) { Text("Cancel") } },
        ) { DatePicker(state) }
    }
}

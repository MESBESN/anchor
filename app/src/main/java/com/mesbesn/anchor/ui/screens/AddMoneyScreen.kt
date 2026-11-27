package com.mesbesn.anchor.ui.screens

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import com.mesbesn.anchor.ui.AnchorField
import com.mesbesn.anchor.ui.Buzz
import com.mesbesn.anchor.ui.LipButton
import com.mesbesn.anchor.ui.Motion
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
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
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mesbesn.anchor.data.Account
import com.mesbesn.anchor.data.AccountKind
import com.mesbesn.anchor.data.MoneyEntry
import com.mesbesn.anchor.data.TRANSFER
import com.mesbesn.anchor.money.CURRENCY
import com.mesbesn.anchor.money.minorToInput
import com.mesbesn.anchor.money.parseMinor
import com.mesbesn.anchor.ui.SectionLabel
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

private val SPEND_CATEGORIES = listOf("Food", com.mesbesn.anchor.money.FAST_FOOD, "Transport", "Bills", "Shopping", "Other")
private val INCOME_CATEGORIES = listOf("Salary", "Cashback", "Bonus", "Gift", "Other")

/**
 * Noting one income, one spend, or one transfer between two of your accounts.
 *
 * Built for ten seconds: amount first, a tap for the category and the account,
 * nothing else required. The date starts as today and is only there to be
 * changed when you are catching up on yesterday. Given an [editing] entry it
 * starts from that entry instead, and saving rewrites it. A transfer has no
 * category: it moves money, it is neither income nor spending.
 */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
fun AddMoneyScreen(
    startIncome: Boolean,
    accounts: List<Account>,
    editing: MoneyEntry? = null,
    startTransfer: Boolean = false,
    onSave: (amountMinor: Long, income: Boolean, category: String, account: String, toAccount: String?, note: String?, localDate: String) -> Unit,
    onCancel: () -> Unit,
) {
    var transfer by remember { mutableStateOf(editing?.let { it.toAccount != null } ?: startTransfer) }
    var income by remember { mutableStateOf(editing?.income ?: startIncome) }
    var amount by remember { mutableStateOf(editing?.let { minorToInput(it.amountMinor) } ?: "") }
    var category by remember { mutableStateOf(editing?.takeIf { it.toAccount == null }?.category ?: "") }
    val names = accountNames(accounts, editing?.account, editing?.toAccount)
    var account by remember { mutableStateOf(editing?.account ?: names.first()) }
    var toAccount by remember { mutableStateOf(editing?.toAccount ?: names.firstOrNull { it != account } ?: "") }
    var note by remember { mutableStateOf(editing?.note ?: "") }
    var date by remember { mutableStateOf(editing?.localDate ?: LocalDate.now().toString()) }
    var picking by remember { mutableStateOf(false) }

    val minor = parseMinor(amount)
    val day = parseDate(date)
    val valid = minor != null && day != null && (!transfer || (toAccount.isNotEmpty() && toAccount != account))
    val save = {
        if (valid && minor != null && day != null) {
            if (transfer) onSave(minor, false, TRANSFER, account, toAccount, note.ifBlank { null }, day.toString())
            else onSave(minor, income, category, account, null, note.ifBlank { null }, day.toString())
        }
    }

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
            onAction = save,
        )

        Spacer(Modifier.height(12.dp))
        AnimatedContent(
            targetState = (if (editing != null) "Edit: " else "") + when {
                transfer -> "Move money"
                income -> "Money in"
                else -> "Money out"
            },
            transitionSpec = {
                (fadeIn(tween(180)) + slideInVertically(Motion.settle()) { it / 2 }) togetherWith
                    (fadeOut(tween(120)) + slideOutVertically(Motion.settle()) { -it / 2 })
            },
            label = "money-title",
        ) { title ->
            Text(title, style = MaterialTheme.typography.headlineLarge, color = MaterialTheme.colorScheme.onBackground)
        }

        Spacer(Modifier.height(16.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            MoneyChip("Spend", selected = !income && !transfer, onClick = { income = false; transfer = false })
            MoneyChip("Income", selected = income && !transfer, onClick = { income = true; transfer = false })
            MoneyChip("Transfer", selected = transfer, onClick = { transfer = true })
        }

        Spacer(Modifier.height(20.dp))
        SectionLabel("Amount ($CURRENCY)")
        Spacer(Modifier.height(8.dp))
        // Big, because it is the one thing on this screen you must type.
        AnchorField(
            amount,
            { amount = it },
            placeholder = "0",
            keyboard = KeyboardType.Decimal,
            textStyle = MaterialTheme.typography.displaySmall,
        )

        AnimatedVisibility(visible = !transfer, enter = expandVertically(Motion.settle()) + fadeIn(), exit = shrinkVertically(Motion.settle()) + fadeOut()) {
          Column {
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
          }
        }

        Spacer(Modifier.height(20.dp))
        SectionLabel(if (transfer) "From" else "Account")
        Spacer(Modifier.height(8.dp))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            names.forEach { MoneyChip(it, selected = account == it, onClick = { account = it }) }
        }
        AnimatedVisibility(visible = transfer, enter = expandVertically(Motion.settle()) + fadeIn(), exit = shrinkVertically(Motion.settle()) + fadeOut()) {
          Column {
            Spacer(Modifier.height(20.dp))
            SectionLabel("To")
            Spacer(Modifier.height(8.dp))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                names.filter { it != account }.forEach { MoneyChip(it, selected = toAccount == it, onClick = { toAccount = it }) }
            }
            if (names.size < 2) {
                Spacer(Modifier.height(6.dp))
                Text(
                    "Add a second account first: a transfer needs somewhere to go.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
          }
        }
        if (!transfer && income && accounts.any { it.name == account && it.kind == AccountKind.CARD.name }) {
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
        val today = LocalDate.now()
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            MoneyChip("Today", selected = day == today, onClick = { date = today.toString() })
            MoneyChip("Yesterday", selected = day == today.minusDays(1), onClick = { date = today.minusDays(1).toString() })
            MoneyChip("Pick a day", selected = false, onClick = { picking = true })
        }
        Spacer(Modifier.height(8.dp))
        MoneyField(date, { date = it })
        if (day == null) {
            Spacer(Modifier.height(6.dp))
            Text("Use yyyy-mm-dd.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
        }

        Spacer(Modifier.height(28.dp))
        LipButton(
            if (editing != null) "Save changes" else "Save",
            onClick = save,
            enabled = valid,
            buzz = Buzz.Confirm,
            modifier = Modifier.fillMaxWidth(),
        )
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

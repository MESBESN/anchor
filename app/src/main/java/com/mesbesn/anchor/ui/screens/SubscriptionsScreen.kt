package com.mesbesn.anchor.ui.screens

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.combinedClickable
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import com.mesbesn.anchor.ui.Buzz
import com.mesbesn.anchor.ui.CardShape
import com.mesbesn.anchor.ui.Lip
import com.mesbesn.anchor.ui.Motion
import com.mesbesn.anchor.ui.StepButton
import com.mesbesn.anchor.ui.rememberBuzz
import com.mesbesn.anchor.ui.theme.GoldFace
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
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
import com.mesbesn.anchor.data.Interval
import com.mesbesn.anchor.data.Subscription
import com.mesbesn.anchor.money.CURRENCY
import com.mesbesn.anchor.money.formatMoney
import com.mesbesn.anchor.money.nextPayment
import com.mesbesn.anchor.money.parseMinor
import com.mesbesn.anchor.money.paymentsIn
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.theme.Gold
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.TextStyle
import java.util.Locale

/**
 * A month of subscription payments.
 *
 * Days with a payment carry a gold dot; below the grid sit that month's
 * payments in date order, then every subscription with its next date. Ending
 * one stops future payments but leaves the months it already covered alone.
 */
@OptIn(ExperimentalLayoutApi::class, ExperimentalFoundationApi::class)
@Composable
fun SubscriptionsScreen(
    subscriptions: List<Subscription>,
    accounts: List<Account>,
    onAdd: (name: String, amountMinor: Long, interval: Interval, start: LocalDate, account: String) -> Unit,
    onEnd: (Long) -> Unit,
    onBack: () -> Unit,
) {
    var month by remember { mutableStateOf(YearMonth.now()) }
    var adding by remember { mutableStateOf(false) }
    val buzz = rememberBuzz()
    val today = LocalDate.now()

    val payments = subscriptions
        .flatMap { sub -> paymentsIn(sub, month).map { it to sub } }
        .sortedBy { it.first }
    val byDay = payments.groupBy { it.first }
    val live = subscriptions.filter { it.endedAt == null }

    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 16.dp),
    ) {
        MoneyHeader(back = "Back", onBack = onBack, action = "Add", onAction = { adding = true })

        Text("Subscriptions", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground)
        Spacer(Modifier.height(16.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            StepButton(Icons.Rounded.ChevronLeft, "Previous month", enabled = true) { month = month.minusMonths(1) }
            AnimatedContent(
                targetState = month,
                modifier = Modifier.weight(1f),
                transitionSpec = {
                    val forward = targetState > initialState
                    (slideInHorizontally(Motion.settle()) { if (forward) it / 3 else -it / 3 } + fadeIn(tween(180))) togetherWith
                        (slideOutHorizontally(Motion.settle()) { if (forward) -it / 3 else it / 3 } + fadeOut(tween(120)))
                },
                label = "sub-month",
            ) { shown ->
                Text(
                    "${shown.month.getDisplayName(TextStyle.FULL, Locale.getDefault())} ${shown.year}",
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onBackground,
                    textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            StepButton(Icons.Rounded.ChevronRight, "Next month", enabled = true) { month = month.plusMonths(1) }
        }

        Spacer(Modifier.height(14.dp))
        Row(Modifier.fillMaxWidth()) {
            DayOfWeek.values().forEach {
                Text(
                    it.getDisplayName(TextStyle.NARROW, Locale.getDefault()),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.weight(1f),
                    textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                )
            }
        }
        Spacer(Modifier.height(6.dp))

        // Monday-first: a month starting on Monday needs no leading blanks.
        val lead = month.atDay(1).dayOfWeek.value - 1
        val cells = lead + month.lengthOfMonth()
        repeat((cells + 6) / 7) { week ->
            Row(Modifier.fillMaxWidth()) {
                repeat(7) { col ->
                    val dayNumber = week * 7 + col - lead + 1
                    if (dayNumber in 1..month.lengthOfMonth()) {
                        val date = month.atDay(dayNumber)
                        DayCell(dayNumber, hasPayment = date in byDay, isToday = date == today, modifier = Modifier.weight(1f))
                    } else {
                        Spacer(Modifier.weight(1f))
                    }
                }
            }
        }

        Spacer(Modifier.height(22.dp))
        SectionLabel("This month")
        Spacer(Modifier.height(8.dp))
        if (payments.isEmpty()) {
            Text("No payments.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        payments.forEach { (date, sub) ->
            Row(Modifier.fillMaxWidth().padding(vertical = 5.dp)) {
                Text(date.dayOfMonth.toString().padStart(2, '0'), style = MaterialTheme.typography.labelLarge, color = Gold, modifier = Modifier.size(width = 32.dp, height = 20.dp))
                Text(sub.name, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurface, modifier = Modifier.weight(1f))
                Text(formatMoney(sub.amountMinor), style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurface)
            }
        }
        if (payments.isNotEmpty()) {
            Spacer(Modifier.height(6.dp))
            Text(
                "Total  ${formatMoney(payments.sumOf { it.second.amountMinor })}",
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        Spacer(Modifier.height(26.dp))
        SectionLabel("All subscriptions")
        Spacer(Modifier.height(10.dp))
        if (live.isEmpty()) {
            Text("None yet. Tap Add.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        } else {
            Text("Long-press one to end it.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(10.dp))
        }
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            live.forEach { sub ->
                Lip(
                    Modifier
                        .clip(CardShape)
                        .combinedClickable(
                            onClick = {},
                            onLongClick = {
                                buzz(Buzz.Confirm)
                                onEnd(sub.id)
                            },
                        ),
                ) {
                Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(sub.name, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurface)
                        Spacer(Modifier.height(3.dp))
                        Text(
                            "${sub.interval.lowercase()}  ·  ${sub.account}  ·  next ${nextPayment(sub, today) ?: "—"}",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Text(formatMoney(sub.amountMinor), style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onSurface)
                }
                }
            }
        }
        Spacer(Modifier.height(40.dp))
    }

    if (adding) {
        AddSubscriptionDialog(accounts, onDismiss = { adding = false }, onAdd = { n, a, i, s, acc -> onAdd(n, a, i, s, acc); adding = false })
    }
}

@Composable
private fun DayCell(day: Int, hasPayment: Boolean, isToday: Boolean, modifier: Modifier) {
    Box(modifier.aspectRatio(1f).padding(2.dp), contentAlignment = Alignment.Center) {
        Box(
            Modifier
                .fillMaxSize()
                .clip(CircleShape)
                .background(if (hasPayment) MaterialTheme.colorScheme.primaryContainer else androidx.compose.ui.graphics.Color.Transparent)
                .border(2.dp, if (isToday) GoldFace else androidx.compose.ui.graphics.Color.Transparent, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                day.toString(),
                style = MaterialTheme.typography.bodyMedium,
                color = if (hasPayment) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AddSubscriptionDialog(
    accounts: List<Account>,
    onDismiss: () -> Unit,
    onAdd: (String, Long, Interval, LocalDate, String) -> Unit,
) {
    var name by remember { mutableStateOf("") }
    var amount by remember { mutableStateOf("") }
    var interval by remember { mutableStateOf(Interval.MONTHLY) }
    var start by remember { mutableStateOf(LocalDate.now().toString()) }
    val names = accountNames(accounts)
    var account by remember { mutableStateOf(names.first()) }

    val minor = parseMinor(amount)
    val day = parseDate(start)
    val ok = name.isNotBlank() && minor != null && day != null

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("New subscription") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SectionLabel("Name")
                MoneyField(name, { name = it })
                SectionLabel("Amount ($CURRENCY)")
                MoneyField(amount, { amount = it }, keyboard = KeyboardType.Decimal)
                SectionLabel("Repeats")
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Interval.values().forEach { MoneyChip(it.name.lowercase(), interval == it) { interval = it } }
                }
                SectionLabel("First payment (yyyy-mm-dd)")
                MoneyField(start, { start = it })
                SectionLabel("Paid with")
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    names.forEach { MoneyChip(it, account == it) { account = it } }
                }
            }
        },
        confirmButton = {
            TextButton(enabled = ok, onClick = { if (minor != null && day != null) onAdd(name, minor, interval, day, account) }) { Text("Add") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

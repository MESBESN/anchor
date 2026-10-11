package com.mesbesn.anchor.ui.screens

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.ui.text.style.TextAlign
import com.mesbesn.anchor.ui.AnchorCard
import com.mesbesn.anchor.ui.Motion
import com.mesbesn.anchor.ui.RollingText
import com.mesbesn.anchor.ui.StepButton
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
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mesbesn.anchor.data.MoneyEntry
import com.mesbesn.anchor.money.formatMoney
import com.mesbesn.anchor.money.weekReport
import com.mesbesn.anchor.money.weekStart
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.theme.Gold
import java.time.LocalDate
import java.time.format.DateTimeFormatter

private val DayHeading = DateTimeFormatter.ofPattern("EEEE d MMM")
private val RangeEnd = DateTimeFormatter.ofPattern("d MMM")

/**
 * The week, day by day: which day money went out, on what, and how much.
 *
 * Opened from the budget card on the Money tab. The arrows walk back through
 * earlier weeks, each read against the limit it had (with a monthly budget,
 * every week's limit is its own); there is no walking forward
 * past the current week, because nothing has been spent there yet. Tap an
 * entry to correct it, as on the Money tab itself.
 */
@Composable
fun WeekReportScreen(
    entries: List<MoneyEntry>,
    limitFor: (weekStart: LocalDate) -> Long,
    onEdit: (Long) -> Unit,
    onBack: () -> Unit,
) {
    val today = LocalDate.now()
    val thisWeek = weekStart(today)
    var start by remember { mutableStateOf(thisWeek) }
    val days = weekReport(entries, start)
    val spent = days.sumOf { it.total }
    val weeklyBudget = limitFor(start)
    val left = weeklyBudget - spent

    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 16.dp),
    ) {
        MoneyHeader(back = "Back", onBack = onBack)

        Spacer(Modifier.height(4.dp))
        Text("The week", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground)

        Spacer(Modifier.height(12.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            StepButton(Icons.Rounded.ChevronLeft, "Previous week", enabled = true) { start = start.minusWeeks(1) }
            AnimatedContent(
                targetState = start,
                modifier = Modifier.weight(1f),
                transitionSpec = {
                    val forward = targetState > initialState
                    (slideInHorizontally(Motion.settle()) { if (forward) it / 3 else -it / 3 } + fadeIn(tween(180))) togetherWith
                        (slideOutHorizontally(Motion.settle()) { if (forward) -it / 3 else it / 3 } + fadeOut(tween(120)))
                },
                label = "week-range",
            ) { shown ->
                Text(
                    "${shown.format(RangeEnd)} – ${shown.plusDays(6).format(RangeEnd)}",
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            StepButton(Icons.Rounded.ChevronRight, "Next week", enabled = start < thisWeek) { start = start.plusWeeks(1) }
        }

        Spacer(Modifier.height(12.dp))
        AnchorCard {
          Row {
            Total("Spent", formatMoney(spent), MaterialTheme.colorScheme.onSurface, Modifier.weight(1f))
            Total("Limit", formatMoney(weeklyBudget), MaterialTheme.colorScheme.onSurface, Modifier.weight(1f))
            Total("Left", formatMoney(left), if (left < 0) MaterialTheme.colorScheme.error else IncomeGreen, Modifier.weight(1f))
          }
        }

        Spacer(Modifier.height(12.dp))
        AnchorCard {
            WeekBarsChart(days, weeklyBudget, today)
        }

        Spacer(Modifier.height(20.dp))
        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            days.forEach { day ->
                AnchorCard(padding = 16.dp) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(
                                day.date.format(DayHeading),
                                style = MaterialTheme.typography.titleSmall,
                                color = if (day.date == today) Gold else MaterialTheme.colorScheme.onSurface,
                            )
                        }
                        Text(
                            if (day.entries.isEmpty()) "—" else formatMoney(day.total),
                            style = MaterialTheme.typography.titleSmall,
                            color = if (day.entries.isEmpty()) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
                        )
                    }
                    day.entries.forEach { e ->
                        Spacer(Modifier.height(10.dp))
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .clickable { onEdit(e.id) },
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(e.category, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                val meta = listOfNotNull(e.account, e.note).joinToString("  ·  ")
                                Text(meta, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            Text("−" + formatMoney(e.amountMinor), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface)
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(40.dp))
    }
}

@Composable
private fun Total(label: String, value: String, color: Color, modifier: Modifier) {
    Column(modifier) {
        SectionLabel(label)
        Spacer(Modifier.height(4.dp))
        RollingText(value, style = MaterialTheme.typography.titleMedium, color = color)
    }
}

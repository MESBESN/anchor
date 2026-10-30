package com.mesbesn.anchor.ui.screens

import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.mesbesn.anchor.calendar.CalendarWeek
import com.mesbesn.anchor.calendar.HOURS
import com.mesbesn.anchor.calendar.MAX_TEXT
import com.mesbesn.anchor.calendar.TimedHabit
import com.mesbesn.anchor.calendar.hourRange
import com.mesbesn.anchor.ui.AnchorCard
import com.mesbesn.anchor.ui.AnchorField
import com.mesbesn.anchor.ui.HeaderAction
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.theme.Gold
import com.mesbesn.anchor.work.WorkRepository
import java.time.LocalDate
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.util.Locale
import kotlinx.coroutines.launch

/** Which slot the editor is open on. [hour] null is the line for the whole day. */
private data class Editing(val date: String, val hour: Int?)

/**
 * The week an hour at a time, one day per page: swipe between days, or tap
 * one in the strip. Each hour holds a plan and what happened; under the hours
 * is a line for the day as a whole. Habits with a time sit in their hour, and
 * the week's Work goals and roadmap steps fold away at the top.
 *
 * [addRequests] counts presses of the home screen's plus: each one opens the
 * hour you are in (today), or the day line (any other day).
 */
@Composable
fun CalendarScreen(
    week: CalendarWeek,
    contentPadding: PaddingValues,
    addRequests: Int,
    onShiftWeek: (Long) -> Unit,
    onThisWeek: () -> Unit,
    onSave: (date: String, hour: Int?, plan: String, actual: String) -> Unit,
) {
    val today = LocalDate.now().toString()
    val thisWeek = WorkRepository.weekStart(today)
    val scope = rememberCoroutineScope()
    var editing by remember { mutableStateOf<Editing?>(null) }

    if (week.days.isEmpty()) return

    // A new week opens on today if today is in it, otherwise on its Friday.
    val pager = androidx.compose.runtime.key(week.friday) {
        rememberPagerState(initialPage = week.days.indexOf(today).coerceAtLeast(0)) { 7 }
    }
    val selected = week.days[pager.currentPage]

    // Starts at the count already made, so coming back to this page does not
    // replay a press that was handled before it left.
    var handled by rememberSaveable { androidx.compose.runtime.mutableIntStateOf(addRequests) }
    LaunchedEffect(addRequests) {
        if (addRequests <= handled) return@LaunchedEffect
        handled = addRequests
        val hour = LocalTime.now().hour
        editing = Editing(selected, hour.takeIf { selected == today && it in HOURS })
    }

    Column(Modifier.fillMaxSize().padding(top = contentPadding.calculateTopPadding())) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            StepIcon(Icons.Rounded.ChevronLeft, "Previous week") { onShiftWeek(-1) }
            Text(
                WorkRepository.weekLabel(week.friday),
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onBackground,
            )
            StepIcon(Icons.Rounded.ChevronRight, "Next week") { onShiftWeek(1) }
            Spacer(Modifier.weight(1f))
            if (week.friday != thisWeek) HeaderAction("This week", onThisWeek)
        }

        DayStrip(
            days = week.days,
            selected = pager.currentPage,
            today = today,
            onSelect = { scope.launch { pager.animateScrollToPage(it) } },
        )

        HorizontalPager(state = pager, modifier = Modifier.weight(1f), beyondViewportPageCount = 1) { page ->
            val date = week.days[page]
            val nowHour = LocalTime.now().hour
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(
                    start = 20.dp,
                    end = 20.dp,
                    top = 8.dp,
                    bottom = contentPadding.calculateBottomPadding() + 24.dp,
                ),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                item { WeekPanel(week) }
                item {
                    Text(
                        LocalDate.parse(date).format(DateTimeFormatter.ofPattern("EEEE d MMMM")),
                        style = MaterialTheme.typography.titleLarge,
                        color = MaterialTheme.colorScheme.onBackground,
                        modifier = Modifier.padding(top = 8.dp, bottom = 4.dp),
                    )
                }
                items(HOURS, key = { it }) { hour ->
                    val slot = week.slot(date, hour)
                    HourRow(
                        hour = hour,
                        plan = slot?.plan.orEmpty(),
                        actual = slot?.actual.orEmpty(),
                        habits = week.habitsAt(hour),
                        now = date == today && hour == nowHour,
                        past = date < today || (date == today && hour < nowHour),
                        onClick = { editing = Editing(date, hour) },
                    )
                }
                item {
                    DayLine(
                        note = week.slot(date, null)?.plan.orEmpty(),
                        habits = week.outsideHabits,
                        onClick = { editing = Editing(date, null) },
                    )
                }
            }
        }
    }

    editing?.let { e ->
        val slot = week.slot(e.date, e.hour)
        SlotEditor(
            editing = e,
            plan = slot?.plan.orEmpty(),
            actual = slot?.actual.orEmpty(),
            habits = if (e.hour == null) week.outsideHabits else week.habitsAt(e.hour),
            onSave = { plan, actual ->
                onSave(e.date, e.hour, plan, actual)
                editing = null
            },
            onDismiss = { editing = null },
        )
    }
}

@Composable
private fun StepIcon(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, onClick: () -> Unit) {
    Box(
        Modifier
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick, role = Role.Button)
            .padding(10.dp),
    ) {
        Icon(icon, contentDescription = label, tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/** Fri to Thu, the day's initial over its number. Today is ringed, the day on screen is filled. */
@Composable
private fun DayStrip(days: List<String>, selected: Int, today: String, onSelect: (Int) -> Unit) {
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        days.forEachIndexed { i, iso ->
            val date = LocalDate.parse(iso)
            val isSelected = i == selected
            val shape = RoundedCornerShape(14.dp)
            Column(
                Modifier
                    .weight(1f)
                    .clip(shape)
                    .background(if (isSelected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface)
                    .border(
                        1.5.dp,
                        if (iso == today) Gold else MaterialTheme.colorScheme.outlineVariant,
                        shape,
                    )
                    .clickable(role = Role.Tab) { onSelect(i) }
                    .padding(vertical = 8.dp)
                    .semantics { contentDescription = date.format(DateTimeFormatter.ofPattern("EEEE d MMMM")) },
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    date.dayOfWeek.getDisplayName(TextStyle.NARROW, Locale.getDefault()),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Text(
                    "${date.dayOfMonth}",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Normal,
                    color = MaterialTheme.colorScheme.onSurface,
                )
            }
        }
    }
}

@Composable
private fun HourRow(
    hour: Int,
    plan: String,
    actual: String,
    habits: List<TimedHabit>,
    now: Boolean,
    past: Boolean,
    onClick: () -> Unit,
) {
    val shape = RoundedCornerShape(12.dp)
    Row(
        Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(
                when {
                    now -> MaterialTheme.colorScheme.primaryContainer
                    past -> MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f)
                    else -> MaterialTheme.colorScheme.surface
                },
            )
            .border(1.dp, if (now) Gold else MaterialTheme.colorScheme.outlineVariant, shape)
            .clickable(onClickLabel = "Edit ${hourRange(hour)}", onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Text(
            "${hour.toString().padStart(2, '0')}:00",
            style = MaterialTheme.typography.labelLarge,
            color = if (now) Gold else MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.width(52.dp),
        )
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            habits.forEach { HabitTag("${it.atTime} ${it.title}") }
            if (plan.isNotEmpty()) {
                Text(plan, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface, maxLines = 3, overflow = TextOverflow.Ellipsis)
            }
            if (actual.isNotEmpty()) {
                Text(
                    "→ $actual",
                    style = MaterialTheme.typography.bodySmall,
                    fontStyle = FontStyle.Italic,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (plan.isEmpty() && actual.isEmpty() && habits.isEmpty()) {
                Text("—", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.outline)
            }
        }
    }
}

@Composable
private fun DayLine(note: String, habits: List<TimedHabit>, onClick: () -> Unit) {
    AnchorCard(Modifier.fillMaxWidth().padding(top = 8.dp), onClick = onClick) {
        SectionLabel("The whole day")
        Spacer(Modifier.height(6.dp))
        habits.forEach {
            HabitTag("${it.atTime} ${it.title}")
            Spacer(Modifier.height(3.dp))
        }
        Text(
            note.ifEmpty { "Anything that belongs to today but to no hour." },
            style = MaterialTheme.typography.bodyMedium,
            color = if (note.isEmpty()) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
        )
    }
}

@Composable
private fun HabitTag(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.labelSmall,
        color = MaterialTheme.colorScheme.onSecondaryContainer,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(MaterialTheme.colorScheme.secondaryContainer)
            .padding(horizontal = 8.dp, vertical = 2.dp),
    )
}

/** The week's Work goals and roadmap, folded to one line until tapped. */
@Composable
private fun WeekPanel(week: CalendarWeek) {
    val goals = week.work.sumOf { it.goals.size }
    val done = week.work.sumOf { p -> p.goals.count { it.done } }
    val steps = week.roadmap.active.size
    val due = week.roadmap.deadlines.size
    if (goals == 0 && steps == 0 && due == 0) return
    var open by rememberSaveable { mutableStateOf(false) }
    AnchorCard(Modifier.fillMaxWidth().animateContentSize(), onClick = { open = !open }, padding = 14.dp) {
        val summary = listOfNotNull(
            "$done of $goals goals".takeIf { goals > 0 },
            "$steps in progress".takeIf { steps > 0 },
            "$due due".takeIf { due > 0 },
        ).joinToString(" · ")
        Row(verticalAlignment = Alignment.CenterVertically) {
            SectionLabel("This week", Modifier.weight(1f))
            Text(summary, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (open) {
            week.work.forEach { project ->
                Spacer(Modifier.height(10.dp))
                Text(project.name, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurface)
                project.goals.forEach { g ->
                    Text(
                        (if (g.done) "✓ " else "· ") + g.title + if (g.carried) "  (carried)" else "",
                        style = MaterialTheme.typography.bodySmall,
                        color = if (g.done) Gold else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            if (steps > 0) {
                Spacer(Modifier.height(10.dp))
                Text("Roadmap, in progress", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurface)
                week.roadmap.active.forEach {
                    Text("· ${it.title}  (${it.roadmap})", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            if (due > 0) {
                Spacer(Modifier.height(10.dp))
                Text("Due this week", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurface)
                week.roadmap.deadlines.forEach {
                    val day = LocalDate.parse(it.date).format(DateTimeFormatter.ofPattern("EEE d"))
                    Text(
                        "· ${it.title}, $day, ${it.left} ${if (it.left == 1) "step" else "steps"} left",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}

@Composable
private fun SlotEditor(
    editing: Editing,
    plan: String,
    actual: String,
    habits: List<TimedHabit>,
    onSave: (plan: String, actual: String) -> Unit,
    onDismiss: () -> Unit,
) {
    var planText by remember(editing) { mutableStateOf(plan) }
    var actualText by remember(editing) { mutableStateOf(actual) }
    val isDay = editing.hour == null
    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Column {
                Text(LocalDate.parse(editing.date).format(DateTimeFormatter.ofPattern("EEEE d MMMM")))
                Text(
                    if (isDay) "The whole day" else hourRange(editing.hour!!),
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        },
        text = {
            Column {
                habits.forEach {
                    HabitTag("${it.atTime} ${it.title}")
                    Spacer(Modifier.height(4.dp))
                }
                if (habits.isNotEmpty()) Spacer(Modifier.height(8.dp))
                SectionLabel(if (isDay) "For the day" else "Plan")
                Spacer(Modifier.height(6.dp))
                AnchorField(
                    planText,
                    { if (it.length <= MAX_TEXT) planText = it },
                    placeholder = if (isDay) "Anything that belongs to today" else "What this hour is for",
                    lines = if (isDay) 5 else 3,
                )
                if (!isDay) {
                    Spacer(Modifier.height(14.dp))
                    SectionLabel("What happened")
                    Spacer(Modifier.height(6.dp))
                    AnchorField(
                        actualText,
                        { if (it.length <= MAX_TEXT) actualText = it },
                        placeholder = "Filled in after, if it went differently",
                        lines = 3,
                    )
                }
            }
        },
        confirmButton = { TextButton(onClick = { onSave(planText, actualText) }) { Text("Save") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

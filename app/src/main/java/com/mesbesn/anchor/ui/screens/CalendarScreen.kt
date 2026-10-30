package com.mesbesn.anchor.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationVector1D
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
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
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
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
import com.mesbesn.anchor.calendar.dayProgress
import com.mesbesn.anchor.calendar.hourRange
import com.mesbesn.anchor.calendar.slotId
import com.mesbesn.anchor.ui.AnchorBar
import com.mesbesn.anchor.ui.AnchorCard
import com.mesbesn.anchor.ui.AnchorField
import com.mesbesn.anchor.ui.Buzz
import com.mesbesn.anchor.ui.HeaderAction
import com.mesbesn.anchor.ui.Lip
import com.mesbesn.anchor.ui.LipButton
import com.mesbesn.anchor.ui.Motion
import com.mesbesn.anchor.ui.RollingText
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.rememberBuzz
import com.mesbesn.anchor.ui.theme.Gold
import com.mesbesn.anchor.work.WorkRepository
import java.time.LocalDate
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.util.Locale
import kotlinx.coroutines.launch

/** Which slot is open for writing. [hour] null is the line for the whole day. */
private data class Editing(val date: String, val hour: Int?)

/** Rows above the first hour in each day's list: the week panel, then the day's title and bar. */
private const val ROWS_BEFORE_HOURS = 2

private fun rowIndex(hour: Int?): Int = ROWS_BEFORE_HOURS + (hour?.let { it - HOURS.first() } ?: HOURS.size)

/**
 * The week an hour at a time, one day per page: swipe between days, or tap
 * one in the strip. Every hour is a card that presses down, opens in place to
 * write in, and once it has a plan gets the same tick as a habit: one tap and
 * it happened. A bar under the day's name fills as the ticks land, and the
 * last one is celebrated.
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
    onSetDone: (date: String, hour: Int, done: Boolean) -> Unit,
    onDayDone: () -> Unit,
) {
    val today = LocalDate.now().toString()
    val thisWeek = WorkRepository.weekStart(today)
    val scope = rememberCoroutineScope()
    val buzz = rememberBuzz()
    var editing by remember { mutableStateOf<Editing?>(null) }
    // The slot that was just saved, and a count so saving it twice pops twice.
    var saved by remember { mutableStateOf<Pair<String, Int>?>(null) }
    // Set by a tick made here, so a day that is already complete when you
    // swipe to it is not celebrated again.
    var armed by remember { mutableStateOf(false) }

    if (week.days.isEmpty()) return

    // A new week opens on today if today is in it, otherwise on its Friday.
    val pager = key(week.friday) {
        rememberPagerState(initialPage = week.days.indexOf(today).coerceAtLeast(0)) { 7 }
    }
    val lists = remember(week.friday) { List(7) { LazyListState() } }
    val selected = week.days[pager.currentPage]

    fun open(target: Editing) {
        editing = target
        val page = week.days.indexOf(target.date)
        scope.launch { lists[page].animateScrollToItem(rowIndex(target.hour)) }
    }

    // Starts at the count already made, so coming back to this page does not
    // replay a press that was handled before it left.
    var handled by rememberSaveable { mutableIntStateOf(addRequests) }
    LaunchedEffect(addRequests) {
        if (addRequests <= handled) return@LaunchedEffect
        handled = addRequests
        val hour = LocalTime.now().hour
        open(Editing(selected, hour.takeIf { selected == today && it in HOURS }))
    }

    val progressToday = dayProgress(week.slots.values, selected)
    LaunchedEffect(progressToday.complete, selected) {
        if (armed && progressToday.complete) {
            armed = false
            onDayDone()
        }
    }

    Column(Modifier.fillMaxSize().padding(top = contentPadding.calculateTopPadding())) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            StepIcon(Icons.Rounded.ChevronLeft, "Previous week") { editing = null; onShiftWeek(-1) }
            RollingText(
                WorkRepository.weekLabel(week.friday),
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onBackground,
            )
            StepIcon(Icons.Rounded.ChevronRight, "Next week") { editing = null; onShiftWeek(1) }
            Spacer(Modifier.weight(1f))
            if (week.friday != thisWeek) HeaderAction("This week", { editing = null; onThisWeek() })
        }

        DayStrip(
            days = week.days,
            selected = pager.currentPage,
            today = today,
            progress = { dayProgress(week.slots.values, it).let { p -> p.done to p.planned } },
            onSelect = {
                buzz(Buzz.Tap)
                scope.launch { pager.animateScrollToPage(it) }
            },
        )

        HorizontalPager(state = pager, modifier = Modifier.weight(1f), beyondViewportPageCount = 1) { page ->
            val date = week.days[page]
            val nowHour = LocalTime.now().hour
            val progress = dayProgress(week.slots.values, date)
            LazyColumn(
                state = lists[page],
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(
                    start = 20.dp,
                    end = 20.dp,
                    top = 8.dp,
                    // Room under the last card for the keyboard to push it up into.
                    bottom = contentPadding.calculateBottomPadding() + 240.dp,
                ),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                item(key = "week") { WeekPanel(week) }
                item(key = "title") { DayHeader(date, progress.done, progress.planned) }
                items(HOURS, key = { it }) { hour ->
                    val slot = week.slot(date, hour)
                    val id = slotId(date, hour)
                    HourCard(
                        hour = hour,
                        plan = slot?.plan.orEmpty(),
                        actual = slot?.actual.orEmpty(),
                        done = slot?.done ?: false,
                        habits = week.habitsAt(hour),
                        now = date == today && hour == nowHour,
                        past = date < today || (date == today && hour < nowHour),
                        editing = editing == Editing(date, hour),
                        savedTick = saved?.takeIf { it.first == id }?.second ?: 0,
                        onOpen = { open(Editing(date, hour)) },
                        onCancel = { editing = null },
                        onSave = { plan, actual ->
                            onSave(date, hour, plan, actual)
                            buzz(Buzz.Confirm)
                            editing = null
                            saved = id to ((saved?.second ?: 0) + 1)
                        },
                        onToggle = { isDone ->
                            buzz(if (isDone) Buzz.Confirm else Buzz.Tap)
                            if (isDone) armed = true
                            onSetDone(date, hour, isDone)
                        },
                    )
                }
                item(key = "day") {
                    val id = slotId(date, null)
                    DayCard(
                        note = week.slot(date, null)?.plan.orEmpty(),
                        habits = week.outsideHabits,
                        editing = editing == Editing(date, null),
                        savedTick = saved?.takeIf { it.first == id }?.second ?: 0,
                        onOpen = { open(Editing(date, null)) },
                        onCancel = { editing = null },
                        onSave = { note ->
                            onSave(date, null, note, "")
                            buzz(Buzz.Confirm)
                            editing = null
                            saved = id to ((saved?.second ?: 0) + 1)
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun StepIcon(icon: ImageVector, label: String, onClick: () -> Unit) {
    val buzz = rememberBuzz()
    Box(
        Modifier
            .clip(RoundedCornerShape(12.dp))
            .clickable(role = Role.Button) { buzz(Buzz.Tap); onClick() }
            .padding(10.dp),
    ) {
        Icon(icon, contentDescription = label, tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/**
 * Fri to Thu, the day's initial over its number, on keys that press down.
 * Today has a gold edge, the day on screen is filled, and a day whose whole
 * plan happened gets a gold dot.
 */
@Composable
private fun DayStrip(
    days: List<String>,
    selected: Int,
    today: String,
    progress: (String) -> Pair<Int, Int>,
    onSelect: (Int) -> Unit,
) {
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        days.forEachIndexed { i, iso ->
            val date = LocalDate.parse(iso)
            val isSelected = i == selected
            val (done, planned) = progress(iso)
            Lip(
                Modifier
                    .weight(1f)
                    .semantics { contentDescription = date.format(DateTimeFormatter.ofPattern("EEEE d MMMM")) },
                face = if (isSelected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
                edge = if (iso == today) Gold else MaterialTheme.colorScheme.outline,
                shape = RoundedCornerShape(14.dp),
                onClick = { onSelect(i) },
                contentAlignment = Alignment.Center,
            ) {
                Column(Modifier.padding(vertical = 7.dp), horizontalAlignment = Alignment.CenterHorizontally) {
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
                    Box(
                        Modifier
                            .padding(top = 3.dp)
                            .width(6.dp)
                            .height(6.dp)
                            .clip(RoundedCornerShape(50))
                            .background(
                                when {
                                    planned > 0 && done == planned -> Gold
                                    planned > 0 -> MaterialTheme.colorScheme.outlineVariant
                                    else -> androidx.compose.ui.graphics.Color.Transparent
                                },
                            ),
                    )
                }
            }
        }
    }
}

/** The day's name, and the bar that fills as its planned hours are ticked. */
@Composable
private fun DayHeader(date: String, done: Int, planned: Int) {
    Column(Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 4.dp)) {
        Text(
            LocalDate.parse(date).format(DateTimeFormatter.ofPattern("EEEE d MMMM")),
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.onBackground,
        )
        Spacer(Modifier.height(6.dp))
        if (planned == 0) {
            Text(
                "Plan an hour and it fills this day's bar.",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else {
            RollingText(
                if (done == planned) "All $planned planned hours done" else "$done of $planned planned hours done",
                style = MaterialTheme.typography.labelMedium,
                color = if (done == planned) Gold else MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(6.dp))
            AnchorBar(done.toFloat() / planned)
        }
    }
}

/** Pops a card once each time [tick] goes up: the save landing. */
@Composable
private fun rememberPop(tick: Int): Animatable<Float, AnimationVector1D> {
    val scale = remember { Animatable(1f) }
    LaunchedEffect(tick) {
        if (tick == 0) return@LaunchedEffect
        scale.snapTo(0.95f)
        scale.animateTo(1f, Motion.pop())
    }
    return scale
}

@Composable
private fun HourCard(
    hour: Int,
    plan: String,
    actual: String,
    done: Boolean,
    habits: List<TimedHabit>,
    now: Boolean,
    past: Boolean,
    editing: Boolean,
    savedTick: Int,
    onOpen: () -> Unit,
    onCancel: () -> Unit,
    onSave: (plan: String, actual: String) -> Unit,
    onToggle: (Boolean) -> Unit,
) {
    val pop = rememberPop(savedTick)
    // Ticked at once, not when the database answers, as on the Habits page.
    var ticked by remember(done) { mutableStateOf(done) }
    Lip(
        Modifier
            .fillMaxWidth()
            .graphicsLayer { scaleX = pop.value; scaleY = pop.value }
            .animateContentSize(Motion.settle()),
        face = when {
            ticked -> MaterialTheme.colorScheme.primaryContainer
            now -> MaterialTheme.colorScheme.surface
            past -> MaterialTheme.colorScheme.surfaceVariant
            else -> MaterialTheme.colorScheme.surface
        },
        edge = if (now || editing) Gold else MaterialTheme.colorScheme.outline,
        onClick = if (editing) null else onOpen,
        buzz = Buzz.Tap,
    ) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    "${hour.toString().padStart(2, '0')}:00",
                    style = MaterialTheme.typography.labelLarge,
                    color = if (now) Gold else MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.width(52.dp),
                )
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    if (habits.isNotEmpty()) HabitTags(habits)
                    if (!editing) {
                        if (plan.isNotEmpty()) {
                            Text(
                                plan,
                                style = MaterialTheme.typography.bodyLarge,
                                color = MaterialTheme.colorScheme.onSurface,
                                maxLines = 3,
                                overflow = TextOverflow.Ellipsis,
                            )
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
                            Text("Tap to plan", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.outline)
                        }
                    } else {
                        Text(hourRange(hour), style = MaterialTheme.typography.labelMedium, color = Gold)
                    }
                }
                if (!editing && plan.isNotEmpty()) {
                    Spacer(Modifier.width(10.dp))
                    Check(
                        done = ticked,
                        enabled = true,
                        onClick = {
                            ticked = !ticked
                            onToggle(ticked)
                        },
                        description = if (ticked) "${hourRange(hour)} done" else "Mark ${hourRange(hour)} done",
                    )
                }
            }
            AnimatedVisibility(editing, enter = fadeIn() + expandVertically(Motion.settle()), exit = fadeOut() + shrinkVertically(Motion.settle())) {
                HourEditor(plan, actual, onCancel, onSave)
            }
        }
    }
}

@Composable
private fun HourEditor(plan: String, actual: String, onCancel: () -> Unit, onSave: (String, String) -> Unit) {
    var planText by remember { mutableStateOf(plan) }
    var actualText by remember { mutableStateOf(actual) }
    Column(Modifier.padding(top = 12.dp)) {
        SectionLabel("Plan")
        Spacer(Modifier.height(6.dp))
        AnchorField(planText, { if (it.length <= MAX_TEXT) planText = it }, placeholder = "What this hour is for", lines = 2)
        Spacer(Modifier.height(12.dp))
        SectionLabel("What happened")
        Spacer(Modifier.height(6.dp))
        AnchorField(actualText, { if (it.length <= MAX_TEXT) actualText = it }, placeholder = "Only if it went differently", lines = 2)
        Spacer(Modifier.height(14.dp))
        EditorActions(onCancel) { onSave(planText, actualText) }
    }
}

@Composable
private fun EditorActions(onCancel: () -> Unit, onSave: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        HeaderAction("Cancel", onCancel)
        Spacer(Modifier.weight(1f))
        LipButton("Save", onSave, buzz = Buzz.Confirm)
    }
}

@Composable
private fun DayCard(
    note: String,
    habits: List<TimedHabit>,
    editing: Boolean,
    savedTick: Int,
    onOpen: () -> Unit,
    onCancel: () -> Unit,
    onSave: (String) -> Unit,
) {
    val pop = rememberPop(savedTick)
    AnchorCard(
        Modifier
            .fillMaxWidth()
            .padding(top = 6.dp)
            .graphicsLayer { scaleX = pop.value; scaleY = pop.value }
            .animateContentSize(Motion.settle()),
        onClick = if (editing) null else onOpen,
    ) {
        SectionLabel("The whole day")
        Spacer(Modifier.height(6.dp))
        if (habits.isNotEmpty()) {
            HabitTags(habits)
            Spacer(Modifier.height(6.dp))
        }
        if (editing) {
            var text by remember { mutableStateOf(note) }
            AnchorField(text, { if (it.length <= MAX_TEXT) text = it }, placeholder = "Anything that belongs to today", lines = 4)
            Spacer(Modifier.height(14.dp))
            EditorActions(onCancel) { onSave(text) }
        } else {
            Text(
                note.ifEmpty { "Anything that belongs to today but to no hour." },
                style = MaterialTheme.typography.bodyMedium,
                color = if (note.isEmpty()) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
            )
        }
    }
}

/**
 * One habit is shown as itself. Two or more fold into a count so a busy hour
 * stays one line; tap the count to see them, in time order.
 */
@Composable
private fun HabitTags(habits: List<TimedHabit>) {
    if (habits.size == 1) {
        HabitTag("${habits[0].atTime} ${habits[0].title}")
        return
    }
    var open by remember { mutableStateOf(false) }
    val buzz = rememberBuzz()
    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Row(
            Modifier
                .clip(RoundedCornerShape(50))
                .background(MaterialTheme.colorScheme.secondaryContainer)
                .clickable(onClickLabel = if (open) "Hide habits" else "Show habits") { buzz(Buzz.Tap); open = !open }
                .padding(start = 8.dp, end = 4.dp, top = 2.dp, bottom = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("${habits.size} habits", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSecondaryContainer)
            Icon(
                if (open) Icons.Rounded.KeyboardArrowUp else Icons.Rounded.KeyboardArrowDown,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSecondaryContainer,
                modifier = Modifier.width(16.dp).height(16.dp),
            )
        }
        AnimatedVisibility(open, enter = fadeIn() + expandVertically(Motion.settle()), exit = fadeOut() + shrinkVertically(Motion.settle())) {
            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                habits.sortedBy { it.atTime }.forEach { HabitTag("${it.atTime} ${it.title}") }
            }
        }
    }
}

@Composable
private fun HabitTag(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.labelSmall,
        color = MaterialTheme.colorScheme.onSecondaryContainer,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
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
    AnchorCard(Modifier.fillMaxWidth().animateContentSize(Motion.settle()), onClick = { open = !open }, padding = 14.dp) {
        val summary = listOfNotNull(
            "$done of $goals goals".takeIf { goals > 0 },
            "$steps in progress".takeIf { steps > 0 },
            "$due due".takeIf { due > 0 },
        ).joinToString(" · ")
        Row(verticalAlignment = Alignment.CenterVertically) {
            SectionLabel("This week", Modifier.weight(1f))
            Text(summary, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Icon(
                if (open) Icons.Rounded.KeyboardArrowUp else Icons.Rounded.KeyboardArrowDown,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
            )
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

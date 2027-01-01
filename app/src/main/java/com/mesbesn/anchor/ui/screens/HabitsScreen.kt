package com.mesbesn.anchor.ui.screens

import com.mesbesn.anchor.ui.theme.Fraunces
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.mesbesn.anchor.habits.GoalInput
import com.mesbesn.anchor.habits.GoalMath
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.layout.width
import com.mesbesn.anchor.habits.HabitView
import com.mesbesn.anchor.ui.LipButton
import androidx.compose.foundation.layout.fillMaxWidth
import com.mesbesn.anchor.ui.AnchorCard
import com.mesbesn.anchor.ui.Buzz
import com.mesbesn.anchor.ui.EmptyState
import com.mesbesn.anchor.ui.Lip
import com.mesbesn.anchor.ui.Motion
import com.mesbesn.anchor.ui.RollingText
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.rememberBuzz
import com.mesbesn.anchor.ui.theme.Gold
import com.mesbesn.anchor.ui.theme.GoldFace
import com.mesbesn.anchor.ui.theme.GoldLip
import com.mesbesn.anchor.ui.theme.OnGold
import kotlinx.coroutines.launch

/**
 * Today's practices.
 *
 * Deliberately quiet: no reminders, no badges, no count of what you have
 * failed to do. The rest of the app pushes exactly one thing at you and never
 * stacks a second on top; a daily list that nagged would be the pile-up this
 * app exists to avoid.
 */
@Composable
fun HabitsScreen(
    habits: List<HabitView>,
    contentPadding: PaddingValues,
    onToggle: (String, Boolean) -> Unit,
    onOpen: (String) -> Unit,
    onReorder: (List<String>) -> Unit = {},
    onAmount: (String, Int) -> Unit = { _, _ -> },
    onFinish: (HabitView, GoalInput?, String?) -> Unit = { _, _, _ -> },
) {
    val active = habits.filter { !it.archived }
    val archived = habits.filter { it.archived }
    val finished = habits.flatMap { it.finishedGoals }.sortedByDescending { it.goalDoneOn }
    var amountFor by remember { mutableStateOf<String?>(null) }
    var finishing by remember { mutableStateOf<String?>(null) }
    // One habit open at a time, so the list stays one line per habit.
    var expanded by remember { mutableStateOf<String?>(null) }
    habits.firstOrNull { it.syncId == amountFor }?.let { habit ->
        AmountDialog(habit, onDismiss = { amountFor = null }) { amount ->
            onAmount(habit.syncId, amount)
            amountFor = null
        }
    }
    habits.firstOrNull { it.syncId == finishing }?.let { habit ->
        FinishDialog(habit, onDismiss = { finishing = null }) { next, title ->
            onFinish(habit, next, title)
            finishing = null
        }
    }

    // Routines sit at the top: one row each, the checklist full screen on tap.
    val routines = rememberRoutines()
    val context = androidx.compose.ui.platform.LocalContext.current
    val routineScope = androidx.compose.runtime.rememberCoroutineScope()
    var openRoutine by remember { mutableStateOf<String?>(null) }
    var editNewRoutine by remember { mutableStateOf(false) }
    var naming by remember { mutableStateOf(false) }
    if (naming) {
        NewRoutineDialog(onDismiss = { naming = false }) { name, time ->
            naming = false
            routineScope.launch {
                val id = com.mesbesn.anchor.habits.RoutineRepository.get(context).create(name, time, null)
                editNewRoutine = true
                openRoutine = id
            }
        }
    }
    openRoutine?.let { id ->
        RoutineSheet(
            startId = id,
            routines = routines,
            habits = habits,
            startEditing = editNewRoutine,
            onClose = { openRoutine = null; editNewRoutine = false },
        )
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = 20.dp,
            end = 20.dp,
            top = contentPadding.calculateTopPadding() + 8.dp,
            bottom = contentPadding.calculateBottomPadding() + 24.dp,
        ),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item(key = "routines-head") { RoutinesHeader(onNew = { naming = true }, modifier = Modifier.animateItem()) }
        items(routines.filter { !it.archived }, key = { "routine-" + it.syncId }) { routine ->
            RoutineRow(routine, onOpen = { editNewRoutine = false; openRoutine = routine.syncId }, modifier = Modifier.animateItem())
        }
        item(key = "habits-head") {
            Column(Modifier.animateItem()) {
                Spacer(Modifier.height(10.dp))
                SectionLabel("Habits")
            }
        }
        if (active.isEmpty() && archived.isEmpty()) {
            item(key = "empty") {
                EmptyState(
                    title = "Nothing yet",
                    body = "A habit is a lesson you stopped needing to be reminded of. Add one with the plus below.",
                )
            }
        }
        itemsIndexed(active, key = { _, habit -> habit.syncId }) { index, habit ->
            HabitRow(
                habit = habit,
                onToggle = { done -> onToggle(habit.syncId, done) },
                onOpen = { onOpen(habit.syncId) },
                onAmount = { amountFor = habit.syncId },
                onFinish = { finishing = habit.syncId },
                expanded = expanded == habit.syncId,
                onExpand = { expanded = if (expanded == habit.syncId) null else habit.syncId },
                // Arrows rather than dragging: a drag needs a real device under
                // a thumb to get right, and an order you cannot change at all is
                // worse than one you change a step at a time.
                onMoveUp = if (index > 0) {
                    { onReorder(active.map { it.syncId }.swapped(index, index - 1)) }
                } else {
                    null
                },
                onMoveDown = if (index < active.lastIndex) {
                    { onReorder(active.map { it.syncId }.swapped(index, index + 1)) }
                } else {
                    null
                },
                modifier = Modifier.animateItem(),
            )
        }

        if (finished.isNotEmpty()) {
            item(key = "finished") {
                Column(Modifier.animateItem()) {
                    Spacer(Modifier.height(18.dp))
                    SectionLabel("Finished")
                }
            }
            items(finished, key = { "finished-" + it.syncId }) { version ->
                Box(Modifier.animateItem()) { FinishedGoalCard(version) }
            }
        }

        if (archived.isNotEmpty() || routines.any { it.archived }) {
            item(key = "stopped") {
                Column(Modifier.animateItem()) {
                    Spacer(Modifier.height(18.dp))
                    SectionLabel("Stopped")
                }
            }
            items(routines.filter { it.archived }, key = { "routine-" + it.syncId }) { routine ->
                RoutineRow(routine, onOpen = { editNewRoutine = false; openRoutine = routine.syncId }, modifier = Modifier.animateItem())
            }
            items(archived, key = { it.syncId }) { habit ->
                HabitRow(
                    habit = habit,
                    onToggle = {},
                    onOpen = { onOpen(habit.syncId) },
                    dimmed = true,
                    expanded = expanded == habit.syncId,
                    onExpand = { expanded = if (expanded == habit.syncId) null else habit.syncId },
                    modifier = Modifier.animateItem(),
                )
            }
        }
    }
}

/**
 * One habit, one clean line: the tick, the title, and on the right either the
 * goal's bar and count or the streak. Tapping the line opens the rest (time,
 * version, the plan, logging, the finish line, moving it) underneath.
 */
@Composable
private fun HabitRow(
    habit: HabitView,
    onToggle: (Boolean) -> Unit,
    onOpen: () -> Unit,
    modifier: Modifier = Modifier,
    dimmed: Boolean = false,
    expanded: Boolean = false,
    onExpand: (() -> Unit)? = null,
    onMoveUp: (() -> Unit)? = null,
    onMoveDown: (() -> Unit)? = null,
    onAmount: (() -> Unit)? = null,
    onFinish: (() -> Unit)? = null,
) {
    // Ticked here at once, not when the database answers: the moment of
    // doing it is the whole point of the screen.
    var done by remember(habit.doneToday) { mutableStateOf(habit.doneToday) }
    val streak = when {
        done == habit.doneToday -> habit.streak
        done -> habit.streak + 1
        else -> (habit.streak - 1).coerceAtLeast(0)
    }
    val buzz = rememberBuzz()
    val goal = habit.goal
    val status = habit.goalStatus

    AnchorCard(modifier.animateContentSize(Motion.settle()), onClick = onExpand ?: onOpen, padding = 12.dp) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Check(
                done = done,
                enabled = !dimmed,
                onLongClick = onAmount?.takeIf { goal != null },
                onClick = {
                    done = !done
                    buzz(if (done) Buzz.Confirm else Buzz.Tap)
                    onToggle(done)
                },
            )
            Spacer(Modifier.size(12.dp))
            Text(
                habit.title,
                style = MaterialTheme.typography.titleMedium,
                color = if (dimmed) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Spacer(Modifier.size(10.dp))
            if (goal != null && status != null) {
                goal.total?.let { total ->
                    GoalBar(status.progress, total, reached = status.reached, dimmed = dimmed, modifier = Modifier.width(64.dp))
                    Spacer(Modifier.size(8.dp))
                }
                Text(
                    goal.total?.let { "${status.progress}/$it" } ?: "${status.progress} ${goal.unit}",
                    style = MaterialTheme.typography.labelMedium,
                    color = if (status.reached) Gold else MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                )
            } else if (streak > 0 && !dimmed) {
                StreakBadge(
                    streak,
                    lit = done,
                    style = MaterialTheme.typography.labelMedium,
                    color = if (done) Gold else MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        if (expanded) {
            Column(Modifier.padding(start = 58.dp, top = 8.dp)) {
                Text(
                    buildString {
                        habit.atTime?.let { append("$it  ·  ") }
                        append("v${habit.version}")
                        if (streak > 0 && !dimmed) append("  ·  $streak day${if (streak == 1) "" else "s"} running")
                        if (goal != null) append("  ·  ${goal.daily} ${goal.unit} a day")
                    },
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (goal != null && status != null) {
                    Spacer(Modifier.height(6.dp))
                    Text(
                        GoalMath.progressLine(goal, status),
                        style = MaterialTheme.typography.labelMedium,
                        color = if (status.reached) Gold else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    GoalMath.nudge(goal, status)?.takeIf { !dimmed }?.let { line ->
                        Spacer(Modifier.height(4.dp))
                        Text(
                            line,
                            style = MaterialTheme.typography.labelMedium,
                            color = if (status.catchUp != null || status.offPlan) Gold else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                Spacer(Modifier.height(12.dp))
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (goal != null && status != null && !dimmed) {
                        if (status.reached && onFinish != null) {
                            LipButton("Finish line \uD83C\uDF89", onClick = onFinish, buzz = Buzz.Confirm)
                        } else if (onAmount != null) {
                            LipButton("Log ${goal.unit}", onClick = onAmount, secondary = true, buzz = Buzz.Tap)
                        }
                    }
                    LipButton("Open", onClick = onOpen, secondary = true)
                    Spacer(Modifier.weight(1f))
                    if (onMoveUp != null || onMoveDown != null) {
                        MoveButton(Icons.Rounded.KeyboardArrowUp, "Move up", onMoveUp)
                        MoveButton(Icons.Rounded.KeyboardArrowDown, "Move down", onMoveDown)
                    }
                }
            }
        }
    }
}

/**
 * The tick. Done, it pops -- shrinks a touch and springs back past its size --
 * fills gold, and the check draws itself in.
 */
@Composable
internal fun Check(
    done: Boolean,
    enabled: Boolean,
    onClick: () -> Unit,
    description: String = if (done) "Done today" else "Not done today",
    onLongClick: (() -> Unit)? = null,
) {
    val scale = remember { Animatable(1f) }
    val draw = remember { Animatable(if (done) 1f else 0f) }
    var seen by remember { mutableStateOf(done) }
    LaunchedEffect(done) {
        if (done == seen) return@LaunchedEffect
        seen = done
        if (done) {
            launch { draw.snapTo(0f); draw.animateTo(1f, tween(260, delayMillis = 60)) }
            scale.snapTo(0.78f)
            scale.animateTo(1f, Motion.pop())
        } else {
            draw.snapTo(0f)
            scale.snapTo(0.92f)
            scale.animateTo(1f, Motion.press())
        }
    }
    val ink = OnGold
    Lip(
        Modifier
            .size(width = 46.dp, height = 49.dp)
            .graphicsLayer { scaleX = scale.value; scaleY = scale.value },
        face = if (done) GoldFace else MaterialTheme.colorScheme.surface,
        edge = if (done) GoldLip else MaterialTheme.colorScheme.outline,
        shape = CircleShape,
        depth = 3.dp,
        outlined = !done,
        onClick = onClick,
        enabled = enabled,
        contentAlignment = Alignment.Center,
        onLongClick = onLongClick,
    ) {
        Canvas(Modifier.size(22.dp).semantics { contentDescription = description }) {
            if (draw.value <= 0f) return@Canvas
            val path = Path().apply {
                moveTo(size.width * 0.16f, size.height * 0.54f)
                lineTo(size.width * 0.40f, size.height * 0.76f)
                lineTo(size.width * 0.86f, size.height * 0.26f)
            }
            val measure = PathMeasure().apply { setPath(path, false) }
            val partial = Path()
            measure.getSegment(0f, measure.length * draw.value, partial, true)
            drawPath(partial, ink, style = Stroke(3.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
    }
}

@Composable
private fun MoveButton(icon: ImageVector, label: String, onClick: (() -> Unit)?) {
    Box(
        Modifier
            .size(30.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant)
            .clickable(enabled = onClick != null) { onClick?.invoke() },
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            icon,
            contentDescription = label,
            tint = if (onClick != null) {
                MaterialTheme.colorScheme.onSurfaceVariant
            } else {
                MaterialTheme.colorScheme.outline
            },
            modifier = Modifier.size(20.dp),
        )
    }
}

private fun List<String>.swapped(a: Int, b: Int): List<String> =
    toMutableList().also { it[a] = this[b]; it[b] = this[a] }

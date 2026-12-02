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

    if (active.isEmpty() && archived.isEmpty()) {
        EmptyState(
            title = "Nothing yet",
            body = "A habit is a lesson you stopped needing to be reminded of. Add one with the plus below.",
            modifier = Modifier.padding(contentPadding),
        )
        return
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
        itemsIndexed(active, key = { _, habit -> habit.syncId }) { index, habit ->
            HabitRow(
                habit = habit,
                onToggle = { done -> onToggle(habit.syncId, done) },
                onOpen = { onOpen(habit.syncId) },
                onAmount = { amountFor = habit.syncId },
                onFinish = { finishing = habit.syncId },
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

        if (archived.isNotEmpty()) {
            item(key = "stopped") {
                Column(Modifier.animateItem()) {
                    Spacer(Modifier.height(18.dp))
                    SectionLabel("Stopped")
                }
            }
            items(archived, key = { it.syncId }) { habit ->
                HabitRow(
                    habit = habit,
                    onToggle = {},
                    onOpen = { onOpen(habit.syncId) },
                    dimmed = true,
                    modifier = Modifier.animateItem(),
                )
            }
        }
    }
}

@Composable
private fun HabitRow(
    habit: HabitView,
    onToggle: (Boolean) -> Unit,
    onOpen: () -> Unit,
    modifier: Modifier = Modifier,
    dimmed: Boolean = false,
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

    AnchorCard(modifier, onClick = onOpen, padding = 14.dp) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Check(
                done = done,
                enabled = !dimmed,
                onLongClick = onAmount?.takeIf { habit.goal != null },
                onClick = {
                    done = !done
                    buzz(if (done) Buzz.Confirm else Buzz.Tap)
                    onToggle(done)
                },
            )

            Spacer(Modifier.size(14.dp))

            Column(Modifier.weight(1f)) {
                Text(
                    habit.title,
                    style = MaterialTheme.typography.titleMedium,
                    color = if (dimmed) {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    } else {
                        MaterialTheme.colorScheme.onSurface
                    },
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(3.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    habit.atTime?.let { time ->
                        Text(
                            "$time  ",
                            style = MaterialTheme.typography.labelMedium,
                            color = Gold,
                        )
                    }
                    Text(
                        "v${habit.version}",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    if (streak > 0 && !dimmed) {
                        Text(
                            "  ·  ",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        RollingText(
                            "$streak day${if (streak == 1) "" else "s"} running",
                            style = MaterialTheme.typography.labelMedium,
                            color = if (done) Gold else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                GoalLines(habit, dimmed)
            }

            if (onMoveUp != null || onMoveDown != null) {
                Column {
                    MoveButton(Icons.Rounded.KeyboardArrowUp, "Move up", onMoveUp)
                    Spacer(Modifier.height(4.dp))
                    MoveButton(Icons.Rounded.KeyboardArrowDown, "Move down", onMoveDown)
                }
            }
        }
        if (habit.goalStatus?.reached == true && onFinish != null && !dimmed) {
            Spacer(Modifier.height(12.dp))
            LipButton("Finish line reached \uD83C\uDF89", onClick = onFinish, buzz = Buzz.Confirm, modifier = Modifier.fillMaxWidth())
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

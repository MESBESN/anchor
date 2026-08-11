package com.mesbesn.anchor.ui.screens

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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mesbesn.anchor.habits.HabitView
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.theme.AnchorTheme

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
) {
    val active = habits.filter { !it.archived }
    val archived = habits.filter { it.archived }

    if (active.isEmpty() && archived.isEmpty()) {
        EmptyHabits(contentPadding)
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
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        itemsIndexed(active, key = { _, habit -> habit.syncId }) { index, habit ->
            HabitRow(
                habit = habit,
                onToggle = { onToggle(habit.syncId, !habit.doneToday) },
                onOpen = { onOpen(habit.syncId) },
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
            )
        }

        if (archived.isNotEmpty()) {
            item {
                Spacer(Modifier.height(18.dp))
                SectionLabel("Stopped")
                Spacer(Modifier.height(10.dp))
            }
            items(archived, key = { it.syncId }) { habit ->
                HabitRow(
                    habit = habit,
                    onToggle = {},
                    onOpen = { onOpen(habit.syncId) },
                    dimmed = true,
                )
            }
        }
    }
}

@Composable
private fun HabitRow(
    habit: HabitView,
    onToggle: () -> Unit,
    onOpen: () -> Unit,
    dimmed: Boolean = false,
    onMoveUp: (() -> Unit)? = null,
    onMoveDown: (() -> Unit)? = null,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(MaterialTheme.colorScheme.surface)
            .clickable(onClick = onOpen)
            .padding(14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier
                .size(26.dp)
                .clip(CircleShape)
                .background(if (habit.doneToday) AnchorTheme.colors.accent else MaterialTheme.colorScheme.surfaceVariant)
                .border(
                    width = 1.dp,
                    color = if (habit.doneToday) AnchorTheme.colors.accent else MaterialTheme.colorScheme.outline,
                    shape = CircleShape,
                )
                .clickable(enabled = !dimmed, onClick = onToggle),
            contentAlignment = Alignment.Center,
        ) {
            if (habit.doneToday) {
                Icon(
                    Icons.Outlined.Check,
                    contentDescription = "Done today",
                    tint = AnchorTheme.colors.onAccent,
                    modifier = Modifier.size(16.dp),
                )
            }
        }

        Spacer(Modifier.size(14.dp))

        Column(Modifier.weight(1f)) {
            Text(
                habit.title,
                style = MaterialTheme.typography.bodyLarge,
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
                        style = MaterialTheme.typography.labelSmall,
                        color = AnchorTheme.colors.accentInk,
                    )
                }
                Text(
                    "v${habit.version}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (habit.streak > 0 && !dimmed) {
                    Text(
                        "  ·  ${habit.streak} day${if (habit.streak == 1) "" else "s"} running",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }

        if (onMoveUp != null || onMoveDown != null) {
            Column {
                MoveButton("\u2191", onMoveUp)
                Spacer(Modifier.height(4.dp))
                MoveButton("\u2193", onMoveDown)
            }
        }
    }
}

@Composable
private fun MoveButton(glyph: String, onClick: (() -> Unit)?) {
    Box(
        Modifier
            .size(26.dp)
            .clip(RoundedCornerShape(8.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant)
            .clickable(enabled = onClick != null) { onClick?.invoke() },
        contentAlignment = Alignment.Center,
    ) {
        Text(
            glyph,
            style = MaterialTheme.typography.labelMedium,
            color = if (onClick != null) {
                MaterialTheme.colorScheme.onSurfaceVariant
            } else {
                MaterialTheme.colorScheme.outline
            },
        )
    }
}

private fun List<String>.swapped(a: Int, b: Int): List<String> =
    toMutableList().also { it[a] = this[b]; it[b] = this[a] }

@Composable
private fun EmptyHabits(contentPadding: PaddingValues) {
    Box(
        Modifier
            .fillMaxSize()
            .padding(contentPadding)
            .padding(horizontal = 40.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                "Nothing yet",
                fontFamily = FontFamily.Serif,
                fontSize = 22.sp,
                color = MaterialTheme.colorScheme.onBackground,
            )
            Spacer(Modifier.height(10.dp))
            Text(
                "A habit is a lesson you stopped needing to be reminded of. " +
                    "Add one with the button below.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

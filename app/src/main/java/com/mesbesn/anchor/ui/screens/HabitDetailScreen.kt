package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.text.BasicTextField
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
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mesbesn.anchor.habits.Bump
import com.mesbesn.anchor.habits.HabitView
import com.mesbesn.anchor.habits.isValidTime
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.formatDay
import com.mesbesn.anchor.ui.theme.AnchorTheme

/**
 * A habit, its current wording, and everything it used to say.
 *
 * Editing here appends a version rather than replacing one. The entries in
 * this app cannot be changed at all, because the past cannot; a habit points
 * the other way, at what you intend to keep doing, and that is allowed to get
 * better. What is not allowed is for the older intention to vanish.
 */
@Composable
fun HabitDetailScreen(
    habit: HabitView?,
    onSave: (String, String?, Bump, String?) -> Unit,
    onArchive: (Boolean) -> Unit,
    onBack: () -> Unit,
) {
    if (habit == null) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("Not found.", color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        return
    }

    var editing by remember(habit.syncId) { mutableStateOf(false) }
    var title by remember(habit.syncId, habit.version) { mutableStateOf(habit.title) }
    var note by remember(habit.syncId, habit.version) { mutableStateOf(habit.note.orEmpty()) }
    var bump by remember(habit.syncId) { mutableStateOf(Bump.PATCH) }
    var atTime by remember(habit.syncId, habit.version) { mutableStateOf(habit.atTime.orEmpty()) }

    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 16.dp),
    ) {
        Text(
            "Back",
            style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.clickable(onClick = onBack),
        )
        Spacer(Modifier.height(20.dp))

        if (editing) {
            SectionLabel("The habit")
            Spacer(Modifier.height(8.dp))
            FieldBox {
                BasicTextField(
                    value = title,
                    onValueChange = { title = it },
                    textStyle = MaterialTheme.typography.bodyLarge.copy(
                        color = MaterialTheme.colorScheme.onSurface,
                    ),
                    cursorBrush = SolidColor(AnchorTheme.colors.accentInk),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            Spacer(Modifier.height(14.dp))
            SectionLabel("Why, if it needs saying")
            Spacer(Modifier.height(8.dp))
            FieldBox {
                BasicTextField(
                    value = note,
                    onValueChange = { note = it },
                    textStyle = MaterialTheme.typography.bodyMedium.copy(
                        color = MaterialTheme.colorScheme.onSurface,
                    ),
                    cursorBrush = SolidColor(AnchorTheme.colors.accentInk),
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            Spacer(Modifier.height(14.dp))
            SectionLabel("Time of day")
            Spacer(Modifier.height(8.dp))
            FieldBox {
                BasicTextField(
                    value = atTime,
                    onValueChange = { atTime = it },
                    textStyle = MaterialTheme.typography.bodyMedium.copy(
                        color = MaterialTheme.colorScheme.onSurface,
                    ),
                    cursorBrush = SolidColor(AnchorTheme.colors.accentInk),
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            Spacer(Modifier.height(20.dp))
            SectionLabel("What kind of change is this")
            Spacer(Modifier.height(4.dp))
            Text(
                // The app cannot tell these apart by looking at the text, and
                // a version number nobody trusts is worse than none at all.
                "Only you know whether this is a correction or a different promise.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                BumpChip("Wording", nextVersion(habit.version, Bump.PATCH), bump == Bump.PATCH) {
                    bump = Bump.PATCH
                }
                BumpChip("Refinement", nextVersion(habit.version, Bump.MINOR), bump == Bump.MINOR) {
                    bump = Bump.MINOR
                }
                BumpChip("Rethink", nextVersion(habit.version, Bump.MAJOR), bump == Bump.MAJOR) {
                    bump = Bump.MAJOR
                }
            }

            Spacer(Modifier.height(24.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                PrimaryAction("Save as v${nextVersion(habit.version, bump)}") {
                    if (title.isNotBlank()) {
                        onSave(
                            title,
                            note.takeIf { it.isNotBlank() },
                            bump,
                            atTime.takeIf { isValidTime(it) },
                        )
                        editing = false
                    }
                }
                SecondaryAction("Cancel") {
                    title = habit.title
                    note = habit.note.orEmpty()
                    editing = false
                }
            }
        } else {
            Text(
                habit.title,
                fontFamily = FontFamily.Serif,
                fontSize = 24.sp,
                color = MaterialTheme.colorScheme.onBackground,
            )
            if (!habit.note.isNullOrBlank()) {
                Spacer(Modifier.height(10.dp))
                Text(
                    habit.note,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Spacer(Modifier.height(14.dp))
            Text(
                buildString {
                    habit.atTime?.let { append("$it  \u00b7  ") }
                    append("v${habit.version}")
                    if (habit.streak > 0) {
                        append("  ·  ${habit.streak} day${if (habit.streak == 1) "" else "s"} running")
                    }
                },
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            Spacer(Modifier.height(22.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                PrimaryAction("Improve it") { editing = true }
                SecondaryAction(if (habit.archived) "Start again" else "Stop this") {
                    onArchive(!habit.archived)
                }
            }
        }

        if (habit.history.size > 1) {
            Spacer(Modifier.height(30.dp))
            SectionLabel("How it has changed")
            Spacer(Modifier.height(12.dp))
            habit.history.forEach { version ->
                Column(Modifier.padding(bottom = 14.dp)) {
                    Text(
                        "v${version.version}  ·  ${formatDay(version.createdAt)}",
                        style = MaterialTheme.typography.labelSmall,
                        color = AnchorTheme.colors.accentInk,
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        version.atTime?.let { "${version.title}  \u00b7  $it" } ?: version.title,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                    if (!version.note.isNullOrBlank()) {
                        Spacer(Modifier.height(2.dp))
                        Text(
                            version.note,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
    }
}

/** Shows what the number will become, so the choice is concrete rather than abstract. */
private fun nextVersion(current: String, bump: Bump): String {
    val parts = current.split(".").mapNotNull { it.toIntOrNull() }
    val (major, minor, patch) = if (parts.size == 3) {
        Triple(parts[0], parts[1], parts[2])
    } else {
        Triple(0, 0, 0)
    }
    return when (bump) {
        Bump.MAJOR -> "${major + 1}.0.0"
        Bump.MINOR -> "$major.${minor + 1}.0"
        Bump.PATCH -> "$major.$minor.${patch + 1}"
    }
}

@Composable
private fun BumpChip(label: String, version: String, selected: Boolean, onClick: () -> Unit) {
    Column(
        Modifier
            .clip(RoundedCornerShape(10.dp))
            .background(
                if (selected) MaterialTheme.colorScheme.primaryContainer
                else MaterialTheme.colorScheme.surface,
            )
            .border(
                width = 1.dp,
                color = if (selected) AnchorTheme.colors.accentInk else MaterialTheme.colorScheme.outline,
                shape = RoundedCornerShape(10.dp),
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            label,
            style = MaterialTheme.typography.labelMedium,
            color = if (selected) MaterialTheme.colorScheme.onPrimaryContainer
            else MaterialTheme.colorScheme.onSurface,
        )
        Text(
            version,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun FieldBox(content: @Composable () -> Unit) {
    Box(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surface)
            .padding(14.dp),
    ) { content() }
}

@Composable
private fun PrimaryAction(label: String, onClick: () -> Unit) {
    Box(
        Modifier
            .clip(RoundedCornerShape(12.dp))
            .background(AnchorTheme.colors.ink)
            .clickable(onClick = onClick)
            .padding(horizontal = 18.dp, vertical = 11.dp),
    ) {
        Text(
            label,
            style = MaterialTheme.typography.labelLarge,
            color = AnchorTheme.colors.textInverse,
        )
    }
}

@Composable
private fun SecondaryAction(label: String, onClick: () -> Unit) {
    Box(
        Modifier
            .clip(RoundedCornerShape(12.dp))
            .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 18.dp, vertical = 11.dp),
    ) {
        Text(
            label,
            style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

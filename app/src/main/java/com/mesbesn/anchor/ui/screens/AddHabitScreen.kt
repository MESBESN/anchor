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
import androidx.compose.foundation.layout.imePadding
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
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mesbesn.anchor.data.Entry
import com.mesbesn.anchor.habits.isValidTime
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.theme.AnchorTheme

/**
 * Writing a new habit.
 *
 * A habit can point back at the lesson it came from, but does not have to.
 * Most will: you learn something in a review and turn it into a daily
 * practice. Some are just "walk thirty minutes", and inventing a lesson to
 * justify that would be friction for its own sake.
 */
@Composable
fun AddHabitScreen(
    entries: List<Entry>,
    onSave: (title: String, note: String?, entrySyncId: String?, atTime: String?) -> Unit,
    onCancel: () -> Unit,
) {
    var title by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var linkedEntryId by remember { mutableStateOf<String?>(null) }
    var atTime by remember { mutableStateOf("") }

    val linkable = remember(entries) { entries.filter { it.syncId != null }.take(30) }

    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 16.dp),
    ) {
        Row {
            Text(
                "Cancel",
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.clickable(onClick = onCancel),
            )
            Spacer(Modifier.weight(1f))
            Text(
                "Save",
                style = MaterialTheme.typography.labelLarge,
                color = if (title.isBlank()) MaterialTheme.colorScheme.outline else AnchorTheme.colors.accentInk,
                modifier = Modifier.clickable(enabled = title.isNotBlank()) {
                    onSave(
                        title.trim(),
                        note.trim().takeIf { it.isNotEmpty() },
                        linkedEntryId,
                        atTime.takeIf { isValidTime(it) },
                    )
                },
            )
        }

        Spacer(Modifier.height(24.dp))
        Text(
            "A new habit",
            fontFamily = FontFamily.Serif,
            fontSize = 24.sp,
            color = MaterialTheme.colorScheme.onBackground,
        )
        Spacer(Modifier.height(6.dp))
        Text(
            "Every day, no exceptions. It starts at v0.0.0 and can be improved later.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        Spacer(Modifier.height(24.dp))
        SectionLabel("What you will do")
        Spacer(Modifier.height(8.dp))
        Field(value = title, onValueChange = { title = it })

        Spacer(Modifier.height(18.dp))
        SectionLabel("Why, if it needs saying")
        Spacer(Modifier.height(8.dp))
        Field(value = note, onValueChange = { note = it })

        Spacer(Modifier.height(18.dp))
        SectionLabel("Time of day")
        Spacer(Modifier.height(4.dp))
        Text(
            // Habits send no notifications at all, by design: the review queue
            // pushes exactly one thing at you and a daily nag would be the
            // pile-up this app exists to avoid.
            "Optional, 24-hour like 07:30. Nothing fires at it \u2014 it orders your list.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(8.dp))
        Field(value = atTime, onValueChange = { atTime = it })

        if (linkable.isNotEmpty()) {
            Spacer(Modifier.height(24.dp))
            SectionLabel("From a lesson (optional)")
            Spacer(Modifier.height(10.dp))
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                linkable.forEach { entry ->
                    val selected = linkedEntryId == entry.syncId
                    Box(
                        Modifier
                            .fillMaxWidth()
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
                            .clickable {
                                linkedEntryId = if (selected) null else entry.syncId
                            }
                            .padding(12.dp),
                    ) {
                        Text(
                            entry.lesson,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurface,
                            maxLines = 2,
                        )
                    }
                }
            }
        }

        Spacer(Modifier.height(40.dp))
    }
}

@Composable
private fun Field(value: String, onValueChange: (String) -> Unit) {
    Box(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surface)
            .padding(14.dp),
    ) {
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            textStyle = MaterialTheme.typography.bodyLarge.copy(
                color = MaterialTheme.colorScheme.onSurface,
            ),
            cursorBrush = SolidColor(AnchorTheme.colors.accentInk),
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

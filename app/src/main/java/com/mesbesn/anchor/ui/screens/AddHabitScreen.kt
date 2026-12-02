package com.mesbesn.anchor.ui.screens

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import com.mesbesn.anchor.ui.Buzz
import com.mesbesn.anchor.ui.HeaderAction
import com.mesbesn.anchor.ui.Lip
import com.mesbesn.anchor.ui.LipButton
import com.mesbesn.anchor.ui.ScreenHeader
import com.mesbesn.anchor.ui.theme.GoldFace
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
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mesbesn.anchor.data.Entry
import com.mesbesn.anchor.habits.GoalInput
import com.mesbesn.anchor.habits.GoalMath
import com.mesbesn.anchor.habits.isValidTime
import com.mesbesn.anchor.ui.AnchorField
import com.mesbesn.anchor.ui.SelectChip
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.theme.Gold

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
    onSave: (title: String, note: String?, entrySyncId: String?, atTime: String?, goal: GoalInput?) -> Unit,
    onCancel: () -> Unit,
) {
    var withGoal by rememberSaveable { mutableStateOf(false) }
    var daily by rememberSaveable { mutableStateOf("") }
    var unit by rememberSaveable { mutableStateOf("") }
    var total by rememberSaveable { mutableStateOf("") }
    var already by rememberSaveable { mutableStateOf("") }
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
        val goal = if (withGoal) goalInput(daily, unit, total, already) else null
        val ready = title.isNotBlank() && (!withGoal || goal != null)
        val save = {
            if (ready) {
                onSave(
                    title.trim(),
                    note.trim().takeIf { it.isNotEmpty() },
                    linkedEntryId,
                    atTime.takeIf { isValidTime(it) },
                    goal,
                )
            }
        }
        ScreenHeader(
            title = "A new habit",
            subtitle = "Every day, no exceptions. It starts at v0.0.0 and can be improved later.",
            onBack = onCancel,
            backIcon = Icons.Rounded.Close,
            backLabel = "Cancel",
        ) {
            HeaderAction("Save", onClick = save, enabled = ready)
        }

        Spacer(Modifier.height(20.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            SelectChip("A habit", selected = !withGoal, onClick = { withGoal = false })
            SelectChip("A habit with a goal", selected = withGoal, onClick = { withGoal = true })
        }

        Spacer(Modifier.height(20.dp))
        SectionLabel("What you will do")
        Spacer(Modifier.height(8.dp))
        AnchorField(title, { title = it }, placeholder = if (withGoal) "Read Atomic Habits" else null)

        if (withGoal) {
            Spacer(Modifier.height(18.dp))
            SectionLabel("Every day")
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                AnchorField(daily, { daily = it.filter(Char::isDigit).take(6) }, Modifier.weight(1f), placeholder = "10", keyboard = KeyboardType.Number)
                AnchorField(unit, { unit = it.take(20) }, Modifier.weight(1.4f), placeholder = "pages", capitalization = KeyboardCapitalization.None)
            }

            Spacer(Modifier.height(18.dp))
            SectionLabel("The finish line (optional)")
            Spacer(Modifier.height(4.dp))
            Text(
                "How much in all, like the book's 320 pages. Leave it empty for a goal that never ends.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(8.dp))
            AnchorField(total, { total = it.filter(Char::isDigit).take(7) }, placeholder = "320", keyboard = KeyboardType.Number)

            if (total.isNotEmpty()) {
                Spacer(Modifier.height(18.dp))
                SectionLabel("Already done (optional)")
                Spacer(Modifier.height(8.dp))
                AnchorField(already, { already = it.filter(Char::isDigit).take(7) }, placeholder = "0", keyboard = KeyboardType.Number)
                goal?.total?.let { t ->
                    val days = (t - goal.base + goal.daily - 1).coerceAtLeast(0) / goal.daily
                    Spacer(Modifier.height(8.dp))
                    Text(
                        if (days <= 0) "Already there." else "At ${goal.daily} a day, that is $days day${if (days == 1) "" else "s"}: done ~${GoalMath.day(java.time.LocalDate.now().plusDays(days - 1L))}.",
                        style = MaterialTheme.typography.bodySmall,
                        color = Gold,
                    )
                }
            }
        }

        Spacer(Modifier.height(18.dp))
        SectionLabel("Why, if it needs saying")
        Spacer(Modifier.height(8.dp))
        Field(value = note, onValueChange = { note = it })

        Spacer(Modifier.height(18.dp))
        SectionLabel("Time of day")
        Spacer(Modifier.height(4.dp))
        Text(
            if (withGoal) {
                "Optional, 24-hour like 21:00. A reminder comes then with today's amount, unless it is already done."
            } else {
                "Optional, 24-hour like 07:30. It orders your list, and a reminder comes then if it is not done."
            },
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
                    Lip(
                        face = if (selected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
                        edge = if (selected) GoldFace else MaterialTheme.colorScheme.outline,
                        shape = RoundedCornerShape(14.dp),
                        onClick = { linkedEntryId = if (selected) null else entry.syncId },
                        buzz = Buzz.Tap,
                    ) {
                        Text(
                            entry.lesson,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurface,
                            maxLines = 2,
                            modifier = Modifier.fillMaxWidth().padding(14.dp),
                        )
                    }
                }
            }
        }

        Spacer(Modifier.height(28.dp))
        LipButton("Add habit", onClick = save, enabled = ready, buzz = Buzz.Confirm, modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(40.dp))
    }
}

/** The goal the form describes, or null while the daily amount or unit is missing. */
private fun goalInput(daily: String, unit: String, total: String, already: String): GoalInput? {
    val perDay = daily.toIntOrNull()?.takeIf { it > 0 } ?: return null
    val what = unit.trim().takeIf { it.isNotEmpty() } ?: return null
    val all = total.toIntOrNull()?.takeIf { it > 0 }
    return GoalInput(perDay, what, all, if (all == null) 0 else already.toIntOrNull()?.coerceIn(0, all) ?: 0)
}

@Composable
private fun Field(value: String, onValueChange: (String) -> Unit) = AnchorField(value, onValueChange)

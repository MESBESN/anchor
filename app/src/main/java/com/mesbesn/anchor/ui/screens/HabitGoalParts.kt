package com.mesbesn.anchor.ui.screens

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import com.mesbesn.anchor.data.HabitVersion
import com.mesbesn.anchor.habits.GoalInput
import com.mesbesn.anchor.habits.GoalMath
import com.mesbesn.anchor.habits.HabitView
import com.mesbesn.anchor.ui.AnchorCard
import com.mesbesn.anchor.ui.AnchorField
import com.mesbesn.anchor.ui.Buzz
import com.mesbesn.anchor.ui.LipButton
import com.mesbesn.anchor.ui.Motion
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.theme.Gold
import com.mesbesn.anchor.ui.theme.GoldFace
import java.time.LocalDate

/**
 * The goal under a habit's title: where it stands, a bar to the finish line,
 * and the one line today needs (catch up, or what is left of today).
 */
@Composable
internal fun GoalLines(habit: HabitView, dimmed: Boolean) {
    val goal = habit.goal ?: return
    val status = habit.goalStatus ?: return
    Spacer(Modifier.height(6.dp))
    Text(
        GoalMath.progressLine(goal, status),
        style = MaterialTheme.typography.labelMedium,
        color = if (status.reached) Gold else MaterialTheme.colorScheme.onSurfaceVariant,
    )
    goal.total?.let { total ->
        val target = (status.progress.toFloat() / total).coerceIn(0f, 1f)
        val fraction by animateFloatAsState(target, Motion.settle(), label = "goal-bar")
        Spacer(Modifier.height(6.dp))
        Box(
            Modifier
                .fillMaxWidth()
                .height(6.dp)
                .clip(RoundedCornerShape(3.dp))
                .background(MaterialTheme.colorScheme.surfaceVariant),
        ) {
            Box(
                Modifier
                    .fillMaxWidth(fraction)
                    .height(6.dp)
                    .clip(RoundedCornerShape(3.dp))
                    .background(if (dimmed) MaterialTheme.colorScheme.outline else GoldFace),
            )
        }
    }
    if (!dimmed) {
        GoalMath.nudge(goal, status)?.let { line ->
            Spacer(Modifier.height(6.dp))
            Text(
                line,
                style = MaterialTheme.typography.labelMedium,
                color = if (status.catchUp != null || status.offPlan) Gold else MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

/** A long press on the tick: how much today really was. Zero takes the day back. */
@Composable
internal fun AmountDialog(habit: HabitView, onDismiss: () -> Unit, onSave: (Int) -> Unit) {
    val goal = habit.goal ?: return
    val logged = habit.goalStatus?.loggedToday ?: 0
    var value by remember { mutableStateOf(if (logged > 0) logged.toString() else goal.daily.toString()) }
    GoalDialog(onDismiss) {
        Text(habit.title, style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onSurface, textAlign = TextAlign.Center)
        Spacer(Modifier.height(6.dp))
        Text(
            "How many ${goal.unit} today? The daily goal is ${goal.daily}.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(16.dp))
        AnchorField(value, { value = it.filter(Char::isDigit).take(6) }, keyboard = KeyboardType.Number, textStyle = MaterialTheme.typography.headlineMedium)
        Spacer(Modifier.height(16.dp))
        LipButton("Save", onClick = { onSave(value.toIntOrNull() ?: 0) }, buzz = Buzz.Confirm, modifier = Modifier.fillMaxWidth())
        TextButton(onClick = onDismiss, modifier = Modifier.padding(top = 4.dp)) { Text("Cancel") }
    }
}

/**
 * The finish line. Finishing puts the goal on the shelf and stops the habit;
 * "next one" keeps the habit and its daily amount and asks for the new target.
 */
@Composable
internal fun FinishDialog(habit: HabitView, onDismiss: () -> Unit, onFinish: (next: GoalInput?, nextTitle: String?) -> Unit) {
    val goal = habit.goal ?: return
    var choosingNext by remember { mutableStateOf(false) }
    var title by remember { mutableStateOf("") }
    var daily by remember { mutableStateOf(goal.daily.toString()) }
    var total by remember { mutableStateOf("") }
    GoalDialog(onDismiss) {
        if (!choosingNext) {
            Text("🏆", style = MaterialTheme.typography.displayMedium)
            Spacer(Modifier.height(10.dp))
            Text("You did it!", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onSurface, textAlign = TextAlign.Center)
            Spacer(Modifier.height(8.dp))
            Text(
                "${habit.title}: ${goal.total} ${goal.unit}, started ${GoalMath.day(LocalDate.parse(goal.startedOn))}.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(18.dp))
            LipButton("Next one", onClick = { choosingNext = true }, buzz = Buzz.Tap, modifier = Modifier.fillMaxWidth())
            Spacer(Modifier.height(10.dp))
            LipButton("Finish", onClick = { onFinish(null, null) }, secondary = true, buzz = Buzz.Confirm, modifier = Modifier.fillMaxWidth())
            TextButton(onClick = onDismiss, modifier = Modifier.padding(top = 4.dp)) { Text("Not yet") }
        } else {
            Text("The next one", style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onSurface)
            Spacer(Modifier.height(14.dp))
            SectionLabel("What you will do")
            Spacer(Modifier.height(6.dp))
            AnchorField(title, { title = it }, placeholder = habit.title)
            Spacer(Modifier.height(12.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Bottom) {
                Column(Modifier.weight(1f)) {
                    SectionLabel("Every day")
                    Spacer(Modifier.height(6.dp))
                    AnchorField(daily, { daily = it.filter(Char::isDigit).take(6) }, keyboard = KeyboardType.Number)
                }
                Column(Modifier.weight(1f)) {
                    SectionLabel("In all")
                    Spacer(Modifier.height(6.dp))
                    AnchorField(total, { total = it.filter(Char::isDigit).take(7) }, placeholder = goal.unit, keyboard = KeyboardType.Number)
                }
            }
            Spacer(Modifier.height(18.dp))
            val perDay = daily.toIntOrNull()?.takeIf { it > 0 }
            LipButton(
                "Start it",
                onClick = {
                    if (perDay != null) onFinish(GoalInput(perDay, goal.unit, total.toIntOrNull()?.takeIf { it > 0 }), title)
                },
                enabled = perDay != null,
                buzz = Buzz.Confirm,
                modifier = Modifier.fillMaxWidth(),
            )
            TextButton(onClick = { choosingNext = false }, modifier = Modifier.padding(top = 4.dp)) { Text("Back") }
        }
    }
}

/** Every goal carried to its finish line, newest first. */
@Composable
internal fun FinishedGoalCard(version: HabitVersion) {
    AnchorCard(padding = 14.dp) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("🏆", style = MaterialTheme.typography.titleLarge)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(version.title, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                Spacer(Modifier.height(3.dp))
                Text(
                    buildString {
                        version.goalTotal?.let { append("$it ${version.goalUnit.orEmpty()}  ·  ") }
                        version.goalStartedOn?.let { append(GoalMath.day(LocalDate.parse(it))).append(" → ") }
                        version.goalDoneOn?.let { append(GoalMath.day(LocalDate.parse(it))) }
                    },
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

@Composable
private fun GoalDialog(onDismiss: () -> Unit, content: @Composable () -> Unit) {
    Dialog(onDismissRequest = onDismiss) {
        Column(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(28.dp))
                .background(MaterialTheme.colorScheme.surface)
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) { content() }
    }
}

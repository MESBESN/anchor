package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mesbesn.anchor.data.GoalStar
import com.mesbesn.anchor.goals.GoalView
import com.mesbesn.anchor.goals.GoalsView
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.theme.Gold

/**
 * Goals, read-only.
 *
 * The ladder is not here and is not meant to be. Fifty steps of prose, their
 * books and their proofs, are a desk thing — worked through with the books
 * open — and the website is where they live. What survives being away from
 * the desk is the two things this screen shows: what you said you were
 * working on, and the problems that beat you.
 *
 * There is no total and no percentage, here or anywhere in Goals. A step and
 * how much of its proof stands is a thing you can act on. A fraction of a
 * decade is only a way of making the next problem set feel pointless.
 */
@Composable
fun GoalsScreen(
    view: GoalsView,
    onBack: () -> Unit,
) {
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

        Text(
            "Goals",
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onBackground,
        )
        Spacer(Modifier.height(18.dp))

        if (view.goals.isEmpty()) {
            Text(
                "Nothing here yet.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(8.dp))
            Text(
                "Goals are worked on the website. This is the view of it.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        view.goals.forEach { goal ->
            GoalBlock(goal)
            Spacer(Modifier.height(28.dp))
        }
    }
}

@Composable
private fun GoalBlock(goal: GoalView) {
    Column {
        Text(
            goal.title,
            style = MaterialTheme.typography.titleSmall,
            color = MaterialTheme.colorScheme.onBackground,
            fontWeight = FontWeight.Medium,
        )
        goal.groupLabel?.let {
            Spacer(Modifier.height(2.dp))
            Text(
                it,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        Spacer(Modifier.height(12.dp))

        if (!goal.placed) {
            Text(
                "Not placed yet. Walk the ladder on the website and say where you already stand.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            return@Column
        }

        SectionLabel("Underway")
        Spacer(Modifier.height(6.dp))
        if (goal.active.isEmpty()) {
            Text(
                "Nothing started.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        goal.active.forEach { step ->
            Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.Top) {
                Text(
                    "${step.number}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.width(26.dp),
                )
                Column(Modifier.weight(1f)) {
                    Text(
                        step.title,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onBackground,
                    )
                    Text(
                        // How much of the proof stands, which is the only
                        // measure of progress this section has.
                        "${step.met} of ${step.total} proved",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }

        if (goal.starred.isNotEmpty()) {
            Spacer(Modifier.height(14.dp))
            SectionLabel("Starred")
            Spacer(Modifier.height(6.dp))
            goal.starred.forEach { StarLine(it) }
        }
    }
}

@Composable
private fun StarLine(star: GoalStar) {
    Row(Modifier.padding(vertical = 3.dp), verticalAlignment = Alignment.Top) {
        Box(
            Modifier
                .padding(top = 7.dp)
                .size(5.dp)
                .clip(CircleShape)
                .background(Gold),
        )
        Spacer(Modifier.width(10.dp))
        Column {
            Text(
                star.label,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onBackground,
            )
            Text(
                // Not a score. A problem that has beaten you three times is
                // the most useful line on this screen.
                if (star.attempts == 0) {
                    "step ${star.stepNumber} · not tried again"
                } else {
                    "step ${star.stepNumber} · beat you ${star.attempts} times"
                },
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.background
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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mesbesn.anchor.roadmap.CategoryView
import com.mesbesn.anchor.roadmap.RoadmapRepository
import com.mesbesn.anchor.roadmap.RoadmapRepository.Companion.formatHours
import com.mesbesn.anchor.roadmap.RoadmapView
import com.mesbesn.anchor.roadmap.StepState
import com.mesbesn.anchor.roadmap.StepView
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.theme.Gold

/** Everything the screen can ask for. */
data class RoadmapActions(
    val start: (String) -> Unit,
    val setAside: (String) -> Unit,
    val done: (String) -> Unit,
    val undo: (String) -> Unit,
    val startTimer: (String) -> Unit,
    val stopTimer: () -> Unit,
)

/**
 * Roadmaps on the phone: what you are doing now, what is open next, and the
 * few steps just behind you.
 *
 * The phone is for sitting down and doing a step, so it does not draw the whole
 * tree -- that is the website's page. It has the one thing the website does
 * not: the timer, which is the only way time spent is measured.
 */
@Composable
fun RoadmapScreen(
    roadmaps: List<RoadmapView>,
    now: Long,
    actions: RoadmapActions,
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

        if (roadmaps.isEmpty()) {
            Text(
                "No roadmap yet.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(8.dp))
            Text(
                "Roadmaps are built on the website and come down with sync.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        roadmaps.forEach { view ->
            Roadmap(view, now, actions)
            Spacer(Modifier.height(32.dp))
        }
    }
}

@Composable
private fun Roadmap(view: RoadmapView, now: Long, actions: RoadmapActions) {
    val speed = view.roadmap.speedFactor
    Text(view.roadmap.title, fontFamily = FontFamily.Serif, fontSize = 24.sp, color = MaterialTheme.colorScheme.onBackground)
    Spacer(Modifier.height(6.dp))
    Text(
        "Normally ${formatHours(view.normalHours)} → you ${formatHours(view.youHours)} at ×${trim(speed)}",
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurface,
    )
    Text(
        "${formatHours(view.doneYouHours)} done · speed " +
            (view.measuredSpeed?.let { "planned ×${trim(speed)}, measured ×${"%.1f".format(it)}" } ?: "not measured yet"),
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
    Spacer(Modifier.height(10.dp))
    Bar(view.doneYouHours, view.youHours)
    Spacer(Modifier.height(22.dp))

    view.running?.let { session ->
        val step = view.steps.firstOrNull { it.clientId == session.nodeClientId }
        Card {
            SectionLabel("Timer running")
            Spacer(Modifier.height(6.dp))
            Text(step?.title ?: "A step", style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurface)
            Text(
                formatHours((now - session.startedAt).coerceAtLeast(0) / 3_600_000.0) + " this session",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Chip("Stop", primary = true) { actions.stopTimer() }
                if (step != null) Chip("Done") { actions.done(step.clientId) }
            }
        }
        Spacer(Modifier.height(22.dp))
    }

    val active = view.active
    SectionLabel("In progress · ${active.size} of ${RoadmapRepository.ACTIVE_LIMIT}")
    Spacer(Modifier.height(8.dp))
    if (active.isEmpty()) {
        Muted("Nothing picked up. Start one of the steps below.")
    } else {
        Card { active.forEach { StepRow(it, view, actions, canStart = true) } }
    }
    Spacer(Modifier.height(22.dp))

    val canStart = active.size < RoadmapRepository.ACTIVE_LIMIT
    SectionLabel("Ready to start · ${view.available.size}")
    Spacer(Modifier.height(8.dp))
    if (view.available.isEmpty()) {
        Muted("Nothing unlocked right now.")
    } else {
        Card { view.available.forEach { StepRow(it, view, actions, canStart) } }
    }
    Spacer(Modifier.height(22.dp))

    val recent = view.recentlyDone.take(3)
    if (recent.isNotEmpty()) {
        SectionLabel("Just done")
        Spacer(Modifier.height(8.dp))
        Card { recent.forEach { StepRow(it, view, actions, canStart) } }
        Spacer(Modifier.height(22.dp))
    }

    SectionLabel("Categories")
    Spacer(Modifier.height(8.dp))
    view.categories.forEach { CategoryRow(it) }
}

@Composable
private fun StepRow(step: StepView, view: RoadmapView, actions: RoadmapActions, canStart: Boolean) {
    val category = view.categories.firstOrNull { it.category.clientId == step.node.categoryClientId }
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
        Text(
            step.title,
            style = MaterialTheme.typography.bodyMedium,
            color = if (step.state == StepState.DONE) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
            textDecoration = if (step.state == StepState.DONE) TextDecoration.LineThrough else null,
        )
        Text(
            listOfNotNull(
                category?.title,
                "normally ${formatHours(step.normalHours)} → you ${formatHours(step.youHours)}",
                step.realHours.takeIf { it > 0 }?.let { "timer ${formatHours(it)}" },
            ).joinToString(" · "),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(6.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            when (step.state) {
                StepState.ACTIVE -> {
                    if (!step.running) Chip("Start timer", primary = true) { actions.startTimer(step.clientId) }
                    Chip("Done") { actions.done(step.clientId) }
                    Chip("Set aside") { actions.setAside(step.clientId) }
                }
                StepState.AVAILABLE -> {
                    if (canStart) Chip("Start", primary = true) { actions.start(step.clientId) }
                    Chip("Done") { actions.done(step.clientId) }
                }
                StepState.DONE -> Chip("Undo") { actions.undo(step.clientId) }
                StepState.LOCKED -> Muted("Waiting on ${step.waitingOn.joinToString(", ")}")
            }
        }
    }
}

@Composable
private fun CategoryRow(category: CategoryView) {
    Column(Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(category.title, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface, modifier = Modifier.weight(1f))
            Text(
                "${category.doneCount}/${category.steps.size}",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Spacer(Modifier.height(6.dp))
        Bar(category.doneYouHours, category.youHours)
        Spacer(Modifier.height(4.dp))
        val pace = when {
            category.finished -> "Finished"
            category.passed -> "Deadline passed"
            category.behindHours > 0.25 -> "Behind by ${formatHours(category.behindHours)}"
            else -> "On pace"
        }
        Text(
            "$pace · due ${category.category.deadline}" +
                (if (category.shifted) " (was ${category.category.originalDeadline})" else "") +
                (if (category.daysLeft >= 0) " · ${category.daysLeft} days left" else ""),
            style = MaterialTheme.typography.bodySmall,
            color = if (category.passed || (category.behindHours > 0.25 && !category.finished)) Color(0xFFC0654F) else MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun Card(content: @Composable () -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surface)
            .padding(vertical = 8.dp),
    ) { content() }
}

@Composable
private fun Chip(label: String, primary: Boolean = false, onClick: () -> Unit) {
    Text(
        label,
        style = MaterialTheme.typography.labelLarge,
        color = if (primary) Color.Black else Gold,
        modifier = Modifier
            .clip(RoundedCornerShape(10.dp))
            .background(if (primary) Gold else Gold.copy(alpha = 0.12f))
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 6.dp),
    )
}

@Composable
private fun Muted(text: String) {
    Text(text, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
private fun Bar(value: Double, total: Double) {
    val fraction = if (total > 0) (value / total).toFloat().coerceIn(0f, 1f) else 0f
    Box(
        Modifier
            .fillMaxWidth()
            .height(5.dp)
            .clip(RoundedCornerShape(3.dp))
            .background(MaterialTheme.colorScheme.outline.copy(alpha = 0.35f)),
    ) {
        Box(Modifier.fillMaxWidth(fraction).height(5.dp).background(Gold))
    }
}

private fun trim(value: Double): String =
    if (value % 1.0 == 0.0) value.toInt().toString() else "%.1f".format(value)

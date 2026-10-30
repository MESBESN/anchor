package com.mesbesn.anchor.ui.screens

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.ui.text.style.TextAlign
import com.mesbesn.anchor.ui.AnchorCard
import com.mesbesn.anchor.ui.StepButton
import com.mesbesn.anchor.ui.theme.GoldFace
import com.mesbesn.anchor.ui.ScreenHeader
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.theme.Gold
import com.mesbesn.anchor.work.GoalNode
import com.mesbesn.anchor.work.ProjectView
import com.mesbesn.anchor.work.WorkRepository
import com.mesbesn.anchor.work.WorkView

/**
 * The week, read-only.
 *
 * Work is written on the website and only there, so this screen has no
 * checkboxes, no editor and no add button — and that is not a limitation being
 * apologised for. A goal is cleared by being called from the day you did the
 * work, which needs a keyboard and a sentence. This is the other half: what
 * you look at when you sit down and want to know what you are doing.
 *
 * A cleared goal is struck through as well as dimmed. Dimming alone reads as
 * "less important" rather than "finished", which is the opposite of what it
 * means here.
 */
@Composable
fun WorkScreen(
    view: WorkView,
    onWeek: (Long) -> Unit,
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
        ScreenHeader(title = null, onBack = onBack)
        Spacer(Modifier.height(8.dp))

        Row(verticalAlignment = Alignment.CenterVertically) {
            StepButton(Icons.Rounded.ChevronLeft, "Previous week", enabled = true) { onWeek(-1) }
            AnimatedContent(
                targetState = WorkRepository.weekLabel(view.friday),
                modifier = Modifier.weight(1f),
                transitionSpec = { fadeIn(tween(180)) togetherWith fadeOut(tween(120)) },
                label = "week",
            ) { label ->
                Text(
                    label,
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onBackground,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            StepButton(Icons.Rounded.ChevronRight, "Next week", enabled = true) { onWeek(1) }
        }

        Spacer(Modifier.height(14.dp))
        WeekStrip(view)
        Spacer(Modifier.height(6.dp))

        if (view.total > 0) {
            Text(
                "${view.cleared} of ${view.total} cleared",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Spacer(Modifier.height(22.dp))

        val projects = view.thisWeek
        if (projects.isEmpty()) {
            Text(
                "Nothing placed in this week.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(8.dp))
            Text(
                "Work is written on the website. This is the view of it.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        projects.forEach { project ->
            ProjectBlock(project)
            Spacer(Modifier.height(26.dp))
        }
    }
}

/** Seven dots: which days had writing or a goal cleared. Today gets a ring. */
@Composable
private fun WeekStrip(view: WorkView) {
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        view.days.forEach { day ->
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(
                    day.label,
                    style = MaterialTheme.typography.labelSmall,
                    color = if (day.isToday) Gold else MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(5.dp))
                Box(
                    Modifier
                        .size(if (day.worked) 9.dp else 5.dp)
                        .clip(CircleShape)
                        .background(
                            when {
                                day.worked -> GoldFace
                                day.isToday -> GoldFace.copy(alpha = 0.45f)
                                else -> MaterialTheme.colorScheme.outline
                            },
                        ),
                )
            }
        }
    }
}

@Composable
private fun ProjectBlock(project: ProjectView) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        SectionLabel(project.name, Modifier.weight(1f))
        if (project.leafCount > 0) {
            Text(
                "${project.doneLeafCount}/${project.leafCount}",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
    Spacer(Modifier.height(10.dp))
    AnchorCard(padding = 0.dp) {
        Spacer(Modifier.height(12.dp))
        WorkRepository.flatten(project.goals).forEach { GoalRow(it) }
        Spacer(Modifier.height(12.dp))
    }
}

/**
 * One line of the outline. Indent is drawn as space plus a dot, the same shape
 * the website uses, so the two read as one thing seen twice rather than two
 * designs of the same data.
 */
@Composable
private fun GoalRow(node: GoalNode) {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(start = (16 + node.depth * 16).dp, end = 16.dp, top = 5.dp, bottom = 5.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Box(
            Modifier
                .padding(top = 7.dp)
                .size(if (node.depth == 0) 6.dp else 4.dp)
                .clip(CircleShape)
                .background(
                    if (node.done) Gold else MaterialTheme.colorScheme.onSurfaceVariant,
                ),
        )
        Spacer(Modifier.width(10.dp))
        Text(
            node.title,
            style = if (node.depth == 0) {
                MaterialTheme.typography.bodyMedium
            } else {
                MaterialTheme.typography.bodySmall
            },
            fontWeight = if (node.depth == 0) FontWeight.Medium else FontWeight.Normal,
            color = if (node.done) {
                MaterialTheme.colorScheme.onSurfaceVariant
            } else {
                MaterialTheme.colorScheme.onSurface
            },
            textDecoration = if (node.done) TextDecoration.LineThrough else null,
        )
    }
}

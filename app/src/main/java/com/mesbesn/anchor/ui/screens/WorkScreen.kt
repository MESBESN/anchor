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
        Text(
            "Back",
            style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.clickable(onClick = onBack),
        )
        Spacer(Modifier.height(20.dp))

        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                "‹",
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier
                    .clickable { onWeek(-1) }
                    .padding(horizontal = 8.dp),
            )
            Text(
                WorkRepository.weekLabel(view.monday),
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onBackground,
                modifier = Modifier.weight(1f),
            )
            Text(
                "›",
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier
                    .clickable { onWeek(1) }
                    .padding(horizontal = 8.dp),
            )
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
                                day.worked -> Gold
                                day.isToday -> Gold.copy(alpha = 0.45f)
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
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(MaterialTheme.colorScheme.surface)
            .padding(vertical = 12.dp),
    ) {
        WorkRepository.flatten(project.goals).forEach { GoalRow(it) }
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

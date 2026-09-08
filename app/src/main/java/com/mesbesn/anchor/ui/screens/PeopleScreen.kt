package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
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
import com.mesbesn.anchor.people.NoteNode
import com.mesbesn.anchor.people.PeopleView
import com.mesbesn.anchor.people.PersonView
import com.mesbesn.anchor.ui.theme.Gold

/**
 * The people, read-only.
 *
 * The map is written on the website and only there, so there is no editor
 * here and no add button — the same split Work takes, for the same reason.
 * Writing a map means a keyboard and an outline; this is the other half, what
 * you look at when a name comes up and you want to remember what you know.
 *
 * A marked line is the one the daily reminder may choose. It is marked here
 * too, because a person whose map has no marked line will never come back to
 * you, and that is worth seeing before the day it does not happen.
 */
@Composable
fun PeopleScreen(
    view: PeopleView,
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
            "People",
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onBackground,
        )
        Spacer(Modifier.height(18.dp))

        val people = view.active
        if (people.isEmpty()) {
            Text(
                "Nobody here yet.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(8.dp))
            Text(
                "People are written on the website. This is the view of it.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        people.forEach { person ->
            PersonBlock(person)
            Spacer(Modifier.height(26.dp))
        }
    }
}

@Composable
private fun PersonBlock(person: PersonView) {
    Column {
        Row(verticalAlignment = Alignment.CenterVertically) {
            // A letter, not a silhouette: it is already the thing that tells
            // two people apart in a list.
            Box(
                Modifier
                    .size(30.dp)
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.surfaceVariant),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    person.name.trim().take(1).uppercase(),
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Spacer(Modifier.width(10.dp))
            Text(
                person.name,
                style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.Medium,
            )
        }

        Spacer(Modifier.height(10.dp))

        if (person.notes.isEmpty()) {
            Text(
                "Nothing written yet.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        person.notes.forEach { NoteLine(it) }

        if (person.noteCount > 0 && person.reminderCount == 0) {
            Spacer(Modifier.height(8.dp))
            Text(
                "No line marked, so this map never comes back to you.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun NoteLine(node: NoteNode) {
    Column {
        Row(
            Modifier.padding(start = (node.depth * 16).dp, top = 3.dp, bottom = 3.dp),
            verticalAlignment = Alignment.Top,
        ) {
            // Filled means marked: one of the sentences the reminder may
            // choose. Hollow is an ordinary line.
            Box(
                Modifier
                    .padding(top = 7.dp)
                    .size(5.dp)
                    .clip(CircleShape)
                    .background(
                        if (node.reminder) Gold else MaterialTheme.colorScheme.onSurfaceVariant,
                    ),
            )
            Spacer(Modifier.width(10.dp))
            Text(
                node.title,
                style = MaterialTheme.typography.bodyMedium,
                color = if (node.reminder) {
                    MaterialTheme.colorScheme.onBackground
                } else {
                    MaterialTheme.colorScheme.onSurfaceVariant
                },
            )
        }
        node.children.forEach { NoteLine(it) }
    }
}

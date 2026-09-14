package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.ui.unit.dp
import com.mesbesn.anchor.settings.ThemeChoice
import com.mesbesn.anchor.ui.SectionLabel

/**
 * The phone's settings, which until now it did not have.
 *
 * Both things here existed before as constants. The app was dark whatever your
 * device said, and the daily person reminder fired at seven because a line of
 * code said seven. Neither was wrong; both were decided once, for everybody.
 *
 * Deliberately not here: anything about the review queue. Its schedule is the
 * one thing in the app that is not yours to tune — the whole design is that
 * the ladder decides and you rate, and a slider would make the spacing a thing
 * you negotiate with on a bad week.
 */
@Composable
fun SettingsScreen(
    theme: ThemeChoice,
    reminderHour: Int,
    onTheme: (ThemeChoice) -> Unit,
    onReminderHour: (Int) -> Unit,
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
            "Settings",
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onBackground,
        )
        Spacer(Modifier.height(24.dp))

        SectionLabel("Appearance")
        Spacer(Modifier.height(4.dp))
        Text(
            "Dark is the default, because this is mostly read at the edges of the day.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(10.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ThemeChoice.entries.forEach { option ->
                Choice(
                    label = when (option) {
                        ThemeChoice.SYSTEM -> "System"
                        ThemeChoice.LIGHT -> "Light"
                        ThemeChoice.DARK -> "Dark"
                    },
                    selected = option == theme,
                    onClick = { onTheme(option) },
                )
            }
        }

        Spacer(Modifier.height(30.dp))

        SectionLabel("The daily person")
        Spacer(Modifier.height(4.dp))
        Text(
            "One person, once a day, with one of the sentences you marked. " +
                "The hour is this phone's, not the server's.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(10.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                "−",
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier
                    .clickable { onReminderHour((reminderHour + 23) % 24) }
                    .padding(horizontal = 12.dp, vertical = 4.dp),
            )
            Text(
                "%02d:00".format(reminderHour),
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onBackground,
            )
            Text(
                "+",
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier
                    .clickable { onReminderHour((reminderHour + 1) % 24) }
                    .padding(horizontal = 12.dp, vertical = 4.dp),
            )
        }

        Spacer(Modifier.height(30.dp))

        SectionLabel("Starred problems")
        Spacer(Modifier.height(4.dp))
        Text(
            "Once every seven days, and it tells you how many rather than which. " +
                "Naming one would turn it into a flashcard.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        Spacer(Modifier.height(30.dp))

        SectionLabel("Reviews")
        Spacer(Modifier.height(4.dp))
        Text(
            "Nothing to set. The ladder decides when a lesson comes back and you " +
                "rate it — a setting here would make the spacing something you " +
                "negotiate with on a bad week.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun Choice(label: String, selected: Boolean, onClick: () -> Unit) {
    Text(
        label,
        style = MaterialTheme.typography.bodyMedium,
        color = if (selected) {
            MaterialTheme.colorScheme.onBackground
        } else {
            MaterialTheme.colorScheme.onSurfaceVariant
        },
        modifier = Modifier
            .clip(RoundedCornerShape(8.dp))
            .background(
                if (selected) MaterialTheme.colorScheme.surface else MaterialTheme.colorScheme.background,
            )
            .border(
                1.dp,
                if (selected) MaterialTheme.colorScheme.outline else MaterialTheme.colorScheme.outlineVariant,
                RoundedCornerShape(8.dp),
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 8.dp),
    )
}

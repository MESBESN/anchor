package com.mesbesn.anchor.ui.screens

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Remove
import com.mesbesn.anchor.ui.RollingText
import com.mesbesn.anchor.ui.SelectChip
import com.mesbesn.anchor.ui.StepButton
import com.mesbesn.anchor.ui.ScreenHeader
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
import android.content.Intent
import android.net.Uri
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.TextButton
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import com.mesbesn.anchor.auth.AccountDeletion
import com.mesbesn.anchor.auth.AuthApiException
import com.mesbesn.anchor.auth.AuthSettings
import com.mesbesn.anchor.ui.AnchorField
import kotlinx.coroutines.launch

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
    morningOn: Boolean = true,
    morningMinute: Int = com.mesbesn.anchor.calendar.DEFAULT_MORNING_MINUTE,
    onMorningOn: (Boolean) -> Unit = {},
    onMorningMinute: (Int) -> Unit = {},
) {
    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 16.dp),
    ) {
        ScreenHeader(title = "Settings", onBack = onBack)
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
            StepButton(Icons.Rounded.Remove, "An hour earlier", enabled = true) { onReminderHour((reminderHour + 23) % 24) }
            RollingText(
                "%02d:00".format(reminderHour),
                style = MaterialTheme.typography.headlineSmall,
                color = MaterialTheme.colorScheme.onBackground,
                modifier = Modifier.padding(horizontal = 18.dp),
            )
            StepButton(Icons.Rounded.Add, "An hour later", enabled = true) { onReminderHour((reminderHour + 1) % 24) }
        }

        Spacer(Modifier.height(30.dp))

        SectionLabel("Morning summary")
        Spacer(Modifier.height(4.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                "Today's plan from the calendar, once each morning. Nothing on a day with nothing planned.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.weight(1f),
            )
            com.mesbesn.anchor.ui.AnchorSwitch(morningOn) { onMorningOn(it) }
        }
        if (morningOn) {
            Spacer(Modifier.height(10.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                StepButton(Icons.Rounded.Remove, "Fifteen minutes earlier", enabled = true) { onMorningMinute((morningMinute + 24 * 60 - 15) % (24 * 60)) }
                RollingText(
                    com.mesbesn.anchor.calendar.formatMinute(morningMinute),
                    style = MaterialTheme.typography.headlineSmall,
                    color = MaterialTheme.colorScheme.onBackground,
                    modifier = Modifier.padding(horizontal = 18.dp),
                )
                StepButton(Icons.Rounded.Add, "Fifteen minutes later", enabled = true) { onMorningMinute((morningMinute + 15) % (24 * 60)) }
            }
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

        Spacer(Modifier.height(30.dp))

        AccountSection()
        Spacer(Modifier.height(24.dp))
    }
}

/**
 * The account: the privacy policy, and deleting the account with everything
 * in it. Deleting asks for the email typed out, because it cannot be undone;
 * once the server has done it, the phone clears its copy and signs out.
 */
@Composable
private fun AccountSection() {
    val context = LocalContext.current
    val auth = remember { AuthSettings(context.applicationContext) }
    val email by auth.email.collectAsState(initial = "")
    val server by auth.serverUrl.collectAsState(initial = "")
    val scope = rememberCoroutineScope()
    var asking by remember { mutableStateOf(false) }
    var typed by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    SectionLabel("Account")
    Spacer(Modifier.height(4.dp))
    Text(
        email.ifBlank { "Signed in" },
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onBackground,
    )
    if (server.isNotBlank()) {
        TextButton(onClick = {
            runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("$server/privacy"))) }
        }) { Text("Privacy policy") }
    }
    TextButton(onClick = {
        typed = ""
        error = null
        asking = true
    }) { Text("Delete account", color = MaterialTheme.colorScheme.error) }

    if (asking) {
        AlertDialog(
            onDismissRequest = { if (!busy) asking = false },
            title = { Text("Delete your account?") },
            text = {
                Column {
                    Text(
                        "Your account and everything in it is deleted from the server: lessons, habits, money, people, " +
                            "goals and photos. This phone's copy is cleared too. It cannot be undone.",
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    Spacer(Modifier.height(12.dp))
                    Text("Type $email to confirm", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.height(6.dp))
                    AnchorField(typed, { typed = it }, keyboard = KeyboardType.Email, capitalization = KeyboardCapitalization.None)
                    error?.let {
                        Spacer(Modifier.height(8.dp))
                        Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                    }
                }
            },
            confirmButton = {
                TextButton(
                    enabled = !busy && typed.trim().equals(email.trim(), ignoreCase = true) && email.isNotBlank(),
                    onClick = {
                        busy = true
                        error = null
                        scope.launch {
                            try {
                                AccountDeletion.delete(context.applicationContext, typed)
                            } catch (e: AuthApiException) {
                                error = e.message
                            } finally {
                                busy = false
                            }
                        }
                    },
                ) { Text(if (busy) "Deleting…" else "Delete forever", color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton(enabled = !busy, onClick = { asking = false }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun Choice(label: String, selected: Boolean, onClick: () -> Unit) = SelectChip(label, selected, onClick)

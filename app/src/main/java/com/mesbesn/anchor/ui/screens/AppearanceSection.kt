package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.theme.AnchorTheme
import com.mesbesn.anchor.ui.theme.AppearanceSettings
import com.mesbesn.anchor.ui.theme.ThemePreference
import kotlinx.coroutines.launch

/**
 * System / Light / Dark, matching the website's Settings → Appearance.
 *
 * System is the default and stays first: it is what almost everyone will leave
 * it on, and it means the app follows the phone as the phone changes.
 */
@Composable
fun AppearanceSection() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val settings = remember { AppearanceSettings(context.applicationContext) }
    val preference by settings.preference.collectAsState(initial = ThemePreference.SYSTEM)

    SectionLabel("Appearance")
    Spacer(Modifier.height(12.dp))

    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant)
            .padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        ThemePreference.entries.forEach { option ->
            val selected = preference == option
            Row(
                Modifier
                    .weight(1f)
                    .height(40.dp)
                    .clip(RoundedCornerShape(9.dp))
                    // The selected state is carried by fill AND weight, never by
                    // colour alone — the accent is a pale wash and cannot be the
                    // only signal.
                    .background(
                        if (selected) AnchorTheme.colors.accentMuted
                        else MaterialTheme.colorScheme.surface,
                    )
                    .border(
                        width = 1.dp,
                        color = if (selected) {
                            AnchorTheme.colors.accentBorder
                        } else {
                            MaterialTheme.colorScheme.outlineVariant
                        },
                        shape = RoundedCornerShape(9.dp),
                    )
                    .clickable(
                        role = Role.RadioButton,
                        onClick = { scope.launch { settings.set(option) } },
                    ),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = when (option) {
                        ThemePreference.SYSTEM -> "System"
                        ThemePreference.LIGHT -> "Light"
                        ThemePreference.DARK -> "Dark"
                    },
                    style = MaterialTheme.typography.labelLarge,
                    textAlign = TextAlign.Center,
                    color = if (selected) {
                        AnchorTheme.colors.textPrimary
                    } else {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    },
                )
            }
        }
    }

    Spacer(Modifier.height(8.dp))
    Text(
        "System follows your phone, and changes with it.",
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

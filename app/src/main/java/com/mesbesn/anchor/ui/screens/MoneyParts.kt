package com.mesbesn.anchor.ui.screens

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.KeyboardType
import com.mesbesn.anchor.data.Account
import com.mesbesn.anchor.data.CASH
import com.mesbesn.anchor.ui.AnchorField
import com.mesbesn.anchor.ui.HeaderAction
import com.mesbesn.anchor.ui.ScreenHeader
import com.mesbesn.anchor.ui.SelectChip
import java.time.LocalDate

/** Income reads green and spending stays plain ink, so a column of amounts scans at a glance. */
val IncomeGreen: Color
    @Composable @ReadOnlyComposable get() = MaterialTheme.colorScheme.tertiary

@Composable
fun MoneyField(
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    keyboard: KeyboardType = KeyboardType.Text,
) = AnchorField(value, onValueChange, modifier, keyboard = keyboard)

@Composable
fun MoneyChip(label: String, selected: Boolean, onClick: () -> Unit) = SelectChip(label, selected, onClick)

/** Back (or Cancel) on the left and an optional action on the right. */
@Composable
fun MoneyHeader(back: String, onBack: () -> Unit, action: String? = null, actionEnabled: Boolean = true, onAction: () -> Unit = {}) {
    ScreenHeader(
        title = null,
        onBack = onBack,
        backIcon = if (back == "Cancel") Icons.Rounded.Close else Icons.AutoMirrored.Rounded.ArrowBack,
        backLabel = back,
    ) {
        if (action != null) HeaderAction(action, onAction, enabled = actionEnabled)
    }
}

/** A yyyy-mm-dd the user typed, or null if it is not a real date. */
fun parseDate(text: String): LocalDate? = runCatching { LocalDate.parse(text.trim()) }.getOrNull()

/**
 * The names an entry can be noted against: the live accounts, or Cash until
 * there are any, plus whatever [keep] already names, so an account removed
 * since an entry was noted is still choosable and opening the entry moves nothing.
 */
fun accountNames(accounts: List<Account>, vararg keep: String?): List<String> =
    ((if (accounts.isEmpty()) listOf(CASH) else accounts.map { it.name }) + keep.filterNotNull()).distinct()

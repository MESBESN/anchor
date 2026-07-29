package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mesbesn.anchor.scan.ParsedPage
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.theme.Ember
import com.mesbesn.anchor.ui.theme.Gold

/**
 * The guided template. Lesson and quote are required because those are what
 * come back to you; the context fields are there only if you want them.
 *
 * A [draft] means this came from a photographed page. Everything is still
 * ordinary editable text: the scan only saves the typing, it decides nothing.
 * Correcting it here is the only chance there will ever be, since the photo is
 * discarded and an entry can never be edited once kept.
 */
@Composable
fun AddScreen(
    onSave: (lesson: String, quote: String, author: String?, happened: String?, felt: String?) -> Unit,
    onCancel: () -> Unit,
    draft: ParsedPage? = null,
    onRescan: (() -> Unit)? = null,
) {
    var lesson by remember(draft) { mutableStateOf(draft?.lesson.orEmpty()) }
    var quote by remember(draft) { mutableStateOf(draft?.quote.orEmpty()) }
    var author by remember(draft) { mutableStateOf(draft?.author.orEmpty()) }
    var happened by remember(draft) { mutableStateOf(draft?.happened.orEmpty()) }
    var felt by remember(draft) { mutableStateOf(draft?.felt.orEmpty()) }

    val canSave = lesson.isNotBlank() && quote.isNotBlank()

    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp)
            .navigationBarsPadding(),
    ) {
        Row(
            Modifier.fillMaxWidth().padding(vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TextButton(onClick = onCancel) {
                Text("Cancel", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Spacer(Modifier.weight(1f))
            if (onRescan != null) {
                TextButton(onClick = onRescan) {
                    Text("Scan again", color = Gold)
                }
            }
        }

        Text(
            if (draft != null) "From your page" else "A new lesson",
            fontFamily = FontFamily.Serif,
            fontSize = 30.sp,
            color = MaterialTheme.colorScheme.onBackground,
        )
        Spacer(Modifier.height(6.dp))
        Text(
            if (draft != null) {
                "Check every word before you keep it. The photo is not saved, and this cannot be changed later."
            } else {
                "Write what you learned, and the quote that holds it."
            },
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        if (draft != null && draft.foundNoLabels) {
            Spacer(Modifier.height(14.dp))
            Text(
                "No labels were found on the page, so everything landed in the leftovers below. " +
                    "Move it where it belongs, or scan again.",
                style = MaterialTheme.typography.bodySmall,
                color = Ember,
            )
        }

        Spacer(Modifier.height(28.dp))

        Field(
            label = "The lesson",
            required = true,
            value = lesson,
            onValueChange = { lesson = it },
            placeholder = "What do you never want to forget?",
            minLines = 3,
        )
        Spacer(Modifier.height(20.dp))
        Field(
            label = "The quote",
            required = true,
            value = quote,
            onValueChange = { quote = it },
            placeholder = "The words that capture it",
            minLines = 3,
            serif = true,
        )
        Spacer(Modifier.height(20.dp))
        Field(
            label = "Who said it",
            value = author,
            onValueChange = { author = it },
            placeholder = "Optional",
            minLines = 1,
        )
        Spacer(Modifier.height(20.dp))
        Field(
            label = "What happened",
            value = happened,
            onValueChange = { happened = it },
            placeholder = "Optional",
            minLines = 2,
        )
        Spacer(Modifier.height(20.dp))
        Field(
            label = "What you felt",
            value = felt,
            onValueChange = { felt = it },
            placeholder = "Optional",
            minLines = 2,
        )

        if (draft != null && draft.leftovers.isNotBlank()) {
            Spacer(Modifier.height(28.dp))
            SectionLabel("Left over from the page")
            Spacer(Modifier.height(8.dp))
            // Never silently dropped: whatever belonged to no label is shown
            // here, selectable, so it can be moved into a field by hand.
            SelectionContainer {
                Box(
                    Modifier
                        .fillMaxWidth()
                        .border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(14.dp))
                        .padding(14.dp),
                ) {
                    Text(
                        draft.leftovers,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }

        Spacer(Modifier.height(32.dp))

        Button(
            onClick = {
                onSave(
                    lesson,
                    quote,
                    author.ifBlank { null },
                    happened.ifBlank { null },
                    felt.ifBlank { null },
                )
            },
            enabled = canSave,
            modifier = Modifier.fillMaxWidth().height(54.dp),
            shape = RoundedCornerShape(16.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = Gold,
                contentColor = Color.Black,
                disabledContainerColor = MaterialTheme.colorScheme.surfaceVariant,
                disabledContentColor = MaterialTheme.colorScheme.onSurfaceVariant,
            ),
        ) {
            Text("Keep this", style = MaterialTheme.typography.labelLarge)
        }

        Spacer(Modifier.height(12.dp))
        Text(
            "Entries cannot be edited or deleted, the same way the past cannot.",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(32.dp))
    }
}

@Composable
private fun Field(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    minLines: Int,
    required: Boolean = false,
    serif: Boolean = false,
) {
    Column {
        Row(verticalAlignment = Alignment.CenterVertically) {
            SectionLabel(label)
            if (required) {
                Spacer(Modifier.height(0.dp))
                Text(
                    "  •  required",
                    style = MaterialTheme.typography.labelSmall,
                    color = Gold,
                )
            }
        }
        Spacer(Modifier.height(8.dp))
        OutlinedTextField(
            value = value,
            onValueChange = onValueChange,
            modifier = Modifier.fillMaxWidth(),
            placeholder = {
                Text(
                    placeholder,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.6f),
                )
            },
            minLines = minLines,
            shape = RoundedCornerShape(14.dp),
            textStyle = if (serif) {
                MaterialTheme.typography.bodyLarge.copy(fontFamily = FontFamily.Serif)
            } else {
                MaterialTheme.typography.bodyLarge
            },
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = Gold,
                unfocusedBorderColor = MaterialTheme.colorScheme.outlineVariant,
                focusedContainerColor = MaterialTheme.colorScheme.surface,
                unfocusedContainerColor = MaterialTheme.colorScheme.surface,
                cursorColor = Gold,
            ),
        )
    }
}

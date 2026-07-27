package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.mesbesn.anchor.ui.AnchorUiState
import com.mesbesn.anchor.ui.EmptyState
import com.mesbesn.anchor.ui.EntryCard
import com.mesbesn.anchor.ui.ReviewBanner
import com.mesbesn.anchor.ui.SectionLabel

/** The only list in the app: every entry, quote leading, lesson beneath it. */
@Composable
fun HomeScreen(
    ui: AnchorUiState,
    contentPadding: PaddingValues,
    onReview: () -> Unit,
    onOpen: (Long) -> Unit,
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = 20.dp,
            end = 20.dp,
            top = contentPadding.calculateTopPadding() + 8.dp,
            // Clear of the floating add button.
            bottom = contentPadding.calculateBottomPadding() + 96.dp,
        ),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (ui.pending != null) {
            item(key = "banner") {
                ReviewBanner(onClick = onReview)
                Spacer(Modifier.height(4.dp))
            }
        }

        if (ui.entries.isEmpty()) {
            item(key = "empty") {
                EmptyState(
                    title = "Nothing kept yet",
                    body = "Tap the plus to write the first one. " +
                        "It will find its way back to you when you need it.",
                )
            }
        }

        items(ui.active, key = { it.id }) { entry ->
            EntryCard(entry = entry, onClick = { onOpen(entry.id) })
        }

        if (ui.retired.isNotEmpty()) {
            item(key = "retired-label") {
                Spacer(Modifier.height(12.dp))
                SectionLabel("Part of you")
                Spacer(Modifier.height(4.dp))
            }
            items(ui.retired, key = { it.id }) { entry ->
                EntryCard(entry = entry, onClick = { onOpen(entry.id) })
            }
        }
    }
}

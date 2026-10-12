package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.mesbesn.anchor.notify.NotificationStatus
import com.mesbesn.anchor.ui.AnchorUiState
import com.mesbesn.anchor.ui.EmptyState
import com.mesbesn.anchor.ui.EntryCard
import com.mesbesn.anchor.ui.NotificationsBlockedBanner
import com.mesbesn.anchor.ui.ReviewBanner
import com.mesbesn.anchor.ui.SectionLabel

/**
 * Both tabs are the same list of linked entries; [showQuote] only decides which
 * face of the pair leads.
 */
@Composable
fun LessonsScreen(
    ui: AnchorUiState,
    showQuote: Boolean,
    contentPadding: PaddingValues,
    onReview: () -> Unit,
    onOpen: (Long) -> Unit,
) {
    val active = ui.active
    val retired = ui.retired

    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var notificationsBlocked by remember { mutableStateOf(NotificationStatus.notificationsBlocked(context)) }
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                notificationsBlocked = NotificationStatus.notificationsBlocked(context)
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = 20.dp,
            end = 20.dp,
            top = contentPadding.calculateTopPadding() + 8.dp,
            bottom = contentPadding.calculateBottomPadding() + 24.dp,
        ),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (notificationsBlocked) {
            item(key = "notifications-blocked") {
                NotificationsBlockedBanner(
                    onClick = { NotificationStatus.openNotificationSettings(context) },
                    modifier = Modifier.animateItem(),
                )
            }
        }

        if (ui.pending != null) {
            item(key = "banner") {
                ReviewBanner(onClick = onReview, modifier = Modifier.animateItem())
            }
        }

        if (ui.entries.isEmpty()) {
            item(key = "empty") {
                EmptyState(
                    modifier = Modifier.animateItem(),
                    title = if (showQuote) "No quotes yet" else "No lessons yet",
                    body = "Tap the plus to write the first one. " +
                        "It will find its way back to you when you need it.",
                )
            }
        }

        items(active, key = { it.id }) { entry ->
            EntryCard(entry = entry, showQuote = showQuote, onClick = { onOpen(entry.id) }, modifier = Modifier.animateItem())
        }

        if (retired.isNotEmpty()) {
            item(key = "retired-label") {
                SectionLabel("Part of you", Modifier.animateItem().padding(top = 12.dp, bottom = 4.dp))
            }
            items(retired, key = { it.id }) { entry ->
                EntryCard(entry = entry, showQuote = showQuote, onClick = { onOpen(entry.id) }, modifier = Modifier.animateItem())
            }
        }
    }
}

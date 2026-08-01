package com.mesbesn.anchor.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.mesbesn.anchor.data.AppState
import com.mesbesn.anchor.data.Entry
import com.mesbesn.anchor.review.ReviewEngine
import com.mesbesn.anchor.sync.SyncManager
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

data class AnchorUiState(
    val entries: List<Entry> = emptyList(),
    val state: AppState = AppState(),
) {
    val pending: Entry? get() = entries.firstOrNull { it.id == state.pendingEntryId }
    val retiring: Entry? get() = entries.firstOrNull { it.id == state.pendingRetirementId }
    val active: List<Entry> get() = entries.filter { !it.retired }
    val retired: List<Entry> get() = entries.filter { it.retired }
}

class AnchorViewModel(app: Application) : AndroidViewModel(app) {

    private val engine = ReviewEngine.get(app)

    val ui: StateFlow<AnchorUiState> =
        combine(engine.entries, engine.state) { entries, state ->
            AnchorUiState(entries, state)
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), AnchorUiState())

    fun add(
        lesson: String,
        quote: String,
        author: String?,
        whatHappened: String?,
        whatIFelt: String?,
    ) = viewModelScope.launch {
        engine.addEntry(lesson, quote, author, whatHappened, whatIFelt)
    }

    fun rate(entryId: Long, rating: Int) = viewModelScope.launch {
        engine.rate(entryId, rating)
    }

    fun completeRetirement(entryId: Long, note: String) = viewModelScope.launch {
        engine.completeRetirement(entryId, note)
    }

    /** Called when the app comes to the foreground, in case an alarm was missed. */
    fun refresh() = viewModelScope.launch {
        engine.advance()
        SyncManager.get(getApplication()).syncNowAsync()
    }
}

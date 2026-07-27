package com.mesbesn.anchor.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.mesbesn.anchor.data.AppState
import com.mesbesn.anchor.data.Entry
import com.mesbesn.anchor.data.Review
import com.mesbesn.anchor.review.ReviewEngine
import com.mesbesn.anchor.review.Schedule
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

data class AnchorUiState(
    val entries: List<Entry> = emptyList(),
    val reviews: List<Review> = emptyList(),
    val state: AppState = AppState(),
) {
    val pending: Entry? get() = entries.firstOrNull { it.id == state.pendingEntryId }
    val retiring: Entry? get() = entries.firstOrNull { it.id == state.pendingRetirementId }
    val active: List<Entry> get() = entries.filter { !it.retired }
    val retired: List<Entry> get() = entries.filter { it.retired }

    /** Entries that have been rated at least once, heaviest total first. */
    val byPoints: List<Entry>
        get() = entries.filter { it.appearances > 0 }.sortedByDescending { it.scoreSum }

    /** Same set, but ranked by how raw they still feel (lowest average first). */
    val byRawness: List<Entry>
        get() = entries.filter { it.appearances > 0 }
            .sortedBy { it.scoreSum.toFloat() / it.appearances }

    /** How many 1s, 2s and 3s have been given in total. */
    val ratingCounts: IntArray
        get() = IntArray(3).also { counts ->
            reviews.forEach { review ->
                if (review.rating in 1..3) counts[review.rating - 1]++
            }
        }

    val averageRating: Float
        get() = if (reviews.isEmpty()) 0f else reviews.sumOf { it.rating }.toFloat() / reviews.size

    /** Reviews completed today, by the device clock. */
    val reviewsToday: Int
        get() {
            val dayStart = java.time.LocalDate.now()
                .atStartOfDay(java.time.ZoneId.systemDefault())
                .toInstant().toEpochMilli()
            return reviews.count { it.ratedAt >= dayStart }
        }

    /** When the next review is allowed to appear, or null if one is already waiting. */
    val nextUnlockAt: Long?
        get() = when {
            state.pendingEntryId != null -> null
            state.lastRatedAt == null -> 0L
            else -> state.lastRatedAt + Schedule.MIN_INTERVAL_MILLIS
        }

    /** Total appearances still owed across everything not yet retired. */
    val appearancesRemaining: Int
        get() = active.sumOf { Schedule.MAX_APPEARANCES - it.appearances }
}

class AnchorViewModel(app: Application) : AndroidViewModel(app) {

    private val engine = ReviewEngine.get(app)

    val ui: StateFlow<AnchorUiState> =
        combine(engine.entries, engine.reviews, engine.state) { entries, reviews, state ->
            AnchorUiState(entries, reviews, state)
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
    fun refresh() = viewModelScope.launch { engine.advance() }
}

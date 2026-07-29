package com.mesbesn.anchor.ui

import android.app.Application
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.mesbesn.anchor.data.AppState
import com.mesbesn.anchor.data.Entry
import com.mesbesn.anchor.data.Review
import com.mesbesn.anchor.review.ReviewEngine
import com.mesbesn.anchor.review.Schedule
import com.mesbesn.anchor.scan.ParsedPage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/**
 * Everything the screens draw from.
 *
 * Each derived list here is worked out **once, when the data changes**, and
 * held. They used to be `get()` properties, which looks tidier but means every
 * read re-does the work: the dashboard alone sorts every entry three times per
 * frame and walks every review to count the ratings. Sorting a few hundred
 * entries during a scroll is the difference between a smooth list and a
 * stuttering one, and none of it can change between frames anyway.
 */
@Immutable
data class AnchorUiState(
    val entries: List<Entry> = emptyList(),
    val reviews: List<Review> = emptyList(),
    val state: AppState = AppState(),

    /** The entry waiting to be rated, if there is one. */
    val pending: Entry? = null,

    /** An entry that has retired and is waiting for its closing word. */
    val retiring: Entry? = null,

    val active: List<Entry> = emptyList(),
    val retired: List<Entry> = emptyList(),

    /** Entries rated at least once, heaviest total first. */
    val byPoints: List<Entry> = emptyList(),

    /** The same set, rawest first — lowest average rating leads. */
    val byRawness: List<Entry> = emptyList(),

    /** How many 1s, 2s and 3s have been given, in that order. */
    val ratingCounts: List<Int> = listOf(0, 0, 0),

    val averageRating: Float = 0f,
    val reviewsToday: Int = 0,

    /** When the next review may appear, or null if one is already waiting. */
    val nextUnlockAt: Long? = 0L,

    /** Total appearances still owed across everything not yet retired. */
    val appearancesRemaining: Int = 0,
) {
    companion object {
        fun from(
            entries: List<Entry>,
            reviews: List<Review>,
            state: AppState,
        ): AnchorUiState {
            val counts = IntArray(3)
            var total = 0L
            val dayStart = java.time.LocalDate.now()
                .atStartOfDay(java.time.ZoneId.systemDefault())
                .toInstant().toEpochMilli()
            var today = 0

            // One pass over the reviews instead of three.
            for (review in reviews) {
                if (review.rating in 1..3) counts[review.rating - 1]++
                total += review.rating
                if (review.ratedAt >= dayStart) today++
            }

            val active = ArrayList<Entry>(entries.size)
            val retired = ArrayList<Entry>()
            val rated = ArrayList<Entry>(entries.size)
            var owed = 0
            for (entry in entries) {
                if (entry.retired) retired += entry else active += entry
                if (entry.appearances > 0) rated += entry
                if (!entry.retired) owed += Schedule.MAX_APPEARANCES - entry.appearances
            }

            return AnchorUiState(
                entries = entries,
                reviews = reviews,
                state = state,
                pending = entries.firstOrNull { it.id == state.pendingEntryId },
                retiring = entries.firstOrNull { it.id == state.pendingRetirementId },
                active = active,
                retired = retired,
                byPoints = rated.sortedByDescending { it.scoreSum },
                byRawness = rated.sortedBy { it.scoreSum.toFloat() / it.appearances },
                ratingCounts = counts.toList(),
                averageRating = if (reviews.isEmpty()) 0f else total.toFloat() / reviews.size,
                reviewsToday = today,
                nextUnlockAt = if (state.pendingEntryId != null) {
                    null
                } else {
                    Schedule.nextAllowedAfter(state.lastRatedAt, state.lastNotifiedAt) ?: 0L
                },
                appearancesRemaining = owed,
            )
        }
    }
}

class AnchorViewModel(app: Application) : AndroidViewModel(app) {

    private val engine = ReviewEngine.get(app)

    /**
     * The page most recently read from a photo, waiting to be checked and kept.
     * Held here rather than passed through navigation because it is free text
     * of any length, and because it must survive a rotation on the way.
     */
    var draft by mutableStateOf<ParsedPage?>(null)
        private set

    fun draft(page: ParsedPage?) {
        draft = page
    }

    val ui: StateFlow<AnchorUiState> =
        combine(engine.entries, engine.reviews, engine.state) { entries, reviews, state ->
            AnchorUiState.from(entries, reviews, state)
        }
            // The sorting above is real work on a few hundred entries. Doing it
            // off the main thread keeps it out of the way of drawing.
            .flowOn(Dispatchers.Default)
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), AnchorUiState())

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

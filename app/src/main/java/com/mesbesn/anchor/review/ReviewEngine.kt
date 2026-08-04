package com.mesbesn.anchor.review

import android.content.Context
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.data.AppState
import com.mesbesn.anchor.data.Entry
import com.mesbesn.anchor.data.Review
import com.mesbesn.anchor.notify.Notifier
import com.mesbesn.anchor.notify.ReviewAlarm
import com.mesbesn.anchor.sync.SyncManager
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * Owns the one and only review queue.
 *
 * Rules, in full:
 *  - At most one entry is pending at any time. Until it is rated, nothing else
 *    is ever shown, so notifications can never stack up.
 *  - After a rating, the next entry unlocks one hour later.
 *  - Which entry is next is decided purely by due position, which is counted in
 *    reviews completed rather than in time.
 */
class ReviewEngine private constructor(private val context: Context) {

    private val dao = AnchorDatabase.get(context).dao()

    /** Serialises queue mutations so two callers can never both advance it. */
    private val lock = Mutex()

    val state: Flow<AppState> = dao.stateFlow().map { it ?: AppState() }
    val entries: Flow<List<Entry>> = dao.allEntries()

    fun entry(id: Long): Flow<Entry?> = dao.entryFlow(id)
    fun reviewsFor(id: Long): Flow<List<Review>> = dao.reviewsFor(id)

    private suspend fun state(): AppState = dao.state() ?: AppState().also { dao.put(it) }

    // ---- writing -------------------------------------------------------

    /** Adds an entry. It joins the queue due immediately, behind anything already due. */
    suspend fun addEntry(
        lesson: String,
        quote: String,
        quoteAuthor: String? = null,
        whatHappened: String? = null,
        whatIFelt: String? = null,
    ): Long = lock.withLock {
        val now = System.currentTimeMillis()
        val state = state()
        val id = dao.insert(
            Entry(
                lesson = lesson.trim(),
                quote = quote.trim(),
                quoteAuthor = quoteAuthor?.trim()?.takeIf { it.isNotEmpty() },
                whatHappened = whatHappened?.trim()?.takeIf { it.isNotEmpty() },
                whatIFelt = whatIFelt?.trim()?.takeIf { it.isNotEmpty() },
                createdAt = now,
                dueAtCount = state.globalCount,
            ),
        )
        advanceLocked(now)
        SyncManager.get(context).syncNowAsync()
        id
    }

    /**
     * Same as [addEntry] but for an entry that arrived from the website sync:
     * carries the server's syncId (so it's never re-pulled) and its original
     * createdAt, but otherwise joins the queue exactly like a local entry —
     * the phone stays the sole authority on scheduling either way.
     */
    internal suspend fun addSyncedEntry(
        syncId: String,
        lesson: String,
        quote: String,
        author: String?,
        happened: String?,
        felt: String?,
        createdAt: Long,
    ): Long = lock.withLock {
        val state = state()
        val id = dao.insert(
            Entry(
                lesson = lesson,
                quote = quote,
                quoteAuthor = author,
                whatHappened = happened,
                whatIFelt = felt,
                createdAt = createdAt,
                dueAtCount = state.globalCount,
                syncId = syncId,
            ),
        )
        advanceLocked(System.currentTimeMillis())
        id
    }

    /**
     * Records a rating for the pending entry and schedules its next appearance.
     * Returns the entry if this rating retired it, so the caller can show the
     * closing reflection.
     */
    suspend fun rate(entryId: Long, rating: Int, now: Long = System.currentTimeMillis()): Entry? =
        lock.withLock {
            require(rating in 1..3) { "rating must be 1..3, was $rating" }
            val state = state()
            if (state.pendingEntryId != entryId) return@withLock null
            val entry = dao.entry(entryId) ?: return@withLock null

            val appearances = entry.appearances + 1
            val globalCount = state.globalCount + 1
            val retiring = appearances >= Schedule.MAX_APPEARANCES

            val updated = entry.copy(
                appearances = appearances,
                scoreSum = entry.scoreSum + rating,
                retired = retiring,
                retiredAt = if (retiring) now else null,
                dueAtCount = if (retiring) {
                    entry.dueAtCount
                } else {
                    globalCount + Schedule.gapAfter(appearances)
                },
            )
            dao.update(updated)
            dao.insert(
                Review(
                    entryId = entryId,
                    appearanceIndex = appearances,
                    rating = rating,
                    ratedAt = now,
                ),
            )
            dao.put(
                state.copy(
                    globalCount = globalCount,
                    pendingEntryId = null,
                    pendingShownAt = null,
                    lastRatedAt = now,
                    pendingRetirementId = if (retiring) entryId else state.pendingRetirementId,
                ),
            )
            Notifier.cancelReview(context)
            if (retiring) Notifier.retirement(context, updated)
            ReviewAlarm.scheduleAt(context, now + Schedule.MIN_INTERVAL_MILLIS)
            SyncManager.get(context).syncNowAsync()

            if (retiring) updated else null
        }

    /** Writes the closing reflection for a retired entry and clears the prompt. */
    suspend fun completeRetirement(entryId: Long, note: String) = lock.withLock {
        val entry = dao.entry(entryId) ?: return@withLock
        dao.update(entry.copy(retirementNote = note.trim().takeIf { it.isNotEmpty() }))
        val state = state()
        if (state.pendingRetirementId == entryId) {
            dao.put(state.copy(pendingRetirementId = null))
        }
    }

    // ---- the queue -----------------------------------------------------

    /**
     * Promotes the next entry to pending, if the queue is free, the hour has
     * elapsed, and something is actually due. Safe to call at any time.
     */
    suspend fun advance(now: Long = System.currentTimeMillis()) = lock.withLock {
        advanceLocked(now)
    }

    private suspend fun advanceLocked(now: Long) {
        val state = state()
        if (state.pendingEntryId != null) return

        val unlocksAt = state.lastRatedAt?.plus(Schedule.MIN_INTERVAL_MILLIS)
        if (unlocksAt != null && now < unlocksAt) {
            ReviewAlarm.scheduleAt(context, unlocksAt)
            return
        }

        val next = dao.nextDue(state.globalCount) ?: return
        dao.put(state.copy(pendingEntryId = next.id, pendingShownAt = now))
        Notifier.review(context, next)
        SyncManager.get(context).notifyDueAsync(Notifier.writtenOnLabel(next))
    }

    companion object {
        @Volatile
        private var instance: ReviewEngine? = null

        fun get(context: Context): ReviewEngine =
            instance ?: synchronized(this) {
                instance ?: ReviewEngine(context.applicationContext).also { instance = it }
            }
    }
}

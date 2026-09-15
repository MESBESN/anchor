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

    /**
     * The due position a newly written entry joins at.
     *
     * Entries waiting for their first appearance take a slot each, one behind
     * the last, so the intake is a line rather than a heap.
     *
     * It used to be the global counter alone, and that was wrong in a way that
     * quietly switched the whole app off. The counter only moves when a review
     * is rated, so twenty lessons written in one sitting all took the *same*
     * due position. A rated entry comes back at `globalCount + 3`, which is
     * always a larger number than that shared position, so every repeat sat
     * behind the entire unseen backlog and nothing was ever seen twice —
     * spaced repetition, with the repetition removed. Giving each new entry
     * its own slot lets a repeat land *between* them, which is what "comes
     * back after three others" was supposed to mean.
     */
    private suspend fun intakeSlot(globalCount: Long): Long =
        maxOf(globalCount, (dao.lastIntakeSlot() ?: -1L) + 1L)

    // ---- writing -------------------------------------------------------

    /** Adds an entry. It joins the back of the line of lessons not yet seen. */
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
                dueAtCount = intakeSlot(state.globalCount),
                // Assigned up front rather than lazily at first push: the
                // queue announces the pending entry to the server by this id,
                // and an entry can become pending before it has ever synced.
                syncId = java.util.UUID.randomUUID().toString(),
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
        /**
         * Null for a candidate: something written down on the website and not
         * taken on. It still takes an intake slot, because committing to it
         * later should not send it to the back of a queue it has been waiting
         * in -- but nothing will select it while committedAt is null.
         */
        committedAt: Long? = 0L,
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
                dueAtCount = intakeSlot(state.globalCount),
                syncId = syncId,
                committedAt = committedAt,
                // Already on the server by definition — flagged so the push
                // pass does not send it straight back.
                remote = true,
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
            ReviewAlarm.scheduleAt(
                context,
                Schedule.nextAllowedAfter(now, state.lastNotifiedAt) ?: now,
            )
            // Pushes the rating and only then frees the slot on the website,
            // so the server can never see a cleared queue with no rating to
            // explain it and release the next review early.
            SyncManager.get(context).ratedAsync()

            if (retiring) updated else null
        }

    /**
     * Folds in a rating that was given on the website.
     *
     * The website records ratings but never schedules: it has no idea what
     * comes next, and deliberately so. This is where such a rating becomes
     * part of the queue, using exactly the same arithmetic as [rate] — one
     * implementation of the ladder, so the two surfaces cannot drift.
     *
     * First-write-wins: if this appearance was already rated here, the remote
     * copy is discarded rather than counted twice, which would shift every
     * later due position.
     */
    internal suspend fun applyRemoteReview(
        entrySyncId: String,
        appearanceIndex: Int,
        rating: Int,
        ratedAt: Long,
        syncId: String,
    ): Boolean = lock.withLock {
        val entry = dao.entryBySyncId(entrySyncId) ?: return@withLock false
        if (rating !in 1..3) return@withLock false
        if (appearanceIndex <= entry.appearances) return@withLock false
        if (dao.reviewForAppearance(entry.id, appearanceIndex) != null) return@withLock false

        val state = state()
        val appearances = entry.appearances + 1
        val globalCount = state.globalCount + 1
        val retiring = appearances >= Schedule.MAX_APPEARANCES

        val updated = entry.copy(
            appearances = appearances,
            scoreSum = entry.scoreSum + rating,
            retired = retiring,
            retiredAt = if (retiring) ratedAt else entry.retiredAt,
            dueAtCount = if (retiring) entry.dueAtCount else globalCount + Schedule.gapAfter(appearances),
        )
        dao.update(updated)
        dao.insert(
            Review(
                entryId = entry.id,
                appearanceIndex = appearances,
                rating = rating,
                ratedAt = ratedAt,
                syncId = syncId,
                remote = true,
            ),
        )

        // If this was the entry waiting on the phone, the wait is over — the
        // rating happened, just on another screen. The hour before the next
        // one still applies, so the discipline holds across both surfaces.
        val wasPending = state.pendingEntryId == entry.id
        dao.put(
            state.copy(
                globalCount = globalCount,
                pendingEntryId = if (wasPending) null else state.pendingEntryId,
                pendingShownAt = if (wasPending) null else state.pendingShownAt,
                lastRatedAt = if (wasPending) ratedAt else state.lastRatedAt,
                pendingRetirementId = if (retiring) entry.id else state.pendingRetirementId,
            ),
        )
        if (wasPending) {
            Notifier.cancelReview(context)
            if (retiring) Notifier.retirement(context, updated)
            ReviewAlarm.scheduleAt(
                context,
                Schedule.nextAllowedAfter(ratedAt, state.lastNotifiedAt) ?: ratedAt,
            )
        }
        true
    }

    /**
     * Rebuilds the whole queue from a restored history, on a fresh install.
     *
     * The server stores no schedule state at all, so this is where a reinstall
     * gets its position back: [Replay] recomputes it from the ratings, and the
     * result is written in one pass. Only ever called with an empty database —
     * it assumes it is not overwriting anything.
     */
    internal suspend fun restore(
        entries: List<RestoredEntry>,
        reviews: List<RestoredReview>,
    ): Int = lock.withLock {
        val replay = Replay.replay(
            entries = entries.map { Replay.InputEntry(it.syncId, it.createdAt) },
            reviews = reviews.map {
                Replay.InputReview(it.entrySyncId, it.appearanceIndex, it.rating, it.ratedAt)
            },
        )

        val idBySyncId = mutableMapOf<String, Long>()
        for (entry in entries) {
            val computed = replay.entries[entry.syncId] ?: Replay.EntryState()
            val id = dao.insert(
                Entry(
                    lesson = entry.lesson,
                    quote = entry.quote,
                    quoteAuthor = entry.author,
                    whatHappened = entry.happened,
                    whatIFelt = entry.felt,
                    createdAt = entry.createdAt,
                    appearances = computed.appearances,
                    dueAtCount = computed.dueAtCount,
                    scoreSum = computed.scoreSum,
                    // The server's own retirement flag wins over the replayed
                    // one: it is the record of what actually happened, and it
                    // carries the closing note, which cannot be derived.
                    retired = entry.retired || computed.retired,
                    retiredAt = entry.retiredAt ?: computed.retiredAt,
                    retirementNote = entry.retirementNote,
                    committedAt = entry.committedAt,
                    syncId = entry.syncId,
                    remote = true,
                ),
            )
            idBySyncId[entry.syncId] = id
        }

        for (review in reviews) {
            val entryId = idBySyncId[review.entrySyncId] ?: continue
            dao.insert(
                Review(
                    entryId = entryId,
                    appearanceIndex = review.appearanceIndex,
                    rating = review.rating,
                    ratedAt = review.ratedAt,
                    syncId = review.syncId,
                    remote = true,
                ),
            )
        }

        dao.put(
            AppState(
                globalCount = replay.globalCount,
                pendingEntryId = null,
                pendingShownAt = null,
                lastRatedAt = replay.lastRatedAt,
            ),
        )
        advanceLocked(System.currentTimeMillis())
        entries.size
    }

    data class RestoredEntry(
        val syncId: String,
        val lesson: String,
        val quote: String,
        val author: String?,
        val happened: String?,
        val felt: String?,
        val createdAt: Long,
        /** Null for a candidate. A restore has to keep the pile a pile. */
        val committedAt: Long?,
        val retired: Boolean,
        val retiredAt: Long?,
        val retirementNote: String?,
    )

    data class RestoredReview(
        val syncId: String,
        val entrySyncId: String,
        val appearanceIndex: Int,
        val rating: Int,
        val ratedAt: Long,
    )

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
     * Puts a missing reminder back for a lesson that is still waiting.
     *
     * A notification can leave without being acted on — swiped away, cleared
     * along with everything else, or dropped by the system when the app is
     * reinstalled. The queue cannot tell: it sees an entry pending and quite
     * correctly refuses to promote another, so that lesson would wait in
     * silence until the app happened to be opened. Reposting uses the same
     * notification id, so it replaces rather than stacks; there is still only
     * ever one.
     *
     * Deliberately not called from [advance]. Advance runs whenever the app
     * comes to the foreground, and tapping a notification dismisses it — so
     * reposting there would recreate the reminder the instant you acted on it.
     * This belongs on the hourly heartbeat, where "still waiting, still
     * unseen" is the only thing it can mean.
     */
    suspend fun repostPendingIfMissing() = lock.withLock {
        val state = state()
        val pending = state.pendingEntryId?.let { dao.entry(it) }
        val showing = Notifier.reviewShowing(context)
        android.util.Log.i(
            "AnchorQueue",
            "repost check: pendingId=${state.pendingEntryId} resolved=${pending != null} showing=$showing",
        )
        if (pending != null && !showing) Notifier.review(context, pending)
    }

    /**
     * Restates what is already waiting, so the website can offer the same
     * review. Announcements are made at the moment of promotion, which leaves
     * an entry promoted before that existed — or while offline — invisible to
     * every other surface. Sends no notification: the reminder belongs to the
     * moment the lesson came up, not to every app launch.
     */
    suspend fun announcePending() {
        val state = state()
        // Nothing to restate if the pointer is dangling — advance() clears it.
        val pending = state.pendingEntryId?.let { dao.entry(it) } ?: return
        SyncManager.get(context).notifyDueAsync(
            writtenOn = Notifier.writtenOnLabel(pending),
            entrySyncId = pending.syncId,
            appearanceIndex = pending.appearances + 1,
            notify = false,
        )
    }

    /**
     * Promotes the next entry to pending, if the queue is free, the hour has
     * elapsed, and something is actually due. Safe to call at any time.
     */
    suspend fun advance(now: Long = System.currentTimeMillis()) = lock.withLock {
        advanceLocked(now)
    }

    private suspend fun advanceLocked(now: Long) {
        var state = state()

        // A pending id that no longer resolves to an entry wedges the queue
        // shut: every promotion checks "is something already waiting?" and a
        // dangling id answers yes forever, so nothing is ever promoted and no
        // review is ever announced again. Seen in the wild on a real install.
        // Treat it as free rather than trusting the pointer.
        if (state.pendingEntryId != null && dao.entry(state.pendingEntryId!!) == null) {
            state = state.copy(pendingEntryId = null, pendingShownAt = null)
            dao.put(state)
        }
        if (state.pendingEntryId != null) return

        val unlocksAt = Schedule.nextAllowedAfter(state.lastRatedAt, state.lastNotifiedAt)
        if (unlocksAt != null && now < unlocksAt) {
            ReviewAlarm.scheduleAt(context, unlocksAt)
            return
        }

        val next = dao.nextDue(state.globalCount) ?: return
        dao.put(
            state.copy(
                pendingEntryId = next.id,
                pendingShownAt = now,
                lastNotifiedAt = now,
            ),
        )
        Notifier.review(context, next)
        SyncManager.get(context).notifyDueAsync(
            writtenOn = Notifier.writtenOnLabel(next),
            entrySyncId = next.syncId,
            appearanceIndex = next.appearances + 1,
        )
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

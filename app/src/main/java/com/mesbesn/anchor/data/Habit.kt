package com.mesbesn.anchor.data

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * A daily practice. Unlike an entry, a habit points forward — so it can be
 * improved. Its text does not live here: it lives in [HabitVersion], one row
 * per revision, so an edit appends rather than overwrites and the whole
 * history of what you meant stays readable.
 *
 * A habit is never deleted. Stopping one archives it, which keeps its
 * completion record and its versions intact — the same principle the entries
 * follow, applied to something you chose to end.
 */
@Entity(
    tableName = "habits",
    indices = [Index("syncId", unique = true), Index("entrySyncId")],
)
data class Habit(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,

    /** Stable identity shared with the website. Generated once, never reassigned. */
    val syncId: String,

    /**
     * The lesson this practice came from, if it came from one. Optional: not
     * every habit needs a lesson behind it, and requiring one would add
     * friction to the feature whose whole value is having none.
     */
    val entrySyncId: String? = null,

    val createdAt: Long,

    @ColumnInfo(defaultValue = "NULL") val archivedAt: Long? = null,

    /**
     * Where you dragged it. The one deliberately mutable field in the whole
     * system, settled by last-write-wins rather than appended like everything
     * else — an arrangement is not a promise, and minting a version every time
     * a row moves would bury the edits that matter.
     */
    @ColumnInfo(defaultValue = "NULL") val position: Int? = null,
    @ColumnInfo(defaultValue = "NULL") val positionUpdatedAt: Long? = null,

    /** See [Entry.remote]: arrived from the website, so it is already there. */
    @ColumnInfo(defaultValue = "0") val remote: Boolean = false,
)

/**
 * One revision of a habit's wording, numbered major.minor.patch.
 *
 * The segment is chosen by the author when saving, not inferred: the app
 * cannot tell a typo fix from a changed commitment by looking at the diff, and
 * a version number nobody trusts is worse than a plain edit counter.
 */
@Entity(
    tableName = "habit_versions",
    indices = [Index("syncId", unique = true), Index("habitSyncId")],
)
data class HabitVersion(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val syncId: String,
    val habitSyncId: String,

    val major: Int = 0,
    val minor: Int = 0,
    val patch: Int = 0,

    val title: String,
    val note: String? = null,

    /**
     * Local wall-clock "HH:MM", or null. It lives on the version rather than
     * the habit because moving something from 7am to 6am changes the promise,
     * and that should leave a trace like any other edit. It orders the list, and
     * the phone notifies at it (see [com.mesbesn.anchor.habits.HabitAlarm]).
     */
    val atTime: String? = null,

    val createdAt: Long,

    /** See [Entry.remote]: arrived from the website, so it is already there. */
    @ColumnInfo(defaultValue = "0") val remote: Boolean = false,

    /**
     * A habit with a goal ("10 pages a day, 320 in all"). Null [goalDaily]
     * means a plain habit. See [com.mesbesn.anchor.habits.HabitGoal] for what
     * each field means; they live here, on the version, so a changed goal
     * leaves a trace like changed wording.
     */
    @ColumnInfo(defaultValue = "NULL") val goalDaily: Int? = null,
    @ColumnInfo(defaultValue = "NULL") val goalUnit: String? = null,
    @ColumnInfo(defaultValue = "NULL") val goalTotal: Int? = null,
    @ColumnInfo(defaultValue = "0") val goalBase: Int = 0,
    @ColumnInfo(defaultValue = "NULL") val goalStartedOn: String? = null,
    @ColumnInfo(defaultValue = "NULL") val goalPlanFrom: String? = null,
    @ColumnInfo(defaultValue = "NULL") val goalDoneOn: String? = null,
) {
    val version: String get() = "$major.$minor.$patch"

    val goal: com.mesbesn.anchor.habits.HabitGoal?
        get() {
            val daily = goalDaily ?: return null
            val started = goalStartedOn ?: java.time.Instant.ofEpochMilli(createdAt)
                .atZone(java.time.ZoneId.systemDefault()).toLocalDate().toString()
            return com.mesbesn.anchor.habits.HabitGoal(
                daily = daily,
                unit = goalUnit ?: "",
                total = goalTotal,
                base = goalBase,
                startedOn = started,
                planFrom = goalPlanFrom ?: started,
                doneOn = goalDoneOn,
            )
        }
}

/**
 * A habit done on a given day.
 *
 * [localDate] is an ISO date computed on the device, never an instant. "Did I
 * do it today" must not depend on which timezone the answer is read in, so a
 * habit checked at 11pm stays on that day wherever it is next opened.
 *
 * Nothing resets at midnight. The daily reset is an illusion produced by the
 * date changing: today's list is a query, and yesterday's checkmarks are still
 * there, which is what makes streaks and history possible at all.
 *
 * Unchecking sets [deletedAt] rather than removing the row, so a device that
 * was offline learns the completion was undone instead of re-pushing it and
 * bringing it back from the dead.
 */
@Entity(
    tableName = "habit_completions",
    indices = [
        Index("syncId", unique = true),
        Index("habitSyncId", "localDate", unique = true),
        Index("localDate"),
    ],
)
data class HabitCompletion(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val syncId: String,
    val habitSyncId: String,

    /** Which wording was in force, so an old streak still means what it meant. */
    val versionSyncId: String? = null,

    /** ISO yyyy-MM-dd, as the device reckoned the day. */
    val localDate: String,

    val createdAt: Long,
    @ColumnInfo(defaultValue = "NULL") val deletedAt: Long? = null,

    /**
     * Set when this device changes the checkmark, cleared once the change has
     * been pushed. A completion is the one row that can legitimately be
     * toggled twice, so an id watermark is not enough: a sync pushes before it
     * pulls, and without this a stale local row would be sent up and overwrite
     * an undo made on the website moments earlier.
     */
    @ColumnInfo(defaultValue = "1") val dirty: Boolean = true,

    /**
     * How much was done that day, for a habit with a goal ("14" pages). Null
     * for a plain tick, which a goal counts as its daily amount.
     */
    @ColumnInfo(defaultValue = "NULL") val amount: Int? = null,
)

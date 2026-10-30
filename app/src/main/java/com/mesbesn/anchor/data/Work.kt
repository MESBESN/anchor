package com.mesbesn.anchor.data

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * The Work section, as the phone holds it.
 *
 * Every row here is a copy. Work is written on the website and nowhere else,
 * which is the whole reason it needs none of the machinery the rest of the app
 * carries — no dirty flags, no watermarks, no tombstone races, no second
 * schedule. There is one writer, so there is nothing to reconcile: the phone
 * pulls, overwrites what it holds, and never pushes.
 *
 * That also means these rows are *mutable* here, unlike entries and reviews. A
 * goal gets cleared, renamed, pulled into a different week; the phone simply
 * takes the newer copy. The server pushes an edited row to the end of its
 * sequence so the cursor still catches it — see `upsertWorkGoal` in db.ts.
 */
@Entity(tableName = "projects", indices = [Index("clientId", unique = true)])
data class Project(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: String,
    val name: String,
    @ColumnInfo(defaultValue = "0") val position: Int = 0,

    /** Set when you mark it done. A project is never deleted, only finished. */
    @ColumnInfo(defaultValue = "NULL") val finishedAt: Long? = null,
    val createdAt: Long,
)

/**
 * One line of a goal outline, at any depth.
 *
 * [parentClientId] is the whole structure: null means a main goal, which
 * belongs to the project rather than to any week. [weekStart] is the Friday of
 * the week the goal was placed in, and it is a lens rather than a container —
 * a goal is drawn in the week it names, and in every later week while it is
 * still open (see WorkRepository.pruneToWeek).
 *
 * There is no done flag on a parent anywhere in this system. A parent closes
 * when its last leaf closes, derived on read, so the status and the record
 * cannot drift apart. Only leaves carry [clearedAt].
 */
@Entity(
    tableName = "work_goals",
    indices = [Index("clientId", unique = true), Index("projectClientId"), Index("weekStart")],
)
data class WorkGoal(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: String,
    val projectClientId: String,
    @ColumnInfo(defaultValue = "NULL") val parentClientId: String? = null,
    val title: String,
    @ColumnInfo(defaultValue = "0") val position: Int = 0,

    /** ISO yyyy-MM-dd, always a Friday (weeks run Friday to Thursday; rows from before 2026-10-30 were re-keyed from their Monday). Null means the goal sits in no week. */
    @ColumnInfo(defaultValue = "NULL") val weekStart: String? = null,

    /** Set when the goal was called with a # from a day's writing. */
    @ColumnInfo(defaultValue = "NULL") val clearedAt: Long? = null,

    /** The local date of the note that cleared it, not the server's day. */
    @ColumnInfo(defaultValue = "NULL") val clearedOn: String? = null,

    @ColumnInfo(defaultValue = "NULL") val deletedAt: Long? = null,
    val createdAt: Long,
)

/**
 * What was written on one day, under one project.
 *
 * [localDate] is the date the website reckoned, kept as a string for the same
 * reason a habit completion is: a day is a property of where you stood, not an
 * instant to be re-derived in whatever timezone the phone is in now.
 *
 * [projectClientId] is null for the part of a day that belongs to no project.
 */
@Entity(
    tableName = "work_notes",
    indices = [Index("clientId", unique = true), Index("localDate")],
)
data class WorkNote(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: String,
    @ColumnInfo(defaultValue = "NULL") val projectClientId: String? = null,
    val localDate: String,
    val body: String,
    val createdAt: Long,
)

package com.mesbesn.anchor.data

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * Goals, as the phone holds them.
 *
 * These are a cached summary rather than a copy of the section. The ladder
 * itself -- fifty steps, their prose, their proofs -- never comes down: it is
 * a desk thing, worked through with books open, and shipping fifty steps of
 * prose to draw a list of four active ones would be paying for a page nobody
 * reads on a phone.
 *
 * What is here is what a phone can actually use. Which steps are underway and
 * how much of each proof stands, so the section can be seen without a laptop;
 * and the starred problems, because those are the one part of Goals that comes
 * back to you unasked and therefore has to survive on the device that asks.
 *
 * Everything is replaced wholesale on each refresh. There is nothing to merge:
 * the website computes the state and the phone displays it.
 */
@Entity(tableName = "goal_summaries", indices = [Index("slug", unique = true)])
data class GoalSummary(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val slug: String,
    val title: String,
    @ColumnInfo(defaultValue = "NULL") val subtitle: String? = null,

    /** False until you have walked the ladder and said where you stand. */
    @ColumnInfo(defaultValue = "0") val placed: Boolean = false,

    /** The open group, as "The Build · 1 of 10". Null before placement. */
    @ColumnInfo(defaultValue = "NULL") val groupLabel: String? = null,
    @ColumnInfo(defaultValue = "0") val position: Int = 0,
)

/** One step underway, with how much of its proof stands. */
@Entity(
    tableName = "goal_active_steps",
    indices = [Index("goalSlug"), Index(value = ["goalSlug", "number"], unique = true)],
)
data class GoalActiveStep(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val goalSlug: String,
    val number: Int,
    val title: String,
    @ColumnInfo(defaultValue = "NULL") val course: String? = null,
    @ColumnInfo(defaultValue = "0") val met: Int = 0,
    @ColumnInfo(defaultValue = "0") val total: Int = 0,
)

/**
 * A problem that beat you.
 *
 * [attempts] is not a score. A problem that has beaten you three times is the
 * most useful line in the section, which is why the weekly reminder counts
 * these rather than congratulating you on the ones that cleared.
 */
@Entity(tableName = "goal_stars", indices = [Index("clientId", unique = true), Index("goalSlug")])
data class GoalStar(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: String,
    val goalSlug: String,
    val stepNumber: Int,
    val label: String,
    @ColumnInfo(defaultValue = "0") val attempts: Int = 0,
)

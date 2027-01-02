package com.mesbesn.anchor.data

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

// Roadmaps: a big goal written out in full on the website, walked on the phone.
//
// Unlike Work, the phone writes here. It is the only thing that measures time
// (the start/stop timer lives on the phone and nowhere else), and it can pick
// up and finish steps. Structure still only comes down: titles, hours,
// prerequisites and deadlines are the website's, and a pull simply replaces
// them. What goes up is small and append-shaped -- timer sessions and a queue
// of acts on steps -- so the server can settle each one by when it happened.

/** A roadmap as the website seeded it. Deleted locally when the server tombstones it. */
@Entity(tableName = "roadmaps", indices = [Index("clientId", unique = true)])
data class Roadmap(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: String,
    val title: String,
    val note: String?,
    /** yyyy-MM-dd, as the website reckoned it. */
    val startDate: String,
    val weeklyHours: Double,
    val speedFactor: Double,
    /** Its levels as the website's JSON, "[]" without any. Null is a copy pulled before they were kept. */
    val levels: String? = null,
    /** The Goals tab: "active" or "retired". Null is active (migration 26). */
    val themeStatus: String? = null,
    /** "#rrggbb", or null for the palette's. */
    val themeColor: String? = null,
    /** Epoch millis it was retired, or null. */
    val retiredAt: Long? = null,
) {
    val retired: Boolean get() = themeStatus == "retired"
}

/**
 * A theme's book, chapter or video (migration 26). Seeded on the website and
 * only pulled here; marking one done goes through the API and comes back on
 * the next pull. A chapter names its book in [parentClientId].
 */
@Entity(tableName = "theme_items", indices = [Index("clientId", unique = true), Index("roadmapClientId")])
data class ThemeItem(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: String,
    val roadmapClientId: String,
    /** "book", "chapter" or "video". */
    val kind: String,
    val parentClientId: String?,
    val title: String,
    val author: String?,
    val url: String?,
    val minutes: Double?,
    val week: Int?,
    val levelId: String?,
    val stepClientId: String?,
    val position: Int,
    /** yyyy-MM-dd it was done on, or null. */
    val doneOn: String?,
)

/** Deadlines live here, not on steps, because steps are taken in any order. */
@Entity(tableName = "roadmap_categories", indices = [Index("clientId", unique = true)])
data class RoadmapCategory(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: String,
    val roadmapClientId: String,
    val title: String,
    val sourceUrl: String?,
    val position: Int,
    val deadline: String,
    val originalDeadline: String,
)

/**
 * One step. The id lists are comma-joined: they are only ever read whole, and
 * client ids never contain a comma.
 *
 * [startedAt], [doneAt] and [doneOn] are the step's state. A local act changes
 * them straight away and is queued as a [RoadmapNodeAction]; a pull does not
 * overwrite them while such an act is still waiting to go up.
 */
@Entity(
    tableName = "roadmap_nodes",
    indices = [Index("clientId", unique = true), Index("categoryClientId")],
)
data class RoadmapNode(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: String,
    val roadmapClientId: String,
    val categoryClientId: String,
    val alsoCategoryClientIds: String,
    val title: String,
    val sourceUrl: String?,
    val videoCount: Int,
    val baseHours: Double,
    val hardship: Double,
    val estimated: Boolean,
    val prereqClientIds: String,
    val position: Int,
    val startedAt: Long?,
    val doneAt: Long?,
    val doneOn: String?,
) {
    val prereqs: List<String> get() = prereqClientIds.split(',').filter { it.isNotBlank() }
    val alsoCategories: List<String> get() = alsoCategoryClientIds.split(',').filter { it.isNotBlank() }
}

/**
 * Time spent on a step, from the start/stop button. [endedAt] is null while it
 * runs. [confirmedAt] and [promptedAt] belong to the three-hour check and never
 * leave the phone; [dirty] means the server has not seen the latest copy.
 */
@Entity(
    tableName = "roadmap_timer_sessions",
    indices = [Index("clientId", unique = true), Index("nodeClientId")],
)
data class RoadmapTimerSession(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: String,
    val nodeClientId: String,
    val startedAt: Long,
    val endedAt: Long?,
    val autoPaused: Boolean,
    val confirmedAt: Long?,
    val promptedAt: Long?,
    val deleted: Boolean,
    val dirty: Boolean,
)

/**
 * An act on a step waiting to be pushed: start, set-aside, done or undo.
 * Deleted once the server has it. [localDate] is the day it was done on here,
 * which is the day its line lands in the work note.
 */
@Entity(tableName = "roadmap_node_actions", indices = [Index("nodeClientId")])
data class RoadmapNodeAction(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val nodeClientId: String,
    val action: String,
    val actedAt: Long,
    val localDate: String,
)

package com.mesbesn.anchor.data

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * People, as the phone holds them.
 *
 * The map itself is a copy, on exactly the terms Work is: written on the
 * website and nowhere else, so there are no dirty flags, no tombstone races
 * and nothing to reconcile. The phone pulls, overwrites what it holds, and
 * never pushes a note.
 *
 * The one thing the phone *does* write is [PersonReminder], and that is not
 * an exception so much as the reason the split falls where it does. A daily
 * reminder wants a local hour, and the server cannot know what hour it is
 * where you are standing. So the device that fires the reminder is the device
 * that records having fired it, and the website reads that log back.
 */
@Entity(tableName = "people", indices = [Index("clientId", unique = true)])
data class Person(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: String,
    val name: String,
    @ColumnInfo(defaultValue = "NULL") val photoUrl: String? = null,
    @ColumnInfo(defaultValue = "0") val position: Int = 0,

    /** Archived keeps the map readable and takes them out of the rotation. */
    @ColumnInfo(defaultValue = "NULL") val archivedAt: Long? = null,
    @ColumnInfo(defaultValue = "NULL") val deletedAt: Long? = null,
    val createdAt: Long,
)

/**
 * One line of someone's map, at any depth.
 *
 * [parentClientId] is the whole structure: null means a top-level branch. The
 * branches are not fixed anywhere — they are whatever was typed — because the
 * things worth remembering about a person rarely divide into two named boxes.
 *
 * [reminder] is set for a line written with a leading `#` on the website.
 * Those are the sentences the daily reminder may choose from. The sigil is
 * read there and stripped, so the title held here is the sentence itself.
 */
@Entity(
    tableName = "person_notes",
    indices = [Index("clientId", unique = true), Index("personClientId")],
)
data class PersonNote(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: String,
    val personClientId: String,
    @ColumnInfo(defaultValue = "NULL") val parentClientId: String? = null,
    val title: String,
    @ColumnInfo(defaultValue = "0") val position: Int = 0,
    @ColumnInfo(defaultValue = "0") val reminder: Boolean = false,
    @ColumnInfo(defaultValue = "NULL") val deletedAt: Long? = null,
    val createdAt: Long,
)

/**
 * A reminder that was delivered, appended and never rewritten.
 *
 * No rotation state is stored anywhere, here or on the server. Who is next is
 * replayed from this log, which is what lets a reinstall pick the cycle up
 * where it was rather than starting again from the top — the same discipline
 * the review queue follows.
 *
 * [sentOn] is the local date the reminder was shown on, kept as a string for
 * the reason a habit completion is: the day belongs to where you stood, not
 * to an instant re-derived in whatever timezone the phone is in later.
 *
 * [pushedAt] is null until the row has reached the website. This is the one
 * table in People the phone writes, so it is the one that needs the flag.
 */
@Entity(
    tableName = "person_reminders",
    indices = [Index("clientId", unique = true), Index("sentOn", unique = true)],
)
data class PersonReminder(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: String,
    val personClientId: String,
    val noteClientId: String,
    val sentOn: String,
    @ColumnInfo(defaultValue = "NULL") val pushedAt: Long? = null,
    val createdAt: Long,
)

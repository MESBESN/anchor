package com.mesbesn.anchor.data

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import java.util.UUID

/**
 * A personal note on a specific field, optionally carrying AI-generated
 * perspectives (supporting, opposing, balanced) and YouTube topic queries.
 */
@Entity(
    tableName = "thought_notes",
    indices = [
        Index(value = ["syncId"], unique = true),
        Index(value = ["updatedAt"]),
    ],
)
data class ThoughtNote(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val syncId: String = UUID.randomUUID().toString(),
    val field: String = "",
    val title: String = "",
    val body: String = "",
    val analysisJson: String? = null,
    val analyzedBodyHash: String? = null,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val deletedAt: Long? = null,
    val dirty: Boolean = true,
)

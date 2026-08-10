package com.mesbesn.anchor.data

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/** One completed appearance of an entry: shown, recalled, rated. */
@Entity(
    tableName = "reviews",
    indices = [Index("entryId")],
)
data class Review(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val entryId: Long,
    /** 1-based: which appearance of this entry was it. */
    val appearanceIndex: Int,
    /** 1 = still hits hard, 2 = settling, 3 = fully internalized. */
    val rating: Int,
    val ratedAt: Long,

    /** Same role as [Entry.syncId]: stable identity for the optional website sync. */
    val syncId: String? = null,

    /** See [Entry.remote]: rated on the website, so it is already on the server. */
    @ColumnInfo(defaultValue = "0") val remote: Boolean = false,
)

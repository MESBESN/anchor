package com.mesbesn.anchor.data

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
    entities = [Entry::class, Review::class, AppState::class],
    version = 1,
    exportSchema = false,
)
abstract class AnchorDatabase : RoomDatabase() {
    abstract fun dao(): AnchorDao

    companion object {
        @Volatile
        private var instance: AnchorDatabase? = null

        fun get(context: Context): AnchorDatabase =
            instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    AnchorDatabase::class.java,
                    "anchor.db",
                ).build().also { instance = it }
            }
    }
}

package com.mesbesn.anchor.data

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

@Database(
    entities = [Entry::class, Review::class, AppState::class],
    version = 2,
    exportSchema = false,
)
abstract class AnchorDatabase : RoomDatabase() {
    abstract fun dao(): AnchorDao

    companion object {
        @Volatile
        private var instance: AnchorDatabase? = null

        /** Adds the optional-sync identity column. Existing rows keep syncId = NULL. */
        private val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE entries ADD COLUMN syncId TEXT")
                db.execSQL("ALTER TABLE reviews ADD COLUMN syncId TEXT")
            }
        }

        fun get(context: Context): AnchorDatabase =
            instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    AnchorDatabase::class.java,
                    "anchor.db",
                ).addMigrations(MIGRATION_1_2).build().also { instance = it }
            }
    }
}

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

        /**
         * Adds the last-notified clock. Entries can never be edited or deleted,
         * which goes for migrations too: this only adds a nullable column, and
         * there is deliberately no destructive fallback anywhere in the builder.
         */
        private val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE app_state ADD COLUMN lastNotifiedAt INTEGER")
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

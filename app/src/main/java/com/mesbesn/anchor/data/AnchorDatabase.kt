package com.mesbesn.anchor.data

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

@Database(
    entities = [Entry::class, Review::class, AppState::class],
    version = 3,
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
                addColumnIfMissing(db, "entries", "syncId", "TEXT")
                addColumnIfMissing(db, "reviews", "syncId", "TEXT")
            }
        }

        /**
         * A safety net, not a real schema change: on at least one device, an
         * earlier build's 1->2 migration left PRAGMA user_version already at
         * 2 without the syncId columns actually landing (Room never re-runs
         * a migration once the version number matches, so it would have been
         * stuck failing forever). This re-applies the same column additions,
         * skipping any that already exist, so it's safe regardless of which
         * partial state a given install is in. It also picks up lastNotifiedAt
         * on app_state, which other in-progress work on this app already
         * shipped to some installs outside this migration history.
         */
        private val MIGRATION_2_3 = object : Migration(2, 3) {
            override fun migrate(db: SupportSQLiteDatabase) {
                addColumnIfMissing(db, "entries", "syncId", "TEXT")
                addColumnIfMissing(db, "reviews", "syncId", "TEXT")
                addColumnIfMissing(db, "app_state", "lastNotifiedAt", "INTEGER")
            }
        }

        private fun addColumnIfMissing(db: SupportSQLiteDatabase, table: String, column: String, type: String) {
            val hasColumn = db.query("PRAGMA table_info(`$table`)").use { cursor ->
                val nameIndex = cursor.getColumnIndex("name")
                generateSequence { if (cursor.moveToNext()) cursor else null }
                    .any { it.getString(nameIndex) == column }
            }
            if (!hasColumn) db.execSQL("ALTER TABLE `$table` ADD COLUMN `$column` $type")
        }

        fun get(context: Context): AnchorDatabase =
            instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    AnchorDatabase::class.java,
                    "anchor.db",
                ).addMigrations(MIGRATION_1_2, MIGRATION_2_3).build().also { instance = it }
            }
    }
}

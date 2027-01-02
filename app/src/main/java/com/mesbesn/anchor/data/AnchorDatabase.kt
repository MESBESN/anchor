package com.mesbesn.anchor.data

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

@Database(
    entities = [
        Entry::class,
        Review::class,
        AppState::class,
        Habit::class,
        HabitVersion::class,
        HabitCompletion::class,
        Project::class,
        WorkGoal::class,
        WorkNote::class,
        Idea::class,
        Person::class,
        PersonNote::class,
        PersonReminder::class,
        GoalSummary::class,
        GoalActiveStep::class,
        GoalStar::class,
        Roadmap::class,
        RoadmapCategory::class,
        RoadmapNode::class,
        RoadmapTimerSession::class,
        RoadmapNodeAction::class,
        MoneyEntry::class,
        Subscription::class,
        Account::class,
        CalendarSlot::class,
        JarGoal::class,
        JarWeekLimit::class,
        ThoughtNote::class,
        // Routines & streaks (migration 25).
        Routine::class,
        RoutineItem::class,
        RoutineCheck::class,
        // Goals merge: a theme's books, chapters and videos (migration 26).
        ThemeItem::class,
    ],
    version = 27,
    // On from here. Version 3 exists only because an earlier migration was
    // believed to have run and had not; with schema snapshots on disk, Room
    // can verify the shape it actually finds instead of trusting a version
    // number, and that class of bug stops being silent.
    exportSchema = true,
)
abstract class AnchorDatabase : RoomDatabase() {
    abstract fun dao(): AnchorDao
    abstract fun routineDao(): RoutineDao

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

        /**
         * Habits, and the two sync-bookkeeping flags the rewritten sync needs.
         *
         * Written in the same defensive style as [MIGRATION_2_3] on purpose:
         * this app has already had one install whose real schema disagreed
         * with its recorded version number, and a migration that assumes it
         * knows what it will find is exactly how that became unrecoverable.
         * Everything here is safe to run against any partial state.
         */
        private val MIGRATION_3_4 = object : Migration(3, 4) {
            override fun migrate(db: SupportSQLiteDatabase) {
                addColumnIfMissing(db, "entries", "remote", "INTEGER NOT NULL DEFAULT 0")
                addColumnIfMissing(db, "reviews", "remote", "INTEGER NOT NULL DEFAULT 0")

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `habits` (
                        `id` INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
                        `syncId` TEXT NOT NULL,
                        `entrySyncId` TEXT,
                        `createdAt` INTEGER NOT NULL,
                        `archivedAt` INTEGER DEFAULT NULL,
                        `position` INTEGER DEFAULT NULL,
                        `positionUpdatedAt` INTEGER DEFAULT NULL,
                        `remote` INTEGER NOT NULL DEFAULT 0
                    )
                    """.trimIndent(),
                )
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_habits_syncId` ON `habits` (`syncId`)")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_habits_entrySyncId` ON `habits` (`entrySyncId`)")

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `habit_versions` (
                        `id` INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
                        `syncId` TEXT NOT NULL,
                        `habitSyncId` TEXT NOT NULL,
                        `major` INTEGER NOT NULL,
                        `minor` INTEGER NOT NULL,
                        `patch` INTEGER NOT NULL,
                        `title` TEXT NOT NULL,
                        `note` TEXT,
                        `atTime` TEXT,
                        `createdAt` INTEGER NOT NULL,
                        `remote` INTEGER NOT NULL DEFAULT 0
                    )
                    """.trimIndent(),
                )
                db.execSQL(
                    "CREATE UNIQUE INDEX IF NOT EXISTS `index_habit_versions_syncId` ON `habit_versions` (`syncId`)",
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_habit_versions_habitSyncId` ON `habit_versions` (`habitSyncId`)",
                )

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `habit_completions` (
                        `id` INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
                        `syncId` TEXT NOT NULL,
                        `habitSyncId` TEXT NOT NULL,
                        `versionSyncId` TEXT,
                        `localDate` TEXT NOT NULL,
                        `createdAt` INTEGER NOT NULL,
                        `deletedAt` INTEGER DEFAULT NULL,
                        `dirty` INTEGER NOT NULL DEFAULT 1
                    )
                    """.trimIndent(),
                )
                db.execSQL(
                    "CREATE UNIQUE INDEX IF NOT EXISTS `index_habit_completions_syncId` ON `habit_completions` (`syncId`)",
                )
                db.execSQL(
                    "CREATE UNIQUE INDEX IF NOT EXISTS `index_habit_completions_habitSyncId_localDate` " +
                        "ON `habit_completions` (`habitSyncId`, `localDate`)",
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_habit_completions_localDate` ON `habit_completions` (`localDate`)",
                )
            }
        }

        /** A time of day on each habit version. See [HabitVersion.atTime]. */
        private val MIGRATION_4_5 = object : Migration(4, 5) {
            override fun migrate(db: SupportSQLiteDatabase) {
                addColumnIfMissing(db, "habit_versions", "atTime", "TEXT")
            }
        }

        /** The order habits were dragged into. See [Habit.position]. */
        private val MIGRATION_5_6 = object : Migration(5, 6) {
            override fun migrate(db: SupportSQLiteDatabase) {
                addColumnIfMissing(db, "habits", "position", "INTEGER")
                addColumnIfMissing(db, "habits", "positionUpdatedAt", "INTEGER")
            }
        }

        /**
         * Gives every lesson still waiting for its first appearance a due
         * position of its own.
         *
         * No schema change — this repairs data. Entries used to join the queue
         * at whatever the global counter stood at, and the counter only moves
         * when a review is rated, so a batch written in one sitting all landed
         * on the *same* position. A repeat returns at `globalCount + gap`,
         * which is always a bigger number than that shared position, so every
         * repeat queued behind the whole unseen backlog and no lesson was ever
         * shown twice. Spreading them out is what lets repeats interleave.
         *
         * The existing order is preserved exactly: they are renumbered from
         * the lowest position already in use, sorted the same way the queue
         * reads them, so nothing jumps ahead of anything it was behind.
         */
        private val MIGRATION_6_7 = object : Migration(6, 7) {
            override fun migrate(db: SupportSQLiteDatabase) {
                val ids = mutableListOf<Long>()
                var base = 0L
                db.query(
                    "SELECT id, dueAtCount FROM entries WHERE retired = 0 AND appearances = 0 " +
                        "ORDER BY dueAtCount ASC, createdAt ASC, id ASC",
                ).use { cursor ->
                    var first = true
                    while (cursor.moveToNext()) {
                        if (first) {
                            base = cursor.getLong(1)
                            first = false
                        }
                        ids.add(cursor.getLong(0))
                    }
                }
                ids.forEachIndexed { index, id ->
                    db.execSQL(
                        "UPDATE entries SET dueAtCount = ? WHERE id = ?",
                        arrayOf<Any>(base + index, id),
                    )
                }
            }
        }

        /**
         * The Work section's three tables, read-only on this device.
         *
         * No sync bookkeeping columns anywhere: the website is the only writer,
         * so there is nothing here to push, nothing to mark dirty and no
         * watermark to keep. Rows arrive by upsert on the server's client id
         * and are simply overwritten when a newer copy comes down.
         */
        private val MIGRATION_7_8 = object : Migration(7, 8) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `projects` (
                        `id` INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
                        `clientId` TEXT NOT NULL,
                        `name` TEXT NOT NULL,
                        `position` INTEGER NOT NULL DEFAULT 0,
                        `finishedAt` INTEGER DEFAULT NULL,
                        `createdAt` INTEGER NOT NULL
                    )
                    """.trimIndent(),
                )
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_projects_clientId` ON `projects` (`clientId`)")

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `work_goals` (
                        `id` INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
                        `clientId` TEXT NOT NULL,
                        `projectClientId` TEXT NOT NULL,
                        `parentClientId` TEXT DEFAULT NULL,
                        `title` TEXT NOT NULL,
                        `position` INTEGER NOT NULL DEFAULT 0,
                        `weekStart` TEXT DEFAULT NULL,
                        `clearedAt` INTEGER DEFAULT NULL,
                        `clearedOn` TEXT DEFAULT NULL,
                        `deletedAt` INTEGER DEFAULT NULL,
                        `createdAt` INTEGER NOT NULL
                    )
                    """.trimIndent(),
                )
                db.execSQL(
                    "CREATE UNIQUE INDEX IF NOT EXISTS `index_work_goals_clientId` ON `work_goals` (`clientId`)",
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_work_goals_projectClientId` ON `work_goals` (`projectClientId`)",
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_work_goals_weekStart` ON `work_goals` (`weekStart`)",
                )

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `work_notes` (
                        `id` INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
                        `clientId` TEXT NOT NULL,
                        `projectClientId` TEXT DEFAULT NULL,
                        `localDate` TEXT NOT NULL,
                        `body` TEXT NOT NULL,
                        `createdAt` INTEGER NOT NULL
                    )
                    """.trimIndent(),
                )
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_work_notes_clientId` ON `work_notes` (`clientId`)")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_work_notes_localDate` ON `work_notes` (`localDate`)")
            }
        }

        /**
         * Ideas, held as the server worked them out.
         *
         * One table and no videos: watching is the website's half of the
         * feature, and the phone only needs to know whether the watching is
         * finished, which nextAvailableAt already says. No sync bookkeeping
         * either — the phone posts a finished test straight to the server and
         * takes the recomputed state back in the same reply, so there is never
         * a local row left waiting to be pushed.
         */
        private val MIGRATION_8_9 = object : Migration(8, 9) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `ideas` (
                        `id` INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
                        `clientId` TEXT NOT NULL,
                        `title` TEXT NOT NULL,
                        `position` INTEGER NOT NULL DEFAULT 0,
                        `notes` TEXT NOT NULL,
                        `nextAvailableAt` INTEGER DEFAULT NULL,
                        `videoCount` INTEGER NOT NULL DEFAULT 0,
                        `watchedCount` INTEGER NOT NULL DEFAULT 0,
                        `testsTaken` INTEGER NOT NULL DEFAULT 0,
                        `lastScore` INTEGER DEFAULT NULL,
                        `notifiedFor` INTEGER DEFAULT NULL
                    )
                    """.trimIndent(),
                )
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_ideas_clientId` ON `ideas` (`clientId`)")
            }
        }

        /**
         * People: the map, and the reminders this device has delivered.
         *
         * The unique index on person_reminders(sentOn) is the rule rather than
         * an optimisation — one reminder a day, so a phone that wakes twice, or
         * retries after a lost response, cannot move the rotation twice.
         */
        private val MIGRATION_9_10 = object : Migration(9, 10) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `people` (
                        `id` INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
                        `clientId` TEXT NOT NULL,
                        `name` TEXT NOT NULL,
                        `photoUrl` TEXT DEFAULT NULL,
                        `position` INTEGER NOT NULL DEFAULT 0,
                        `archivedAt` INTEGER DEFAULT NULL,
                        `deletedAt` INTEGER DEFAULT NULL,
                        `createdAt` INTEGER NOT NULL
                    )
                    """.trimIndent(),
                )
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_people_clientId` ON `people` (`clientId`)")

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `person_notes` (
                        `id` INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
                        `clientId` TEXT NOT NULL,
                        `personClientId` TEXT NOT NULL,
                        `parentClientId` TEXT DEFAULT NULL,
                        `title` TEXT NOT NULL,
                        `position` INTEGER NOT NULL DEFAULT 0,
                        `reminder` INTEGER NOT NULL DEFAULT 0,
                        `deletedAt` INTEGER DEFAULT NULL,
                        `createdAt` INTEGER NOT NULL
                    )
                    """.trimIndent(),
                )
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_person_notes_clientId` ON `person_notes` (`clientId`)")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_person_notes_personClientId` ON `person_notes` (`personClientId`)")

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `person_reminders` (
                        `id` INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
                        `clientId` TEXT NOT NULL,
                        `personClientId` TEXT NOT NULL,
                        `noteClientId` TEXT NOT NULL,
                        `sentOn` TEXT NOT NULL,
                        `pushedAt` INTEGER DEFAULT NULL,
                        `createdAt` INTEGER NOT NULL
                    )
                    """.trimIndent(),
                )
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_person_reminders_clientId` ON `person_reminders` (`clientId`)")
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_person_reminders_sentOn` ON `person_reminders` (`sentOn`)")
            }
        }

        /**
         * Goals, as a cached summary. The ladder never comes down -- these
         * three tables hold what a phone can use: what is underway, and the
         * problems that beat you.
         */
        private val MIGRATION_10_11 = object : Migration(10, 11) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `goal_summaries` (
                        `id` INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
                        `slug` TEXT NOT NULL,
                        `title` TEXT NOT NULL,
                        `subtitle` TEXT DEFAULT NULL,
                        `placed` INTEGER NOT NULL DEFAULT 0,
                        `groupLabel` TEXT DEFAULT NULL,
                        `position` INTEGER NOT NULL DEFAULT 0
                    )
                    """.trimIndent(),
                )
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_goal_summaries_slug` ON `goal_summaries` (`slug`)")

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `goal_active_steps` (
                        `id` INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
                        `goalSlug` TEXT NOT NULL,
                        `number` INTEGER NOT NULL,
                        `title` TEXT NOT NULL,
                        `course` TEXT DEFAULT NULL,
                        `met` INTEGER NOT NULL DEFAULT 0,
                        `total` INTEGER NOT NULL DEFAULT 0
                    )
                    """.trimIndent(),
                )
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_goal_active_steps_goalSlug` ON `goal_active_steps` (`goalSlug`)")
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_goal_active_steps_goalSlug_number` ON `goal_active_steps` (`goalSlug`, `number`)")

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `goal_stars` (
                        `id` INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
                        `clientId` TEXT NOT NULL,
                        `goalSlug` TEXT NOT NULL,
                        `stepNumber` INTEGER NOT NULL,
                        `label` TEXT NOT NULL,
                        `attempts` INTEGER NOT NULL DEFAULT 0
                    )
                    """.trimIndent(),
                )
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_goal_stars_clientId` ON `goal_stars` (`clientId`)")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_goal_stars_goalSlug` ON `goal_stars` (`goalSlug`)")
            }
        }

        /**
         * The pile: entries written down but not taken on.
         *
         * Existing rows default to 0 rather than NULL, and that direction is
         * the whole migration. Every entry already on a phone got there either
         * by being written here or by being pulled as a committed lesson, so
         * defaulting to NULL would empty the queue on upgrade and quietly move
         * a person's whole history into a pile they never made.
         */
        private val MIGRATION_11_12 = object : Migration(11, 12) {
            override fun migrate(db: SupportSQLiteDatabase) {
                addColumnIfMissing(db, "entries", "committedAt", "INTEGER DEFAULT 0")
                db.execSQL("UPDATE entries SET committedAt = 0 WHERE committedAt IS NULL")
            }
        }

        /**
         * Roadmaps. The first work tables the phone writes to, so two of them
         * carry bookkeeping the Work tables never needed: a dirty flag on timer
         * sessions and a queue of acts on steps waiting to be pushed.
         */
        private val MIGRATION_12_13 = object : Migration(12, 13) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `roadmaps` (
                        `id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
                        `clientId` TEXT NOT NULL,
                        `title` TEXT NOT NULL,
                        `note` TEXT,
                        `startDate` TEXT NOT NULL,
                        `weeklyHours` REAL NOT NULL,
                        `speedFactor` REAL NOT NULL
                    )
                    """.trimIndent(),
                )
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_roadmaps_clientId` ON `roadmaps` (`clientId`)")

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `roadmap_categories` (
                        `id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
                        `clientId` TEXT NOT NULL,
                        `roadmapClientId` TEXT NOT NULL,
                        `title` TEXT NOT NULL,
                        `sourceUrl` TEXT,
                        `position` INTEGER NOT NULL,
                        `deadline` TEXT NOT NULL,
                        `originalDeadline` TEXT NOT NULL
                    )
                    """.trimIndent(),
                )
                db.execSQL(
                    "CREATE UNIQUE INDEX IF NOT EXISTS `index_roadmap_categories_clientId` ON `roadmap_categories` (`clientId`)",
                )

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `roadmap_nodes` (
                        `id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
                        `clientId` TEXT NOT NULL,
                        `roadmapClientId` TEXT NOT NULL,
                        `categoryClientId` TEXT NOT NULL,
                        `alsoCategoryClientIds` TEXT NOT NULL,
                        `title` TEXT NOT NULL,
                        `sourceUrl` TEXT,
                        `videoCount` INTEGER NOT NULL,
                        `baseHours` REAL NOT NULL,
                        `hardship` REAL NOT NULL,
                        `estimated` INTEGER NOT NULL,
                        `prereqClientIds` TEXT NOT NULL,
                        `position` INTEGER NOT NULL,
                        `startedAt` INTEGER,
                        `doneAt` INTEGER,
                        `doneOn` TEXT
                    )
                    """.trimIndent(),
                )
                db.execSQL(
                    "CREATE UNIQUE INDEX IF NOT EXISTS `index_roadmap_nodes_clientId` ON `roadmap_nodes` (`clientId`)",
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_roadmap_nodes_categoryClientId` ON `roadmap_nodes` (`categoryClientId`)",
                )

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `roadmap_timer_sessions` (
                        `id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
                        `clientId` TEXT NOT NULL,
                        `nodeClientId` TEXT NOT NULL,
                        `startedAt` INTEGER NOT NULL,
                        `endedAt` INTEGER,
                        `autoPaused` INTEGER NOT NULL,
                        `confirmedAt` INTEGER,
                        `promptedAt` INTEGER,
                        `deleted` INTEGER NOT NULL,
                        `dirty` INTEGER NOT NULL
                    )
                    """.trimIndent(),
                )
                db.execSQL(
                    "CREATE UNIQUE INDEX IF NOT EXISTS `index_roadmap_timer_sessions_clientId` ON `roadmap_timer_sessions` (`clientId`)",
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_roadmap_timer_sessions_nodeClientId` ON `roadmap_timer_sessions` (`nodeClientId`)",
                )

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `roadmap_node_actions` (
                        `id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
                        `nodeClientId` TEXT NOT NULL,
                        `action` TEXT NOT NULL,
                        `actedAt` INTEGER NOT NULL,
                        `localDate` TEXT NOT NULL
                    )
                    """.trimIndent(),
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_roadmap_node_actions_nodeClientId` ON `roadmap_node_actions` (`nodeClientId`)",
                )
            }
        }

        /**
         * Money: entries, subscriptions and cards. Local only, so no sync
         * columns -- nothing here is ever pushed or pulled.
         */
        private val MIGRATION_13_14 = object : Migration(13, 14) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `money_entries` (
                        `id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
                        `amountMinor` INTEGER NOT NULL,
                        `income` INTEGER NOT NULL,
                        `category` TEXT NOT NULL,
                        `account` TEXT NOT NULL,
                        `note` TEXT,
                        `localDate` TEXT NOT NULL,
                        `createdAt` INTEGER NOT NULL
                    )
                    """.trimIndent(),
                )
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_money_entries_localDate` ON `money_entries` (`localDate`)")
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `subscriptions` (
                        `id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
                        `name` TEXT NOT NULL,
                        `amountMinor` INTEGER NOT NULL,
                        `interval` TEXT NOT NULL,
                        `startDate` TEXT NOT NULL,
                        `account` TEXT NOT NULL,
                        `endedAt` INTEGER
                    )
                    """.trimIndent(),
                )
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `money_cards` (
                        `id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
                        `name` TEXT NOT NULL,
                        `cashbackPercent` REAL NOT NULL
                    )
                    """.trimIndent(),
                )
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_money_cards_name` ON `money_cards` (`name`)")
            }
        }

        /**
         * Money starts syncing. Each of the three tables gains the four columns
         * the website needs (see Money.kt) and every row already there is given
         * an identity and marked unpushed, so the first sync uploads it.
         *
         * Additive on purpose: columns are added in place and no table is
         * rebuilt or emptied, so nothing already noted can be lost here. The one
         * thing dropped is the unique index on a card's name, which is an index,
         * not data; it has to go because a removed card now stays behind as a
         * tombstone and would otherwise block its own name being used again.
         */
        private val MIGRATION_14_15 = object : Migration(14, 15) {
            override fun migrate(db: SupportSQLiteDatabase) {
                // A v4-style uuid made from SQLite's own random bytes, evaluated per row.
                val uuid = "lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || " +
                    "substr(hex(randomblob(2)), 2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || " +
                    "substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))"
                val nowMillis = "CAST(strftime('%s', 'now') AS INTEGER) * 1000"

                for ((table, updatedAt) in listOf(
                    "money_entries" to "createdAt",
                    "subscriptions" to nowMillis,
                    "money_cards" to nowMillis,
                )) {
                    addColumnIfMissing(db, table, "syncId", "TEXT NOT NULL DEFAULT ''")
                    addColumnIfMissing(db, table, "updatedAt", "INTEGER NOT NULL DEFAULT 0")
                    addColumnIfMissing(db, table, "deletedAt", "INTEGER DEFAULT NULL")
                    addColumnIfMissing(db, table, "dirty", "INTEGER NOT NULL DEFAULT 1")
                    // Only rows that have no identity yet, so running this twice changes nothing.
                    db.execSQL("UPDATE `$table` SET syncId = $uuid, updatedAt = $updatedAt, dirty = 1 WHERE syncId = ''")
                    db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_${table}_syncId` ON `$table` (`syncId`)")
                }

                db.execSQL("DROP INDEX IF EXISTS `index_money_cards_name`")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_money_cards_name` ON `money_cards` (`name`)")
            }
        }

        /**
         * Money starts over, on purpose: asked for on 2026-10-10, a clean slate
         * for budgets, accounts and transfers. Every money row on this phone is
         * deleted (the website's copy is cleared separately, so nothing comes
         * back on the next pull), cards become accounts, and an entry can now
         * be a transfer. Nothing outside Money is touched.
         */
        private val MIGRATION_15_16 = object : Migration(15, 16) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("DELETE FROM `money_entries`")
                db.execSQL("DELETE FROM `subscriptions`")
                db.execSQL("DROP TABLE IF EXISTS `money_cards`")
                addColumnIfMissing(db, "money_entries", "toAccount", "TEXT DEFAULT NULL")
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `money_accounts` (
                        `id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
                        `name` TEXT NOT NULL,
                        `kind` TEXT NOT NULL,
                        `openingMinor` INTEGER NOT NULL,
                        `cashbackPercent` REAL NOT NULL,
                        `syncId` TEXT NOT NULL DEFAULT '',
                        `updatedAt` INTEGER NOT NULL DEFAULT 0,
                        `deletedAt` INTEGER DEFAULT NULL,
                        `dirty` INTEGER NOT NULL DEFAULT 1
                    )
                    """.trimIndent(),
                )
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_money_accounts_name` ON `money_accounts` (`name`)")
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_money_accounts_syncId` ON `money_accounts` (`syncId`)")
            }
        }

        /**
         * The calendar arrives, and money starts over a second time: its rows
         * are deleted here on purpose, at the user's request, as 15 to 16 did.
         * The website's copies were tombstoned separately, so a pull cannot
         * bring them back.
         */
        private val MIGRATION_16_17 = object : Migration(16, 17) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("DELETE FROM `money_entries`")
                db.execSQL("DELETE FROM `subscriptions`")
                db.execSQL("DELETE FROM `money_accounts`")
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `calendar_slots` (
                        `id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
                        `syncId` TEXT NOT NULL,
                        `localDate` TEXT NOT NULL,
                        `hour` INTEGER,
                        `plan` TEXT NOT NULL,
                        `actual` TEXT NOT NULL,
                        `updatedAt` INTEGER NOT NULL,
                        `dirty` INTEGER NOT NULL
                    )
                    """.trimIndent(),
                )
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_calendar_slots_syncId` ON `calendar_slots` (`syncId`)")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_calendar_slots_localDate` ON `calendar_slots` (`localDate`)")
            }
        }

        /** The calendar's one-tap tick. */
        private val MIGRATION_17_18 = object : Migration(17, 18) {
            override fun migrate(db: SupportSQLiteDatabase) {
                addColumnIfMissing(db, "calendar_slots", "done", "INTEGER NOT NULL DEFAULT 0")
            }
        }

        /** The Jar: the goals it saves toward and the limit each closed week ran on. */
        /** Jar goals learn the address of their photo on the server, so the website can show it and a new phone can fetch it. */
        // Habits with a goal: the goal lives on the version, the amount on the day.
        private val MIGRATION_20_21 = object : Migration(20, 21) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE habit_versions ADD COLUMN goalDaily INTEGER DEFAULT NULL")
                db.execSQL("ALTER TABLE habit_versions ADD COLUMN goalUnit TEXT DEFAULT NULL")
                db.execSQL("ALTER TABLE habit_versions ADD COLUMN goalTotal INTEGER DEFAULT NULL")
                db.execSQL("ALTER TABLE habit_versions ADD COLUMN goalBase INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE habit_versions ADD COLUMN goalStartedOn TEXT DEFAULT NULL")
                db.execSQL("ALTER TABLE habit_versions ADD COLUMN goalPlanFrom TEXT DEFAULT NULL")
                db.execSQL("ALTER TABLE habit_versions ADD COLUMN goalDoneOn TEXT DEFAULT NULL")
                db.execSQL("ALTER TABLE habit_completions ADD COLUMN amount INTEGER DEFAULT NULL")
            }
        }

        private val MIGRATION_21_22 = object : Migration(21, 22) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `thought_notes` (
                        `id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
                        `syncId` TEXT NOT NULL,
                        `field` TEXT NOT NULL,
                        `title` TEXT NOT NULL,
                        `body` TEXT NOT NULL,
                        `analysisJson` TEXT,
                        `analyzedBodyHash` TEXT,
                        `createdAt` INTEGER NOT NULL,
                        `updatedAt` INTEGER NOT NULL,
                        `deletedAt` INTEGER,
                        `dirty` INTEGER NOT NULL DEFAULT 1
                    )
                    """.trimIndent(),
                )
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_thought_notes_syncId` ON `thought_notes` (`syncId`)")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_thought_notes_updatedAt` ON `thought_notes` (`updatedAt`)")
            }
        }

        /** A roadmap's levels, for the motto. Null until the next pull asks for every roadmap again. */
        /** Routines & streaks: routines, their lines, and per-day checks. */
        private val MIGRATION_24_25 = object : Migration(24, 25) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS `routines` (`id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, " +
                        "`syncId` TEXT NOT NULL, `name` TEXT NOT NULL, `timeOfDay` TEXT NOT NULL, `remindAt` TEXT, " +
                        "`position` INTEGER NOT NULL, `archivedAt` INTEGER, `createdAt` INTEGER NOT NULL, " +
                        "`updatedAt` INTEGER NOT NULL, `deletedAt` INTEGER, `dirty` INTEGER NOT NULL)",
                )
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_routines_syncId` ON `routines` (`syncId`)")
                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS `routine_items` (`id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, " +
                        "`syncId` TEXT NOT NULL, `routineSyncId` TEXT NOT NULL, `position` INTEGER NOT NULL, " +
                        "`kind` TEXT NOT NULL, `title` TEXT, `habitSyncId` TEXT, `childRoutineSyncId` TEXT, " +
                        "`createdAt` INTEGER NOT NULL, `updatedAt` INTEGER NOT NULL, `deletedAt` INTEGER, `dirty` INTEGER NOT NULL)",
                )
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_routine_items_syncId` ON `routine_items` (`syncId`)")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_routine_items_routineSyncId` ON `routine_items` (`routineSyncId`)")
                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS `routine_checks` (`id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, " +
                        "`syncId` TEXT NOT NULL, `targetSyncId` TEXT NOT NULL, `kind` TEXT NOT NULL, `localDate` TEXT NOT NULL, " +
                        "`createdAt` INTEGER NOT NULL, `updatedAt` INTEGER NOT NULL, `deletedAt` INTEGER, `dirty` INTEGER NOT NULL)",
                )
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_routine_checks_syncId` ON `routine_checks` (`syncId`)")
                db.execSQL(
                    "CREATE UNIQUE INDEX IF NOT EXISTS `index_routine_checks_targetSyncId_localDate` ON `routine_checks` (`targetSyncId`, `localDate`)",
                )
            }
        }

        /** Goals merge: theme fields on roadmaps, and a theme's books, chapters and videos. */
        private val MIGRATION_25_26 = object : Migration(25, 26) {
            override fun migrate(db: SupportSQLiteDatabase) {
                addColumnIfMissing(db, "roadmaps", "themeStatus", "TEXT")
                addColumnIfMissing(db, "roadmaps", "themeColor", "TEXT")
                addColumnIfMissing(db, "roadmaps", "retiredAt", "INTEGER")
                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS `theme_items` (`id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, " +
                        "`clientId` TEXT NOT NULL, `roadmapClientId` TEXT NOT NULL, `kind` TEXT NOT NULL, " +
                        "`parentClientId` TEXT, `title` TEXT NOT NULL, `author` TEXT, `url` TEXT, `minutes` REAL, " +
                        "`week` INTEGER, `levelId` TEXT, `stepClientId` TEXT, `position` INTEGER NOT NULL, `doneOn` TEXT)",
                )
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_theme_items_clientId` ON `theme_items` (`clientId`)")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_theme_items_roadmapClientId` ON `theme_items` (`roadmapClientId`)")
            }
        }

        private val MIGRATION_22_23 = object : Migration(22, 23) {
            override fun migrate(db: SupportSQLiteDatabase) {
                addColumnIfMissing(db, "roadmaps", "levels", "TEXT")
            }
        }

        /** Calendar & Accounts (rework): the card colour on an account. Null is its kind's default. */
        private val MIGRATION_26_27 = object : Migration(26, 27) {
            override fun migrate(db: SupportSQLiteDatabase) {
                addColumnIfMissing(db, "money_accounts", "color", "TEXT DEFAULT NULL")
            }
        }

        /** Lessons photos: the photo, its palette and its local cache on entries. */
        private val MIGRATION_23_24 = object : Migration(23, 24) {
            override fun migrate(db: SupportSQLiteDatabase) {
                addColumnIfMissing(db, "entries", "photoPath", "TEXT")
                addColumnIfMissing(db, "entries", "photoThumbPath", "TEXT")
                addColumnIfMissing(db, "entries", "photoWidth", "INTEGER")
                addColumnIfMissing(db, "entries", "photoHeight", "INTEGER")
                addColumnIfMissing(db, "entries", "photoPalette", "TEXT")
                addColumnIfMissing(db, "entries", "photoUpdatedAt", "INTEGER")
                addColumnIfMissing(db, "entries", "photoLocal", "TEXT")
                addColumnIfMissing(db, "entries", "photoThumbLocal", "TEXT")
                addColumnIfMissing(db, "entries", "photoDirty", "INTEGER NOT NULL DEFAULT 0")
            }
        }

        private val MIGRATION_19_20 = object : Migration(19, 20) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE jar_goals ADD COLUMN photoUrl TEXT")
            }
        }

        private val MIGRATION_18_19 = object : Migration(18, 19) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `jar_goals` (
                        `id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
                        `slot` INTEGER NOT NULL,
                        `name` TEXT NOT NULL,
                        `priceMinor` INTEGER NOT NULL,
                        `link` TEXT,
                        `photoPath` TEXT,
                        `createdAt` INTEGER NOT NULL,
                        `currentPriceMinor` INTEGER,
                        `claimedAt` INTEGER,
                        `claimedPriceMinor` INTEGER,
                        `retiredAt` INTEGER,
                        `syncId` TEXT NOT NULL,
                        `updatedAt` INTEGER NOT NULL,
                        `deletedAt` INTEGER,
                        `dirty` INTEGER NOT NULL DEFAULT 1
                    )
                    """.trimIndent(),
                )
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_jar_goals_syncId` ON `jar_goals` (`syncId`)")
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `jar_weeks` (
                        `id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
                        `weekStart` TEXT NOT NULL,
                        `limitMinor` INTEGER NOT NULL,
                        `syncId` TEXT NOT NULL,
                        `updatedAt` INTEGER NOT NULL,
                        `dirty` INTEGER NOT NULL DEFAULT 1
                    )
                    """.trimIndent(),
                )
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_jar_weeks_weekStart` ON `jar_weeks` (`weekStart`)")
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_jar_weeks_syncId` ON `jar_weeks` (`syncId`)")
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
                ).addMigrations(MIGRATION_1_2, MIGRATION_2_3, MIGRATION_3_4, MIGRATION_4_5, MIGRATION_5_6, MIGRATION_6_7, MIGRATION_7_8, MIGRATION_8_9, MIGRATION_9_10, MIGRATION_10_11, MIGRATION_11_12, MIGRATION_12_13, MIGRATION_13_14, MIGRATION_14_15, MIGRATION_15_16, MIGRATION_16_17, MIGRATION_17_18, MIGRATION_18_19, MIGRATION_19_20, MIGRATION_20_21, MIGRATION_21_22, MIGRATION_22_23, MIGRATION_23_24, MIGRATION_24_25, MIGRATION_25_26, MIGRATION_26_27).build().also { instance = it }
            }
    }
}

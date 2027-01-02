package com.mesbesn.anchor.data

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Every installed version must have a way up to the current one.
 *
 * A missing step is not caught anywhere else: the build is green, a fresh
 * install is fine, and the first phone that was on the version before the
 * gap crashes on launch (or, with a destructive fallback, loses its data).
 * Several sessions add migrations in parallel with fixed numbers, so a gap or
 * a migration written but never registered is exactly the merge mistake to
 * expect.
 *
 * Like [PileIsolationTest] this reads the source: Room's @Database version is
 * not retained at runtime, and running the migrations needs an instrumented
 * test. The exported schema for the current version must exist too, or Room
 * cannot check the next migration against it.
 */
class MigrationChainTest {

    private fun source(path: String): File =
        File(path).takeIf { it.exists() } ?: File("app/$path")

    private val dataDir = source("src/main/java/com/mesbesn/anchor/data")
    private val database: String by lazy { File(dataDir, "AnchorDatabase.kt").readText() }

    private val version: Int by lazy {
        Regex("""^\s*version\s*=\s*(\d+)\s*,""", RegexOption.MULTILINE).find(database)!!.groupValues[1].toInt()
    }

    /** Every `val MIGRATION_a_b = object : Migration(a, b)` under data/, by name. */
    private val defined: Map<String, Pair<Int, Int>> by lazy {
        val pattern = Regex("""val\s+(MIGRATION_\w+)\s*(?::\s*Migration\s*)?=\s*object\s*:\s*Migration\(\s*(\d+)\s*,\s*(\d+)\s*\)""")
        dataDir.walk().filter { it.extension == "kt" }
            .flatMap { pattern.findAll(it.readText()) }
            .associate { it.groupValues[1] to (it.groupValues[2].toInt() to it.groupValues[3].toInt()) }
    }

    private val registered: List<String> by lazy {
        val call = Regex("""addMigrations\(([^)]*)\)""").find(database)!!.groupValues[1]
        call.split(',').map { it.trim() }.filter { it.isNotEmpty() }
    }

    @Test
    fun everyStepFromOneToTheCurrentVersionHasAMigration() {
        val steps = defined.values.toSet()
        val missing = (1 until version).filter { (it to it + 1) !in steps }
        assertTrue("no migration for ${missing.joinToString { "$it->${it + 1}" }} (version = $version)", missing.isEmpty())
    }

    @Test
    fun eachMigrationIsOneStepNamedForItsNumbers() {
        for ((name, step) in defined) {
            assertEquals("$name migrates ${step.first}->${step.second}", "MIGRATION_${step.first}_${step.second}", name)
            assertEquals("$name skips versions", step.first + 1, step.second)
        }
        val ends = defined.values.map { it.second }
        assertEquals("two migrations to the same version", ends.size, ends.toSet().size)
    }

    @Test
    fun everyMigrationIsRegisteredAndNoneGoesPastTheVersion() {
        val unregistered = defined.keys - registered.toSet()
        assertTrue("defined but not in addMigrations: $unregistered", unregistered.isEmpty())
        val unknown = registered.toSet() - defined.keys
        assertTrue("in addMigrations but not defined: $unknown", unknown.isEmpty())
        val top = defined.values.maxOf { it.second }
        assertEquals("version must be the highest migration's target", top, version)
    }

    @Test
    fun theCurrentSchemaIsExported() {
        val schema = source("schemas/com.mesbesn.anchor.data.AnchorDatabase/$version.json")
        assertTrue("app/schemas has no $version.json: build once to export it", schema.exists())
        assertTrue(
            "$version.json is not the schema of version $version",
            Regex(""""version"\s*:\s*$version\b""").containsMatchIn(schema.readText()),
        )
    }
}

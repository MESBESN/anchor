package com.mesbesn.anchor.money

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import androidx.room.withTransaction
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.data.JarGoal
import com.mesbesn.anchor.data.JarWeekLimit
import com.mesbesn.anchor.settings.AppSettings
import java.io.File
import java.time.LocalDate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext

/**
 * The Jar as the phone holds it: three goals with their photos, the shelf of
 * the ones claimed, and the limit each closed week ran on.
 *
 * The balance itself is never stored. It is read from the entries, the weeks
 * and the claims every time (see jarState), so it cannot drift from them.
 */
class JarRepository private constructor(private val context: Context) {

    private val db = AnchorDatabase.get(context)
    private val dao = db.dao()
    private val settings = AppSettings(context)

    val goals: Flow<List<JarGoal>> = dao.liveJarGoals()
    val claimed: Flow<List<JarGoal>> = dao.claimedJarGoals()
    val weekLimits: Flow<List<JarWeekLimit>> = dao.jarWeekLimits()
    val start: Flow<String?> = settings.jarStart

    /**
     * Adds a goal to [slot], or rewrites [existing]. A new [photo] is copied
     * into the app's own storage, shrunk, and replaces the old file; null
     * keeps the photo it had. The first goal ever saved starts the Jar.
     */
    suspend fun saveGoal(existing: JarGoal?, slot: Int, name: String, priceMinor: Long, link: String?, photo: Uri?) {
        val now = System.currentTimeMillis()
        val base = existing ?: JarGoal(slot = slot, name = "", priceMinor = 0, link = null, photoPath = null, createdAt = now)
        val photoPath = photo?.let { copyPhoto(it, base.syncId, now) } ?: base.photoPath
        if (photo != null && existing?.photoPath != null && existing.photoPath != photoPath) File(existing.photoPath).delete()
        dao.upsert(
            base.copy(
                slot = slot,
                name = name.trim(),
                priceMinor = priceMinor,
                // A new typed price is the price again, until a shop says otherwise.
                currentPriceMinor = if (existing != null && existing.priceMinor != priceMinor) null else base.currentPriceMinor,
                link = link?.trim()?.ifBlank { null },
                photoPath = photoPath,
                // A new photo has to go up again before the website can show it.
                photoUrl = if (photo != null) null else base.photoUrl,
                updatedAt = now,
                dirty = true,
            ),
        )
        settings.startJarIfNeeded(LocalDate.now().toString())
    }

    /** Takes the goal's price out of the Jar, today. Its margin stays in. */
    suspend fun claim(goal: JarGoal) {
        dao.claimJarGoal(goal.id, goal.price, System.currentTimeMillis())
    }

    suspend fun unclaim(id: Long) = dao.unclaimJarGoal(id, System.currentTimeMillis())

    /** Clears the path for three new goals. The Jar keeps its money; claimed goals keep their place on the shelf. */
    suspend fun resetGoals() = dao.retireJarGoals(System.currentTimeMillis())

    suspend fun deleteGoal(goal: JarGoal) {
        dao.deleteJarGoal(goal.id, System.currentTimeMillis())
    }

    /**
     * Writes down the limit of every week that has closed since the Jar began
     * and has none yet, as the budget stands now. Called whenever the Jar is
     * looked at; a week missed while the phone was off is written the next
     * time, with the budget of that moment.
     */
    suspend fun settleWeeks(today: LocalDate = LocalDate.now()) {
        val start = settings.jarStart.first()?.let(LocalDate::parse) ?: return
        val known = dao.jarWeekStarts().toSet()
        val missing = closedWeeks(start, today).filter { it.toString() !in known }
        if (missing.isEmpty()) return
        val weekly = settings.weeklyBudgetNow()
        val monthly = settings.monthlyBudgetNow()
        val entries = dao.moneyEntriesBetween(missing.first().withDayOfMonth(1).toString(), today.toString())
        db.withTransaction {
            missing.forEach { week ->
                dao.insertJarWeek(JarWeekLimit(weekStart = week.toString(), limitMinor = weekLimit(entries, weekly, monthly, week)))
            }
        }
    }

    /**
     * The picked or captured image as a JPEG in files/jar, at most 1280 px on
     * its long side: a photo is for recognising the thing, and a 12-megapixel
     * one would be most of the app's storage by the third goal.
     */
    private suspend fun copyPhoto(uri: Uri, syncId: String, at: Long): String? = withContext(Dispatchers.IO) {
        runCatching {
            val bitmap = decode(uri) ?: return@runCatching null
            val dir = File(context.filesDir, "jar").apply { mkdirs() }
            val file = File(dir, "$syncId-$at.jpg")
            file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.JPEG, 88, it) }
            file.absolutePath
        }.getOrNull()
    }

    private fun decode(uri: Uri): Bitmap? {
        val max = 1280
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            // Reads EXIF orientation, so a portrait photo stays portrait.
            ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri)) { decoder, info, _ ->
                val long = maxOf(info.size.width, info.size.height)
                if (long > max) {
                    val scale = max.toFloat() / long
                    decoder.setTargetSize((info.size.width * scale).toInt(), (info.size.height * scale).toInt())
                }
                decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            }
        } else {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
            var sample = 1
            while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= max) sample *= 2
            context.contentResolver.openInputStream(uri)?.use {
                BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
            }
        }
    }

    companion object {
        @Volatile
        private var instance: JarRepository? = null

        fun get(context: Context): JarRepository =
            instance ?: synchronized(this) {
                instance ?: JarRepository(context.applicationContext).also { instance = it }
            }
    }
}

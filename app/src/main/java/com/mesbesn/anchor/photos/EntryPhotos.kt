package com.mesbesn.anchor.photos

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.util.Log
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.data.Entry
import com.mesbesn.anchor.sync.SyncApi
import java.io.File
import java.time.Instant
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

/**
 * Lesson photos on the phone.
 *
 * A picked photo is resized here (long edge 1600 px and a 400 px thumbnail,
 * WebP ~80%), its palette read from a tiny copy, and both files kept in
 * filesDir/entry_photos -- which doubles as the disk cache for photos that
 * arrive from the website. Coil draws from those files; the review
 * notification decodes the thumbnail. Sync uploads what was picked here
 * ([upload]) and downloads what is missing ([cache]); the newer photo wins by
 * photoUpdatedAt on both sides.
 */
class EntryPhotos(private val context: Context) {
    private val dao = AnchorDatabase.get(context).dao()
    private val dir get() = File(context.filesDir, "entry_photos").apply { mkdirs() }

    /** Attach a photo picked from the gallery. False if it could not be read. */
    suspend fun attach(entryId: Long, uri: Uri): Boolean = withContext(Dispatchers.IO) {
        val result = runCatching {
            val entry = dao.entry(entryId) ?: return@runCatching false
            val full = decode(uri, FULL_EDGE) ?: return@runCatching false
            val thumb = scale(full, THUMB_EDGE)
            val tiny = scale(full, 64)
            val pixels = IntArray(tiny.width * tiny.height)
            tiny.getPixels(pixels, 0, tiny.width, 0, 0, tiny.width, tiny.height)
            val palette = PhotoPalette.toJson(PhotoPalette.extract(pixels))

            val at = System.currentTimeMillis()
            val fullFile = File(dir, "${entry.id}-$at-full.webp")
            val thumbFile = File(dir, "${entry.id}-$at-thumb.webp")
            fullFile.outputStream().use { full.compress(webp(), 80, it) }
            thumbFile.outputStream().use { thumb.compress(webp(), 75, it) }
            dao.setLocalPhoto(entry.id, fullFile.absolutePath, thumbFile.absolutePath, palette, full.width, full.height, at)
            forget(entry)
            true
        }
        result.onFailure { Log.w(TAG, "attach failed", it) }
        result.getOrDefault(false)
    }

    /** Sends photos picked here to the server. Entries must be pushed first. */
    suspend fun upload(api: SyncApi) {
        for (entry in dao.entriesWithDirtyPhoto()) {
            val syncId = entry.syncId ?: continue
            val full = entry.photoLocal?.let(::File)?.takeIf { it.exists() } ?: continue
            val thumb = entry.photoThumbLocal?.let(::File)?.takeIf { it.exists() } ?: continue
            val at = entry.photoUpdatedAt ?: System.currentTimeMillis()
            val response = runCatching {
                api.uploadEntryPhoto(
                    clientId = syncId,
                    full = full,
                    thumb = thumb,
                    palette = entry.photoPalette ?: "[]",
                    width = entry.photoWidth,
                    height = entry.photoHeight,
                    updatedAt = Instant.ofEpochMilli(at).toString(),
                )
            }.onFailure { Log.w(TAG, "upload failed", it) }.getOrNull() ?: continue
            val photo = response.optJSONObject("photo") ?: continue
            if (response.optBoolean("applied", true)) {
                val path = photo.optString("path").takeIf { it.isNotBlank() } ?: continue
                val thumbPath = photo.optString("thumbPath").takeIf { it.isNotBlank() } ?: continue
                dao.markPhotoUploaded(entry.id, path, thumbPath, at)
            } else {
                // Another device attached a newer photo first; take that one.
                applyRemote(entry, photo, prefix = "")
            }
        }
    }

    /** Downloads photos the website attached that are not on this phone yet. */
    suspend fun cache(api: SyncApi) {
        for (entry in dao.entriesMissingPhotoCache()) {
            val path = entry.photoPath ?: continue
            val thumbPath = entry.photoThumbPath ?: continue
            val stamp = System.currentTimeMillis()
            val thumbFile = File(dir, "${entry.id}-$stamp-thumb.${ext(thumbPath)}")
            val fullFile = File(dir, "${entry.id}-$stamp-full.${ext(path)}")
            if (!api.downloadEntryPhoto(thumbPath, thumbFile)) continue
            if (!api.downloadEntryPhoto(path, fullFile)) {
                thumbFile.delete()
                continue
            }
            dao.setPhotoCache(entry.id, path, fullFile.absolutePath, thumbFile.absolutePath)
        }
    }

    /**
     * Applies the photo fields of a pulled entry row (snake_case, from the
     * server) when they are newer than what this phone holds.
     */
    suspend fun applyPulled(entry: Entry, row: JSONObject) = applyRemote(entry, row, prefix = "photo_")

    private suspend fun applyRemote(entry: Entry, obj: JSONObject, prefix: String) {
        fun str(key: String) = obj.optString(key).takeIf { !obj.isNull(key) && it.isNotBlank() }
        val camel = prefix.isEmpty()
        val path = str(if (camel) "path" else "photo_path") ?: return
        val thumbPath = str(if (camel) "thumbPath" else "photo_thumb_path") ?: return
        val at = str(if (camel) "updatedAt" else "photo_updated_at")
            ?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() ?: parseLoose(it) } ?: return
        if (path == entry.photoPath) return
        if ((entry.photoUpdatedAt ?: 0L) > at && entry.photoDirty) return
        val width = (if (camel) obj.optInt("width") else obj.optInt("photo_width")).takeIf { it > 0 }
        val height = (if (camel) obj.optInt("height") else obj.optInt("photo_height")).takeIf { it > 0 }
        val palette = str(if (camel) "palette" else "photo_palette")
        dao.setRemotePhoto(entry.id, path, thumbPath, palette, width, height, at)
        forget(entry)
    }

    private fun parseLoose(text: String): Long? =
        runCatching { java.time.OffsetDateTime.parse(text.replace(" ", "T")).toInstant().toEpochMilli() }.getOrNull()

    /** Old local files of an entry whose photo just changed. */
    private fun forget(old: Entry) {
        listOfNotNull(old.photoLocal, old.photoThumbLocal).forEach { runCatching { File(it).delete() } }
    }

    private fun ext(path: String) = path.substringAfterLast('.', "webp").take(4)

    private fun decode(uri: Uri, max: Int): Bitmap? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            // ImageDecoder honours EXIF orientation, so portraits stay portrait.
            ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri)) { decoder, info, _ ->
                val long = maxOf(info.size.width, info.size.height)
                if (long > max) {
                    val s = max.toFloat() / long
                    decoder.setTargetSize((info.size.width * s).toInt().coerceAtLeast(1), (info.size.height * s).toInt().coerceAtLeast(1))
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
            }?.let { scale(it, max) }
        }

    private fun scale(src: Bitmap, max: Int): Bitmap {
        val long = maxOf(src.width, src.height)
        if (long <= max) return src
        val s = max.toFloat() / long
        return Bitmap.createScaledBitmap(src, (src.width * s).toInt().coerceAtLeast(1), (src.height * s).toInt().coerceAtLeast(1), true)
    }

    @Suppress("DEPRECATION")
    private fun webp(): Bitmap.CompressFormat =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) Bitmap.CompressFormat.WEBP_LOSSY else Bitmap.CompressFormat.WEBP

    companion object {
        private const val TAG = "EntryPhotos"
        const val FULL_EDGE = 1600
        const val THUMB_EDGE = 400

        /** The cached thumbnail, for notifications. Null when there is none on disk. */
        fun thumbnail(entry: Entry?): Bitmap? {
            val path = entry?.photoThumbLocal ?: entry?.photoLocal ?: return null
            return runCatching { BitmapFactory.decodeFile(path) }.getOrNull()
        }
    }
}

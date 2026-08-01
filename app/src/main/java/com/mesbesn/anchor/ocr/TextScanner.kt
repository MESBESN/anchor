package com.mesbesn.anchor.ocr

import android.content.Context
import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.io.File
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.suspendCancellableCoroutine

/**
 * Wraps ML Kit's bundled (in-APK) Latin text recognizer. Bundled, not the
 * Play-Services-backed "unbundled" variant, so the model ships with the app
 * and recognition never makes a network call — matching Anchor's offline
 * design. Reads best on clear print/block handwriting; true cursive is a
 * known weak spot with no good on-device alternative.
 */
object TextScanner {

    suspend fun recognize(context: Context, imageUri: Uri): String {
        val image = InputImage.fromFilePath(context, imageUri)
        val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
        return suspendCancellableCoroutine { cont ->
            recognizer.process(image)
                .addOnSuccessListener { result -> cont.resume(result.text) }
                .addOnFailureListener { e -> cont.resumeWithException(e) }
        }
    }

    /** A fresh content:// URI (via FileProvider) for a camera capture to write into. */
    fun newCaptureUri(context: Context): Uri {
        val dir = File(context.cacheDir, "scans").apply { mkdirs() }
        val file = File(dir, "scan_${System.currentTimeMillis()}.jpg")
        return androidx.core.content.FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            file,
        )
    }
}

package com.mesbesn.anchor.scan

import android.content.Context
import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

/**
 * Turns a photograph of a page into text, entirely on the device.
 *
 * This is deliberately the only part of scanning that knows *how* the reading
 * happens. If on-device recognition turns out to be too weak for a particular
 * handwriting, only this file changes.
 */
object PageReader {

    private val recognizer by lazy {
        TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
    }

    /** Recognised text, or null if the image could not be read at all. */
    suspend fun read(context: Context, uri: Uri): String? {
        val image = try {
            InputImage.fromFilePath(context, uri)
        } catch (_: Exception) {
            return null
        }
        return suspendCancellableCoroutine { continuation ->
            recognizer.process(image)
                .addOnSuccessListener { continuation.resume(it.text) }
                .addOnFailureListener { continuation.resume(null) }
        }
    }
}

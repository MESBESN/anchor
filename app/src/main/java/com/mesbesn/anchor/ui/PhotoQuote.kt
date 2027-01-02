package com.mesbesn.anchor.ui

import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.mesbesn.anchor.data.Entry
import com.mesbesn.anchor.photos.PhotoPalette
import java.io.File

/** The colours a quote is drawn in over its photo; see [PhotoPalette.theme]. */
data class PhotoColors(val card: Color, val text: Color, val subtle: Color, val accent: Color, val onAccent: Color)

fun photoColors(entry: Entry): PhotoColors {
    val t = PhotoPalette.theme(PhotoPalette.read(entry.photoPalette))
    fun c(hex: String) = Color(PhotoPalette.argb(hex))
    return PhotoColors(c(t.card), c(t.text), c(t.subtle), c(t.accent), c(t.onAccent))
}

/** The photo on this phone, or null while it has not been cached yet. */
private fun Entry.fullFile(): File? = (photoLocal ?: photoThumbLocal)?.let(::File)?.takeIf { it.exists() }
private fun Entry.thumbFile(): File? = (photoThumbLocal ?: photoLocal)?.let(::File)?.takeIf { it.exists() }

fun Entry.hasCachedPhoto(): Boolean = fullFile() != null

/** A gallery picker for one image. Returns the function that opens it. */
@Composable
fun rememberPhotoPicker(onPicked: (Uri) -> Unit): () -> Unit {
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) onPicked(uri)
    }
    return { launcher.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }
}

/** The small square in a list row. Nothing when the entry has no cached photo. */
@Composable
fun PhotoThumb(entry: Entry, modifier: Modifier = Modifier) {
    val file = entry.thumbFile() ?: return
    AsyncImage(
        model = ImageRequest.Builder(LocalContext.current).data(file).crossfade(250).build(),
        contentDescription = null,
        contentScale = ContentScale.Crop,
        modifier = modifier.size(48.dp).clip(RoundedCornerShape(10.dp)),
    )
}

/**
 * A quote laid over a blurred copy of its photo, in the photo's colours. The
 * panel's contrast is guaranteed by [PhotoPalette.theme] whatever shows
 * through; on phones older than Android 12 (no blur) the photo simply shows
 * softly behind the panel. Fades in, unless animations are off.
 */
@Composable
fun PhotoQuote(entry: Entry, modifier: Modifier = Modifier, content: @Composable ColumnScope.(PhotoColors) -> Unit) {
    val file = entry.fullFile()
    if (file == null) {
        Column(modifier) { content(PhotoColors(MaterialTheme.colorScheme.background, MaterialTheme.colorScheme.onBackground, MaterialTheme.colorScheme.onSurfaceVariant, MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.onPrimary)) }
        return
    }
    val colors = remember(entry.photoPalette) { photoColors(entry) }
    val still = reducedMotion()
    var shown by remember(file) { mutableStateOf(still) }
    LaunchedEffect(file) { shown = true }
    val alpha by animateFloatAsState(if (shown) 1f else 0f, tween(if (still) 0 else 450), label = "photo-fade")
    val context = LocalContext.current
    val request = remember(file) { ImageRequest.Builder(context).data(file).build() }

    Box(
        modifier
            .fillMaxWidth()
            .graphicsLayer { this.alpha = alpha; translationY = (1f - alpha) * 12f }
            .clip(RoundedCornerShape(20.dp))
            .background(colors.card),
    ) {
        AsyncImage(
            model = request,
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier
                .matchParentSize()
                .then(if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) Modifier.blur(32.dp) else Modifier)
                .graphicsLayer { scaleX = 1.2f; scaleY = 1.2f },
        )
        Column(Modifier.padding(14.dp)) {
            AsyncImage(
                model = request,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 260.dp)
                    .clip(RoundedCornerShape(14.dp)),
            )
            Spacer(Modifier.height(14.dp))
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(colors.card.copy(alpha = PhotoPalette.PANEL_ALPHA.toFloat()))
                    .padding(horizontal = 18.dp, vertical = 16.dp),
            ) { content(colors) }
        }
    }
}

/**
 * Asks for a lesson's photo. "Not now" only hides it until the lesson comes
 * up again: Review asks every time until it has one.
 */
@Composable
fun PhotoAskCard(
    onPick: () -> Unit,
    modifier: Modifier = Modifier,
    title: String = "This lesson has no photo yet",
    body: String = "Pick one that brings the moment back — a Pinterest save or one of your own.",
) {
    var hidden by remember { mutableStateOf(false) }
    if (hidden) return
    AnchorCard(modifier.fillMaxWidth()) {
        Text(title, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurface)
        Spacer(Modifier.height(4.dp))
        Text(body, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(8.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = onPick) { Text("Choose a photo") }
            Spacer(Modifier.width(4.dp))
            TextButton(onClick = { hidden = true }) {
                Text("Not now", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

package com.mesbesn.anchor.ui.screens

import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DocumentScanner
import com.mesbesn.anchor.ui.AnchorField
import com.mesbesn.anchor.ui.Buzz
import com.mesbesn.anchor.ui.LipButton
import com.mesbesn.anchor.ui.ScreenHeader
import com.mesbesn.anchor.ui.theme.QuoteStyleSmall
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DocumentScanner
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mesbesn.anchor.ocr.PageParser
import com.mesbesn.anchor.ocr.ParsedPage
import com.mesbesn.anchor.ocr.TextScanner
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.theme.Gold
import kotlinx.coroutines.launch

/**
 * The guided template. Lesson and quote are required because those are what
 * come back to you; the context fields are there only if you want them.
 */
@Composable
fun AddScreen(
    onSave: (lesson: String, quote: String, author: String?, happened: String?, felt: String?, photo: Uri?) -> Unit,
    onCancel: () -> Unit,
) {
    var lesson by remember { mutableStateOf("") }
    var quote by remember { mutableStateOf("") }
    var author by remember { mutableStateOf("") }
    var happened by remember { mutableStateOf("") }
    var felt by remember { mutableStateOf("") }

    val canSave = lesson.isNotBlank() && quote.isNotBlank()

    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var scanning by remember { mutableStateOf(false) }
    var scannedText by remember { mutableStateOf<String?>(null) }
    var scannedPage by remember { mutableStateOf<ParsedPage?>(null) }
    var scanFailed by remember { mutableStateOf(false) }
    var showScanChooser by remember { mutableStateOf(false) }
    var pendingCaptureUri by remember { mutableStateOf<Uri?>(null) }
    // The lesson's photo: skippable, but keeping without one asks first, and
    // Review keeps asking until it has one.
    var photo by remember { mutableStateOf<Uri?>(null) }
    var askPhoto by remember { mutableStateOf(false) }
    val pickPhoto = com.mesbesn.anchor.ui.rememberPhotoPicker { photo = it }
    fun save() = onSave(
        lesson,
        quote,
        author.ifBlank { null },
        happened.ifBlank { null },
        felt.ifBlank { null },
        photo,
    )

    fun runScan(uri: Uri) {
        scanning = true
        scope.launch {
            val text = try {
                TextScanner.recognize(context, uri).takeIf { it.isNotBlank() }
            } catch (e: Exception) {
                null
            }
            scanning = false
            when {
                text == null -> scanFailed = true
                else -> {
                    // A labelled page can be split straight into the fields.
                    // Anything else keeps the old behaviour of handing you the
                    // whole block to place yourself.
                    val page = PageParser.parse(text)
                    if (page.foundNoLabels) scannedText = text else scannedPage = page
                }
            }
        }
    }

    val pickImage = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia(),
    ) { uri -> if (uri != null) runScan(uri) }

    val takePhoto = rememberLauncherForActivityResult(
        ActivityResultContracts.TakePicture(),
    ) { success -> if (success) pendingCaptureUri?.let(::runScan) }

    val requestCamera = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) {
            val uri = TextScanner.newCaptureUri(context)
            pendingCaptureUri = uri
            takePhoto.launch(uri)
        }
    }

    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp)
            .navigationBarsPadding(),
    ) {
        ScreenHeader(
            title = "A new lesson",
            subtitle = "Write what you learned, and the quote that holds it.",
            onBack = onCancel,
            backIcon = Icons.Rounded.Close,
            backLabel = "Cancel",
            modifier = Modifier.padding(top = 8.dp),
        )

        Spacer(Modifier.height(16.dp))

        LipButton(
            if (scanning) "Reading…" else "Scan handwriting",
            onClick = { showScanChooser = true },
            loading = scanning,
            icon = Icons.Rounded.DocumentScanner,
            secondary = true,
        )

        Spacer(Modifier.height(28.dp))

        Field(
            label = "The lesson",
            required = true,
            value = lesson,
            onValueChange = { lesson = it },
            placeholder = "What do you never want to forget?",
            minLines = 3,
        )
        Spacer(Modifier.height(20.dp))
        Field(
            label = "The quote",
            required = true,
            value = quote,
            onValueChange = { quote = it },
            placeholder = "The words that capture it",
            minLines = 3,
            serif = true,
        )
        Spacer(Modifier.height(20.dp))
        Field(
            label = "Who said it",
            value = author,
            onValueChange = { author = it },
            placeholder = "Optional",
            minLines = 1,
        )
        Spacer(Modifier.height(20.dp))
        Field(
            label = "What happened",
            value = happened,
            onValueChange = { happened = it },
            placeholder = "Optional",
            minLines = 2,
        )
        Spacer(Modifier.height(20.dp))
        Field(
            label = "What you felt",
            value = felt,
            onValueChange = { felt = it },
            placeholder = "Optional",
            minLines = 2,
        )

        Spacer(Modifier.height(24.dp))
        SectionLabel("A photo for it")
        Spacer(Modifier.height(8.dp))
        photo?.let {
            coil.compose.AsyncImage(
                model = it,
                contentDescription = null,
                contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 220.dp)
                    .clip(androidx.compose.foundation.shape.RoundedCornerShape(14.dp)),
            )
            Spacer(Modifier.height(8.dp))
        }
        LipButton(
            if (photo == null) "Choose a photo" else "Choose another",
            onClick = pickPhoto,
            secondary = true,
        )
        Spacer(Modifier.height(6.dp))
        Text(
            "A Pinterest save or one of your own. The quote will sit on it, in its colours.",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        Spacer(Modifier.height(32.dp))

        LipButton(
            "Keep this",
            onClick = { if (photo == null) askPhoto = true else save() },
            enabled = canSave,
            buzz = Buzz.Confirm,
            modifier = Modifier.fillMaxWidth(),
        )

        Spacer(Modifier.height(12.dp))
        Text(
            "Entries cannot be edited or deleted, the same way the past cannot.",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(32.dp))
    }

    if (askPhoto) {
        AlertDialog(
            onDismissRequest = { askPhoto = false },
            title = { Text("Add a photo?") },
            text = {
                Text(
                    "The quote sits on its photo when it comes back. You can skip it — Review will ask again.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    askPhoto = false
                    pickPhoto()
                }) { Text("Choose a photo") }
            },
            dismissButton = {
                TextButton(onClick = {
                    askPhoto = false
                    save()
                }) { Text("Keep without") }
            },
        )
    }

    if (showScanChooser) {
        AlertDialog(
            onDismissRequest = { showScanChooser = false },
            title = { Text("Scan handwriting") },
            text = {
                Text(
                    "Reads best on clear print. Extracted text stays on this device.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    showScanChooser = false
                    requestCamera.launch(android.Manifest.permission.CAMERA)
                }) { Text("Take a photo") }
            },
            dismissButton = {
                TextButton(onClick = {
                    showScanChooser = false
                    pickImage.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                }) { Text("Choose from gallery") }
            },
        )
    }

    scannedPage?.let { page ->
        AlertDialog(
            onDismissRequest = { scannedPage = null },
            title = { Text("Read your page") },
            text = {
                Box(Modifier.heightIn(max = 280.dp).verticalScroll(rememberScrollState())) {
                    Column {
                        Text(
                            "Found " + page.filled.joinToString(", ") + ".",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        Spacer(Modifier.height(12.dp))
                        listOf(
                            "Quote" to page.quote,
                            "Author" to page.author,
                            "Lesson" to page.lesson,
                            "What happened" to page.happened,
                            "What you felt" to page.felt,
                            "Left over" to page.leftovers,
                        ).forEach { (label, value) ->
                            if (value.isNotBlank()) {
                                Text(
                                    label.uppercase(),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = Gold,
                                )
                                Text(value, style = MaterialTheme.typography.bodyMedium)
                                Spacer(Modifier.height(10.dp))
                            }
                        }
                        Spacer(Modifier.height(4.dp))
                        Text(
                            "Check every word. Entries cannot be edited once kept.",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    // Fill what is empty, append to what is not, so a second
                    // page never silently overwrites the first.
                    fun merge(current: String, scanned: String) = when {
                        scanned.isBlank() -> current
                        current.isBlank() -> scanned
                        else -> current + "\n" + scanned
                    }
                    quote = merge(quote, page.quote)
                    author = merge(author, page.author)
                    lesson = merge(lesson, page.lesson)
                    happened = merge(happened, page.happened)
                    felt = merge(felt, page.felt)
                    scannedPage = null
                }) { Text("Fill the fields") }
            },
            dismissButton = {
                TextButton(onClick = { scannedPage = null }) { Text("Discard") }
            },
        )
    }

    scannedText?.let { text ->
        AlertDialog(
            onDismissRequest = { scannedText = null },
            title = { Text("Here's what it read") },
            text = {
                Box(Modifier.heightIn(max = 240.dp).verticalScroll(rememberScrollState())) {
                    Text(text, style = MaterialTheme.typography.bodyMedium)
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    lesson = if (lesson.isBlank()) text else "$lesson\n$text"
                    scannedText = null
                }) { Text("Into the lesson") }
            },
            dismissButton = {
                Row {
                    TextButton(onClick = {
                        quote = if (quote.isBlank()) text else "$quote\n$text"
                        scannedText = null
                    }) { Text("Into the quote") }
                    TextButton(onClick = { scannedText = null }) { Text("Discard") }
                }
            },
        )
    }

    if (scanFailed) {
        AlertDialog(
            onDismissRequest = { scanFailed = false },
            title = { Text("Couldn't read that") },
            text = { Text("No text was found in the photo. Try again with better light or a straighter angle.") },
            confirmButton = {
                TextButton(onClick = { scanFailed = false }) { Text("OK") }
            },
        )
    }
}

@Composable
private fun Field(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    minLines: Int,
    required: Boolean = false,
    serif: Boolean = false,
) {
    Column {
        Row(verticalAlignment = Alignment.CenterVertically) {
            SectionLabel(label)
            if (required) {
                Text(
                    "  •  required",
                    style = MaterialTheme.typography.labelSmall,
                    color = Gold,
                )
            }
        }
        Spacer(Modifier.height(8.dp))
        AnchorField(
            value,
            onValueChange,
            placeholder = placeholder,
            lines = minLines,
            textStyle = if (serif) QuoteStyleSmall else MaterialTheme.typography.bodyLarge,
        )
    }
}

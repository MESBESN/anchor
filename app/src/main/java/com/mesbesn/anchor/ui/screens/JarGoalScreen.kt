package com.mesbesn.anchor.ui.screens

import android.Manifest
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.AddPhotoAlternate
import androidx.compose.material.icons.rounded.PhotoCamera
import androidx.compose.material.icons.rounded.PhotoLibrary
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.mesbesn.anchor.data.JarGoal
import com.mesbesn.anchor.money.formatMoney
import com.mesbesn.anchor.money.minorToInput
import com.mesbesn.anchor.money.parseMinor
import com.mesbesn.anchor.money.slotMargin
import com.mesbesn.anchor.ocr.TextScanner
import com.mesbesn.anchor.ui.AnchorCard
import com.mesbesn.anchor.ui.LipButton
import com.mesbesn.anchor.ui.ScreenHeader
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.theme.Gold
import com.mesbesn.anchor.ui.theme.GoldLip
import java.io.File

/**
 * Adding a goal to [slot], or changing [editing]. You fill in everything:
 * the photo (camera or gallery), the name, the price and the shop's link.
 * The margin is the slot's and is shown, not asked.
 */
@Composable
fun JarGoalScreen(
    slot: Int,
    editing: JarGoal?,
    /** The price the goals before this slot add up to, margins included: where this one's threshold starts. */
    stackedBefore: Long,
    onSave: (name: String, priceMinor: Long, link: String?, photo: Uri?) -> Unit,
    onRemove: (() -> Unit)?,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    var name by rememberSaveable { mutableStateOf(editing?.name ?: "") }
    var priceText by rememberSaveable { mutableStateOf(editing?.priceMinor?.let(::minorToInput) ?: "") }
    var link by rememberSaveable { mutableStateOf(editing?.link ?: "") }
    var photo by rememberSaveable { mutableStateOf<Uri?>(null) }
    var pendingCapture by rememberSaveable { mutableStateOf<Uri?>(null) }
    var confirmRemove by remember { mutableStateOf(false) }
    val price = parseMinor(priceText)
    val margin = slotMargin(slot)
    val hasPhoto = photo != null || editing?.photoPath?.let { File(it).exists() } == true
    val canSave = name.isNotBlank() && price != null && hasPhoto

    val pickImage = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri -> if (uri != null) photo = uri }
    val takePhoto = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok -> if (ok) photo = pendingCapture }
    val requestCamera = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            val uri = TextScanner.newCaptureUri(context)
            pendingCapture = uri
            takePhoto.launch(uri)
        }
    }

    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .navigationBarsPadding()
            .imePadding(),
    ) {
        ScreenHeader(
            title = null,
            onBack = onBack,
            modifier = Modifier.padding(horizontal = 8.dp),
        )
        Column(
            Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text("GOAL $slot OF 3", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(
                if (editing == null) "What do you want?" else "Change ${editing.name}",
                style = MaterialTheme.typography.headlineMedium,
                color = MaterialTheme.colorScheme.onBackground,
            )

            Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                Box(
                    Modifier
                        .size(180.dp)
                        .clip(CircleShape)
                        .clickable(role = Role.Button, onClickLabel = "Choose a photo") {
                            pickImage.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    val current = photo
                    val stored = editing?.photoPath?.let(::File)?.takeIf { it.exists() }
                    when {
                        current != null -> AsyncImage(current, "Photo of the goal", contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize().clip(CircleShape))
                        stored != null -> AsyncImage(stored, "Photo of the goal", contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize().clip(CircleShape))
                        else -> {
                            val edge = GoldLip
                            Canvas(Modifier.fillMaxSize().padding(3.dp)) {
                                drawCircle(edge, style = Stroke(4.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(16f, 12f))))
                            }
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                androidx.compose.material3.Icon(Icons.Rounded.AddPhotoAlternate, contentDescription = null, tint = Gold, modifier = Modifier.size(40.dp))
                                Text("Add a photo", style = MaterialTheme.typography.labelLarge, color = Gold)
                            }
                        }
                    }
                }
                Spacer(Modifier.height(12.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    LipButton("Camera", onClick = { requestCamera.launch(Manifest.permission.CAMERA) }, secondary = true, icon = Icons.Rounded.PhotoCamera)
                    LipButton(
                        "Gallery",
                        onClick = { pickImage.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                        secondary = true,
                        icon = Icons.Rounded.PhotoLibrary,
                    )
                }
            }

            SectionLabel("Name")
            MoneyField(name, { name = it })
            SectionLabel("Price (₺)")
            MoneyField(priceText, { priceText = it }, keyboard = KeyboardType.Decimal)
            SectionLabel("Link")
            MoneyField(link, { link = it }, keyboard = KeyboardType.Uri)
            if (link.isNotBlank() && editing?.link == link.trim()) {
                TextButton(onClick = {
                    runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(link.trim()))) }
                }) {
                    androidx.compose.material3.Icon(Icons.AutoMirrored.Rounded.OpenInNew, contentDescription = null, modifier = Modifier.size(18.dp))
                    Text("  Open the shop")
                }
            }

            AnchorCard(padding = 16.dp) {
                Text(
                    "${price?.let(::formatMoney) ?: "Price"} + ${formatMoney(margin)} margin",
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    if (price == null) {
                        "Goal $slot keeps ${formatMoney(margin)} saved on top of its price."
                    } else if (stackedBefore > 0) {
                        "Stacked on the goals before it, this unlocks when the Jar holds ${formatMoney(stackedBefore + price + margin)}."
                    } else {
                        "This unlocks when the Jar holds ${formatMoney(price + margin)}."
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            if (!hasPhoto) {
                Text(
                    "A goal needs its photo: it is what you are saving for.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            if (onRemove != null) {
                TextButton(onClick = { confirmRemove = true }) {
                    Text("Remove this goal", color = MaterialTheme.colorScheme.error)
                }
            }
            Spacer(Modifier.height(8.dp))
        }
        LipButton(
            "Save goal",
            onClick = { if (price != null) onSave(name, price, link, photo) },
            enabled = canSave,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp),
        )
    }

    if (confirmRemove && onRemove != null) {
        AlertDialog(
            onDismissRequest = { confirmRemove = false },
            title = { Text("Remove ${editing?.name ?: "this goal"}?") },
            text = { Text("The slot opens for another goal. The Jar keeps its money.") },
            confirmButton = { TextButton(onClick = { confirmRemove = false; onRemove() }) { Text("Remove") } },
            dismissButton = { TextButton(onClick = { confirmRemove = false }) { Text("Cancel") } },
        )
    }
}

/** Every goal you claimed, with its photo, and what the margins kept. */
@Composable
fun JarShelfScreen(shelf: List<JarGoal>, onBack: () -> Unit) {
    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding(),
    ) {
        ScreenHeader(title = "Trophy shelf", onBack = onBack, modifier = Modifier.padding(horizontal = 20.dp))
        val kept = shelf.sumOf { slotMargin(it.slot) }
        if (shelf.isEmpty()) {
            Text(
                "Nothing here yet. The first goal you earn from the Jar lands on this shelf, photo and all.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(20.dp),
            )
            return@Column
        }
        LazyVerticalGrid(
            columns = GridCells.Fixed(2),
            contentPadding = PaddingValues(20.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.navigationBarsPadding(),
        ) {
            item(span = { androidx.compose.foundation.lazy.grid.GridItemSpan(2) }) {
                Column(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(20.dp))
                        .background(MaterialTheme.colorScheme.tertiaryContainer)
                        .padding(18.dp),
                ) {
                    Text("KEPT FROM MARGINS", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onTertiaryContainer)
                    Text(formatMoney(kept), style = MaterialTheme.typography.displayMedium, color = MaterialTheme.colorScheme.onTertiaryContainer)
                    Text(
                        if (shelf.size == 1) "1 thing earned, and you saved on top of it." else "${shelf.size} things earned, and you saved on top of every one.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onTertiaryContainer,
                    )
                }
            }
            items(shelf, key = { it.id }) { goal ->
                AnchorCard(padding = 14.dp) {
                    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                        GoalPhoto(goal, Modifier.size(96.dp))
                        Spacer(Modifier.height(8.dp))
                        Text(goal.name, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface, textAlign = TextAlign.Center, maxLines = 2)
                        Text(
                            listOfNotNull(
                                goal.claimedAt?.let { com.mesbesn.anchor.money.claimDay(it).toString() },
                                formatMoney(goal.claimedPriceMinor ?: goal.priceMinor),
                            ).joinToString("  ·  "),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            textAlign = TextAlign.Center,
                        )
                        Text("+${formatMoney(slotMargin(goal.slot))} kept", style = MaterialTheme.typography.labelLarge, color = IncomeGreen)
                    }
                }
            }
        }
    }
}

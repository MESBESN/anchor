package com.mesbesn.anchor.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.mesbesn.anchor.data.ThoughtNote
import com.mesbesn.anchor.notes.NoteTopicAnalysis
import com.mesbesn.anchor.notes.extractFields
import com.mesbesn.anchor.notes.isAnalysisStale
import com.mesbesn.anchor.notes.noteDisplayTitle
import com.mesbesn.anchor.notes.parseNoteAnalysis
import com.mesbesn.anchor.notes.youtubeSearchUrl
import com.mesbesn.anchor.ui.AnchorCard
import com.mesbesn.anchor.ui.AnchorField
import com.mesbesn.anchor.ui.LipButton
import com.mesbesn.anchor.ui.ScreenHeader
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.SelectChip
import com.mesbesn.anchor.ui.theme.AccentInk
import com.mesbesn.anchor.ui.theme.Gold
import com.mesbesn.anchor.ui.theme.QuoteStyleSmall

@Composable
fun NotesScreen(
    notes: List<ThoughtNote>,
    onNew: () -> Unit,
    onOpen: (String) -> Unit,
    onBack: () -> Unit,
) {
    var query by remember { mutableStateOf("") }
    var selectedField by remember { mutableStateOf<String?>(null) }

    val fields = remember(notes) { extractFields(notes) }
    val filtered = remember(notes, query, selectedField) {
        val q = query.trim().lowercase()
        notes.filter { note ->
            val fieldOk = selectedField == null || note.field.trim().equals(selectedField, ignoreCase = true)
            if (!fieldOk) return@filter false
            if (q.isEmpty()) return@filter true
            val analysis = parseNoteAnalysis(note.analysisJson)
            note.field.lowercase().contains(q) ||
                note.title.lowercase().contains(q) ||
                note.body.lowercase().contains(q) ||
                (analysis?.topics?.any { it.topicName.lowercase().contains(q) } == true)
        }
    }

    LazyColumn(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .navigationBarsPadding(),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            ScreenHeader(
                title = "Notes",
                subtitle = "Your thoughts on any field, checked by AI.",
                onBack = onBack,
            )
            Spacer(Modifier.height(14.dp))
            LipButton(
                text = "New note",
                icon = Icons.Rounded.Add,
                onClick = onNew,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(12.dp))
            AnchorField(
                value = query,
                onValueChange = { query = it },
                placeholder = "Search notes or AI topics…",
            )
        }

        if (fields.isNotEmpty()) {
            item {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    SelectChip(
                        label = "All (${notes.size})",
                        selected = selectedField == null,
                        onClick = { selectedField = null },
                    )
                    fields.forEach { field ->
                        SelectChip(
                            label = field,
                            selected = selectedField?.equals(field, ignoreCase = true) == true,
                            onClick = {
                                selectedField = if (selectedField?.equals(field, ignoreCase = true) == true) null else field
                            },
                        )
                    }
                }
            }
        }

        if (filtered.isEmpty()) {
            item {
                AnchorCard(padding = 18.dp) {
                    Text(
                        if (notes.isEmpty()) "No notes yet." else "Nothing matches.",
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                    Spacer(Modifier.height(6.dp))
                    Text(
                        if (notes.isEmpty()) {
                            "Write your thoughts on any field, then tap Analyze to get supporting, opposing, and balanced perspectives plus YouTube topics."
                        } else {
                            "Try clearing your search or picking another field."
                        },
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }

        items(filtered, key = { it.syncId }) { note ->
            val analysis = remember(note.analysisJson) { parseNoteAnalysis(note.analysisJson) }
            val title = remember(note.title, note.body, analysis) { noteDisplayTitle(note, analysis) }
            val snippet = remember(note.body) { note.body.trim().replace(Regex("\\s+"), " ") }
            val topicCount = analysis?.topics?.size ?: 0

            AnchorCard(onClick = { onOpen(note.syncId) }, padding = 16.dp) {
                Text(
                    title,
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                if (snippet.isNotEmpty()) {
                    Spacer(Modifier.height(6.dp))
                    Text(
                        snippet,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                if (note.field.isNotBlank() || topicCount > 0) {
                    Spacer(Modifier.height(10.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (note.field.isNotBlank()) {
                            NotePill(
                                text = note.field.trim(),
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                background = MaterialTheme.colorScheme.surfaceVariant,
                            )
                        }
                        if (topicCount > 0) {
                            NotePill(
                                text = if (topicCount == 1) "1 topic analyzed" else "$topicCount topics analyzed",
                                color = AccentInk,
                                background = AccentInk.copy(alpha = 0.14f),
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun NoteEditorScreen(
    existing: ThoughtNote?,
    allFields: List<String>,
    onSave: (syncId: String?, field: String, title: String, body: String, onSaved: (String) -> Unit) -> Unit,
    onAnalyze: (syncId: String?, field: String, title: String, body: String, onDone: (String?, String?) -> Unit) -> Unit,
    onDelete: (String) -> Unit,
    onOpenSaved: (String) -> Unit,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    var syncId by remember(existing?.syncId) { mutableStateOf(existing?.syncId) }
    var field by remember(existing?.syncId) { mutableStateOf(existing?.field ?: "") }
    var title by remember(existing?.syncId) { mutableStateOf(existing?.title ?: "") }
    var body by remember(existing?.syncId) { mutableStateOf(existing?.body ?: "") }
    var analyzing by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var confirmDelete by remember { mutableStateOf(false) }

    val analysis = remember(existing?.analysisJson) { parseNoteAnalysis(existing?.analysisJson) }
    val stale = remember(existing, field, body, analysis) {
        val probe = (existing ?: ThoughtNote()).copy(field = field, body = body)
        isAnalysisStale(probe, analysis)
    }

    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .navigationBarsPadding()
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 16.dp),
    ) {
        ScreenHeader(
            title = if (existing == null) "New note" else "Note",
            onBack = onBack,
            action = {
                if (syncId != null) {
                    TextButton(onClick = {
                        if (confirmDelete) {
                            onDelete(syncId!!)
                            onBack()
                        } else {
                            confirmDelete = true
                        }
                    }) {
                        Icon(
                            Icons.Rounded.DeleteOutline,
                            contentDescription = "Delete note",
                            tint = MaterialTheme.colorScheme.error,
                            modifier = Modifier.size(18.dp),
                        )
                        if (confirmDelete) {
                            Spacer(Modifier.width(4.dp))
                            Text("Confirm", color = MaterialTheme.colorScheme.error)
                        }
                    }
                }
            },
        )

        Spacer(Modifier.height(14.dp))
        SectionLabel("Field")
        Spacer(Modifier.height(6.dp))
        AnchorField(
            value = field,
            onValueChange = { field = it },
            placeholder = "e.g. Philosophy, Economics, Design",
        )

        if (allFields.isNotEmpty()) {
            Spacer(Modifier.height(8.dp))
            Row(
                Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                allFields.forEach { f ->
                    SelectChip(
                        label = f,
                        selected = field.trim().equals(f, ignoreCase = true),
                        onClick = { field = f },
                    )
                }
            }
        }

        Spacer(Modifier.height(14.dp))
        SectionLabel("Title (optional)")
        Spacer(Modifier.height(6.dp))
        AnchorField(
            value = title,
            onValueChange = { title = it },
            placeholder = "Leave blank to name from the AI topic",
        )

        Spacer(Modifier.height(14.dp))
        SectionLabel("Your thoughts")
        Spacer(Modifier.height(6.dp))
        AnchorField(
            value = body,
            onValueChange = { body = it },
            placeholder = "Write your raw thoughts on one topic or several…",
            lines = 7,
            textStyle = QuoteStyleSmall,
        )

        if (error != null) {
            Spacer(Modifier.height(12.dp))
            AnchorCard(padding = 12.dp) {
                Text(
                    error!!,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.error,
                )
            }
        }

        Spacer(Modifier.height(14.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
            LipButton(
                text = if (analysis != null) "Re-analyze" else "Analyze",
                icon = Icons.Rounded.AutoAwesome,
                loading = analyzing,
                enabled = !analyzing && body.trim().length >= 10,
                onClick = {
                    error = null
                    analyzing = true
                    onAnalyze(syncId, field, title, body) { savedId, err ->
                        analyzing = false
                        if (err != null) {
                            error = err
                        } else if (savedId != null && syncId == null) {
                            syncId = savedId
                            onOpenSaved(savedId)
                        }
                    }
                },
                modifier = Modifier.weight(1f),
            )
            LipButton(
                text = "Save",
                secondary = true,
                enabled = !analyzing && (body.isNotBlank() || title.isNotBlank()),
                onClick = {
                    error = null
                    onSave(syncId, field, title, body) { savedId ->
                        if (syncId == null) {
                            syncId = savedId
                            onOpenSaved(savedId)
                        }
                    }
                },
            )
        }

        if (analysis != null) {
            Spacer(Modifier.height(24.dp))
            Row(
                Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                SectionLabel(
                    "AI Perspectives (${analysis.topics.size})",
                    Modifier.weight(1f),
                )
                Text(
                    analysis.provider,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            if (stale) {
                Spacer(Modifier.height(8.dp))
                Text(
                    "Edited since last analysis — tap Re-analyze to refresh.",
                    style = MaterialTheme.typography.bodySmall,
                    color = Gold,
                )
            }

            Spacer(Modifier.height(12.dp))
            analysis.topics.forEach { topic ->
                TopicAnalysisCard(
                    topic = topic,
                    onWatchYouTube = {
                        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(youtubeSearchUrl(topic)))
                        context.startActivity(intent)
                    },
                )
                Spacer(Modifier.height(14.dp))
            }
        }
    }
}

@Composable
private fun TopicAnalysisCard(
    topic: NoteTopicAnalysis,
    onWatchYouTube: () -> Unit,
) {
    AnchorCard(padding = 16.dp) {
        Text(
            topic.topicName,
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.onSurface,
        )
        Spacer(Modifier.height(8.dp))
        Row(
            Modifier
                .clip(RoundedCornerShape(999.dp))
                .background(AccentInk.copy(alpha = 0.14f))
                .border(1.dp, AccentInk.copy(alpha = 0.4f), RoundedCornerShape(999.dp))
                .clickable(onClick = onWatchYouTube)
                .padding(horizontal = 12.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                "Watch on YouTube",
                style = MaterialTheme.typography.labelMedium,
                color = AccentInk,
            )
            Spacer(Modifier.width(6.dp))
            Icon(
                Icons.AutoMirrored.Rounded.OpenInNew,
                contentDescription = null,
                tint = AccentInk,
                modifier = Modifier.size(14.dp),
            )
        }

        if (topic.yourTake.isNotBlank()) {
            Spacer(Modifier.height(10.dp))
            Text(
                "Your take: ${topic.yourTake}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        Spacer(Modifier.height(12.dp))
        OpinionBlock(
            label = "Supports your view",
            text = topic.supporting,
            accent = MaterialTheme.colorScheme.tertiary,
        )
        Spacer(Modifier.height(10.dp))
        OpinionBlock(
            label = "Opposes your view",
            text = topic.opposing,
            accent = MaterialTheme.colorScheme.error,
        )
        Spacer(Modifier.height(10.dp))
        OpinionBlock(
            label = "Average / Balanced view",
            text = topic.balanced,
            accent = AccentInk,
        )
    }
}

@Composable
private fun OpinionBlock(
    label: String,
    text: String,
    accent: Color,
) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.background)
            .border(1.dp, accent.copy(alpha = 0.35f), RoundedCornerShape(12.dp))
            .padding(12.dp),
    ) {
        Text(
            label,
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.Bold,
            color = accent,
        )
        Spacer(Modifier.height(4.dp))
        Text(
            text,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onBackground,
        )
    }
}

@Composable
private fun NotePill(
    text: String,
    color: Color,
    background: Color,
) {
    Box(
        Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(background)
            .padding(horizontal = 10.dp, vertical = 4.dp),
    ) {
        Text(text, style = MaterialTheme.typography.labelSmall, color = color)
    }
}

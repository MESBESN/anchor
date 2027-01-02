package com.mesbesn.anchor.ui.screens

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.RadioButtonUnchecked
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mesbesn.anchor.themes.MAX_ACTIVE_THEMES
import com.mesbesn.anchor.themes.Theme
import com.mesbesn.anchor.themes.ThemeBook
import com.mesbesn.anchor.themes.ThemeEntry
import com.mesbesn.anchor.themes.ThemeTest
import com.mesbesn.anchor.themes.ThemesState
import com.mesbesn.anchor.ui.AnchorBar
import com.mesbesn.anchor.ui.AnchorCard
import com.mesbesn.anchor.ui.LipButton
import com.mesbesn.anchor.ui.ScreenHeader
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.SelectChip
import com.mesbesn.anchor.ui.reducedMotion
import com.mesbesn.anchor.ui.theme.GoldFace

// The Goals page of the pager, and one theme opened from it. Books, Ideas,
// Work and the ladders were folded into this: a theme is a roadmap with its
// books, videos and tests, and at most three are active at once.

internal fun themeColor(hex: String): Color =
    runCatching { Color(android.graphics.Color.parseColor(hex)) }.getOrDefault(GoldFace)

const val FULL_MESSAGE =
    "Three themes are already active. Retire one first — three at a time is what keeps each of them moving."

/** A ring that fills with the theme's colour. */
@Composable
private fun ThemeRing(progress: Float, color: Color, size: Int = 52) {
    val shown by animateFloatAsState(progress.coerceIn(0f, 1f), tween(600), label = "ring")
    val track = MaterialTheme.colorScheme.outlineVariant
    Box(Modifier.size(size.dp), contentAlignment = Alignment.Center) {
        Canvas(Modifier.fillMaxSize()) {
            val stroke = Stroke(width = 5.dp.toPx(), cap = StrokeCap.Round)
            val inset = 3.dp.toPx()
            val arcSize = androidx.compose.ui.geometry.Size(this.size.width - inset * 2, this.size.height - inset * 2)
            drawArc(track, 0f, 360f, false, topLeft = Offset(inset, inset), size = arcSize, style = stroke)
            drawArc(color, -90f, 360f * shown, false, topLeft = Offset(inset, inset), size = arcSize, style = stroke)
        }
        Text(
            "${(progress * 100).toInt()}%",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun ThemeCard(theme: Theme, onOpen: () -> Unit) {
    val color = themeColor(theme.color)
    AnchorCard(Modifier.fillMaxWidth(), onClick = onOpen, padding = 16.dp) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.width(5.dp).height(52.dp).clip(RoundedCornerShape(3.dp)).background(color))
            Spacer(Modifier.width(12.dp))
            ThemeRing(theme.progress, color)
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Text(theme.title, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                theme.blockTitle?.let {
                    Text(it, style = MaterialTheme.typography.labelMedium, color = color)
                }
                Text(theme.summary, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

/** The pager's Goals page. */
@Composable
fun GoalsPage(
    state: ThemesState,
    contentPadding: PaddingValues,
    onRefresh: () -> Unit,
    onOpen: (Theme) -> Unit,
) {
    LaunchedEffect(Unit) { onRefresh() }
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = 20.dp,
            end = 20.dp,
            top = contentPadding.calculateTopPadding() + 8.dp,
            bottom = contentPadding.calculateBottomPadding() + 240.dp,
        ),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item(key = "head") { SectionLabel("Active · ${state.active.size} of $MAX_ACTIVE_THEMES") }
        when {
            !state.loaded -> item(key = "loading") {
                Text("Loading…", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            state.themes.isEmpty() -> item(key = "empty") {
                AnchorCard(Modifier.fillMaxWidth()) {
                    Text("No themes yet", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                    Spacer(Modifier.height(4.dp))
                    Text(
                        "A theme is a roadmap with its books and videos, planned on the website. Once one is there it shows here.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            state.active.isEmpty() -> item(key = "none") {
                Text(
                    "Nothing active. Bring a theme back from the shelf below.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        items(state.active, key = { "active-${it.clientId}" }) { theme -> ThemeCard(theme) { onOpen(theme) } }
        if (state.waiting.isNotEmpty()) {
            item(key = "waiting") {
                Spacer(Modifier.height(10.dp))
                SectionLabel("Waiting for a place")
            }
            items(state.waiting, key = { "waiting-${it.clientId}" }) { theme -> ThemeCard(theme) { onOpen(theme) } }
        }
        if (state.retired.isNotEmpty()) {
            item(key = "shelf") {
                Spacer(Modifier.height(18.dp))
                SectionLabel("Retired shelf")
            }
            items(state.retired, key = { "retired-${it.clientId}" }) { theme ->
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .clickable(role = Role.Button) { onOpen(theme) }
                        .padding(vertical = 10.dp, horizontal = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(
                        Modifier.width(6.dp).height(22.dp).clip(RoundedCornerShape(2.dp))
                            .background(lerp(themeColor(theme.color), Color.Gray, 0.6f)),
                    )
                    Spacer(Modifier.width(12.dp))
                    Text(
                        theme.title,
                        style = MaterialTheme.typography.bodyLarge.copy(fontFamily = FontFamily.Serif),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.weight(1f),
                    )
                    Text(
                        "${(theme.progress * 100).toInt()}%",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}

// ---- one theme -------------------------------------------------------------------

data class ThemeActions(
    val back: () -> Unit,
    val openRoadmap: () -> Unit,
    val toggle: (ThemeEntry, Boolean) -> Unit,
    val test: (ThemeTest, String) -> Unit,
    /** Calls back with true once the server has it, so the animation can end on the shelf. */
    val retire: ((Boolean) -> Unit) -> Unit,
    val bringBack: () -> Unit,
)

private enum class ThemeTab(val label: String) { Steps("Steps"), Books("Books"), Videos("Videos"), Tests("Tests") }

@Composable
private fun TestPill(test: ThemeTest?, title: String, readOnly: Boolean, onTest: (ThemeTest, String) -> Unit) {
    if (test == null) return
    val last = if (test.lastScore != null) "last ${test.lastScore}/${test.lastOutOf}" else "${test.questionCount} q"
    val live = test.ready && !readOnly
    Text(
        "Test · $last",
        style = MaterialTheme.typography.labelMedium,
        color = if (live) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier
            .clip(CircleShape)
            .background(if (live) GoldFace.copy(alpha = 0.35f) else Color.Transparent)
            .then(if (live) Modifier.clickable(role = Role.Button) { onTest(test, title) } else Modifier)
            .padding(horizontal = 10.dp, vertical = 5.dp),
    )
}

@Composable
private fun DoneMark(done: Boolean, color: Color, enabled: Boolean, onClick: () -> Unit) {
    Icon(
        if (done) Icons.Rounded.CheckCircle else Icons.Rounded.RadioButtonUnchecked,
        contentDescription = if (done) "Done" else "Not done",
        tint = if (done) color else MaterialTheme.colorScheme.outline,
        modifier = Modifier
            .size(28.dp)
            .clip(CircleShape)
            .then(if (enabled) Modifier.clickable(role = Role.Checkbox, onClick = onClick) else Modifier),
    )
}

@Composable
private fun EntryRow(
    entry: ThemeEntry,
    meta: String,
    color: Color,
    readOnly: Boolean,
    actions: ThemeActions,
    testTitle: String = entry.title,
    showMark: Boolean = true,
    onTitle: (() -> Unit)? = null,
) {
    Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        if (showMark) {
            DoneMark(entry.done, color, !readOnly) { actions.toggle(entry, !entry.done) }
            Spacer(Modifier.width(12.dp))
        }
        Column(
            Modifier.weight(1f).then(if (onTitle != null) Modifier.clickable(onClick = onTitle) else Modifier),
        ) {
            Text(entry.title, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurface)
            if (meta.isNotBlank()) {
                Text(meta, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        TestPill(entry.test, testTitle, readOnly, actions.test)
    }
}

@Composable
private fun BookCard(book: ThemeBook, color: Color, readOnly: Boolean, actions: ThemeActions) {
    var open by rememberSaveable(book.book.clientId) { mutableStateOf(false) }
    AnchorCard(Modifier.fillMaxWidth(), padding = 14.dp) {
        EntryRow(
            entry = book.book,
            meta = listOfNotNull(
                book.book.author,
                if (book.chapters.isNotEmpty()) "${book.chaptersDone} of ${book.chapters.size} chapters" else null,
            ).joinToString(" · "),
            color = color,
            readOnly = readOnly,
            actions = actions,
            showMark = book.chapters.isEmpty(),
            onTitle = { open = !open },
        )
        if (book.chapters.isNotEmpty()) {
            AnchorBar(book.chaptersDone.toFloat() / book.chapters.size, color = color, height = 4.dp)
            if (open) {
                Spacer(Modifier.height(6.dp))
                book.chapters.forEach { c ->
                    EntryRow(
                        entry = c,
                        meta = listOfNotNull(c.week?.let { "week $it" }, c.doneOn?.let { "done $it" }).joinToString(" · "),
                        color = color,
                        readOnly = readOnly,
                        actions = actions,
                        testTitle = "${book.book.title}: ${c.title}",
                    )
                }
            }
        }
    }
}

@Composable
fun ThemeScreen(theme: Theme?, full: Boolean, actions: ThemeActions) {
    var retiring by remember { mutableStateOf(false) }
    var confirm by remember { mutableStateOf(false) }
    var tab by rememberSaveable { mutableStateOf(ThemeTab.Steps) }
    val uri = LocalUriHandler.current

    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        if (theme == null) {
            Column(Modifier.statusBarsPadding().padding(20.dp)) {
                ScreenHeader(title = "Goals", onBack = actions.back, subtitle = "This theme is not here any more.")
            }
            return@Box
        }
        val color = themeColor(theme.color)
        val readOnly = theme.retired
        val tabs = ThemeTab.entries.filter {
            when (it) {
                ThemeTab.Steps -> true
                ThemeTab.Books -> theme.books.isNotEmpty()
                ThemeTab.Videos -> theme.videos.isNotEmpty()
                ThemeTab.Tests -> theme.tests.isNotEmpty()
            }
        }
        LazyColumn(
            Modifier.fillMaxSize().statusBarsPadding(),
            contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 12.dp, bottom = 120.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            item(key = "head") {
                ScreenHeader(title = null, onBack = actions.back)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    ThemeRing(theme.progress, if (readOnly) lerp(color, Color.Gray, 0.6f) else color, size = 60)
                    Spacer(Modifier.width(14.dp))
                    Column(Modifier.weight(1f)) {
                        Text(theme.title, style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.onBackground)
                        Text(
                            if (readOnly) "Retired · everything done here stays" else theme.blockTitle ?: theme.summary,
                            style = MaterialTheme.typography.bodyMedium,
                            color = if (readOnly) MaterialTheme.colorScheme.onSurfaceVariant else color,
                        )
                    }
                }
                theme.motto?.takeIf { !readOnly }?.let {
                    Spacer(Modifier.height(12.dp))
                    Text(
                        "“$it”",
                        style = MaterialTheme.typography.bodyLarge.copy(fontFamily = FontFamily.Serif),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Spacer(Modifier.height(14.dp))
                if (tabs.size > 1) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        tabs.forEach { t -> SelectChip(t.label, tab == t, { tab = t }) }
                    }
                }
            }

            when (if (tab in tabs) tab else ThemeTab.Steps) {
                ThemeTab.Steps -> {
                    item(key = "roadmap") {
                        LipButton(
                            "Open the roadmap and timer",
                            onClick = actions.openRoadmap,
                            secondary = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    items(theme.steps.filter { it.state == "active" || it.state == "available" || it.test != null }, key = { "step-${it.clientId}" }) { s ->
                        Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                when (s.state) { "done" -> "✓"; "active" -> "●"; "available" -> "○"; else -> "·" },
                                color = if (s.state == "done" || s.state == "active") color else MaterialTheme.colorScheme.outline,
                                modifier = Modifier.width(24.dp),
                            )
                            Text(
                                s.title + if (s.bonus) " · bonus" else "",
                                style = MaterialTheme.typography.bodyLarge,
                                color = MaterialTheme.colorScheme.onSurface,
                                modifier = Modifier.weight(1f),
                            )
                            TestPill(s.test, s.title, readOnly, actions.test)
                        }
                    }
                    item(key = "steps-count") {
                        Text(
                            "${theme.steps.count { it.state == "done" && !it.bonus }} of ${theme.steps.count { !it.bonus }} steps done",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                ThemeTab.Books -> items(theme.books, key = { "book-${it.book.clientId}" }) { b ->
                    BookCard(b, color, readOnly, actions)
                }
                ThemeTab.Videos -> items(theme.videos, key = { "video-${it.clientId}" }) { v ->
                    EntryRow(
                        entry = v,
                        meta = listOfNotNull(
                            v.week?.let { "week $it" },
                            v.minutes?.let { "${it.toInt()} min" },
                            v.doneOn?.let { "watched $it" },
                        ).joinToString(" · "),
                        color = color,
                        readOnly = readOnly,
                        actions = actions,
                        onTitle = v.url?.let { url -> { runCatching { uri.openUri(url) }; Unit } },
                    )
                }
                ThemeTab.Tests -> items(theme.tests, key = { "test-${it.second.kind}-${it.second.target}" }) { (title, test) ->
                    Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(title, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurface)
                            Text(
                                "${test.kind} · " + (if (test.testsTaken == 0) "not taken yet" else "taken ${test.testsTaken}×") +
                                    " · pass ${test.passScore} of ${minOf(10, test.questionCount)}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        TestPill(test, title, readOnly, actions.test)
                    }
                }
            }

            item(key = "foot") {
                Spacer(Modifier.height(24.dp))
                when {
                    readOnly -> {
                        Text(
                            if (full) FULL_MESSAGE else "Bring it back and it picks up where it stopped.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Spacer(Modifier.height(10.dp))
                        LipButton("Bring back", onClick = actions.bringBack, enabled = !full, secondary = true)
                    }
                    theme.waiting -> Text(FULL_MESSAGE, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    confirm -> {
                        Text(
                            "Retire ${theme.title}? It moves to the shelf, and everything in it stays readable.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Spacer(Modifier.height(10.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            LipButton("Retire it", onClick = {
                                confirm = false
                                retiring = true
                                actions.retire { ok -> if (!ok) retiring = false }
                            })
                            LipButton("Keep going", onClick = { confirm = false }, secondary = true)
                        }
                    }
                    else -> LipButton("Retire this theme", onClick = { confirm = true }, secondary = true)
                }
            }
        }
        if (retiring) {
            RetireOverlay(theme.title, color) {
                retiring = false
                actions.back()
            }
        }
    }
}

/**
 * Retiring a theme: the colour breathes once, the title drifts down onto a
 * shelf line and fades to stone, and a last line says that nothing is lost.
 * About three seconds; with animations off it is a still card.
 */
@Composable
fun RetireOverlay(title: String, color: Color, onDone: () -> Unit) {
    val still = reducedMotion()
    val t = remember { Animatable(0f) }
    LaunchedEffect(Unit) {
        if (still) {
            t.snapTo(1f)
            kotlinx.coroutines.delay(1600)
        } else {
            t.animateTo(1f, tween(3400, easing = LinearEasing))
        }
        onDone()
    }
    val p = t.value
    fun stage(from: Float, to: Float) = ((p - from) / (to - from)).coerceIn(0f, 1f)
    val ease = { x: Float -> 1f - (1f - x) * (1f - x) }
    val veil = if (still) 1f else minOf(stage(0f, 0.1f), 1f - stage(0.88f, 1f))
    val glow = stage(0f, 0.65f)
    val settle = ease(stage(0.3f, 0.75f))
    val stone = stage(0.6f, 0.85f)
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    Box(
        Modifier
            .fillMaxSize()
            .alpha(veil)
            .background(MaterialTheme.colorScheme.background.copy(alpha = 0.96f))
            .clickable(onClick = onDone),
        contentAlignment = Alignment.Center,
    ) {
        if (!still) {
            val glowAlpha = if (glow < 0.45f) glow / 0.45f * 0.35f else 0.35f * (1f - (glow - 0.45f) / 0.55f)
            Box(
                Modifier
                    .size(280.dp)
                    .graphicsLayer {
                        val s = 0.6f + 0.65f * glow
                        scaleX = s
                        scaleY = s
                        translationY = -60.dp.toPx()
                    }
                    .alpha(glowAlpha)
                    .background(Brush.radialGradient(listOf(color, Color.Transparent)), CircleShape),
            )
        }
        Column(Modifier.padding(32.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                title,
                style = MaterialTheme.typography.headlineMedium.copy(fontFamily = FontFamily.Serif, fontSize = 30.sp),
                color = if (still) muted else lerp(color, muted, stone),
                textAlign = TextAlign.Center,
                modifier = Modifier
                    .alpha(if (still) 1f else stage(0f, 0.3f))
                    .graphicsLayer { translationY = (if (still) 6f else -18f + 24f * settle) * density },
            )
            Spacer(Modifier.height(12.dp))
            Box(
                Modifier
                    .fillMaxWidth(if (still) 1f else ease(stage(0.26f, 0.67f)).coerceAtLeast(0.001f))
                    .height(2.dp)
                    .clip(RoundedCornerShape(1.dp))
                    .background(MaterialTheme.colorScheme.outline),
            )
            Spacer(Modifier.height(12.dp))
            Text(
                "Retired. Everything you did here stays on the shelf.",
                style = MaterialTheme.typography.bodyMedium,
                color = muted,
                textAlign = TextAlign.Center,
                modifier = Modifier.alpha(if (still) 1f else stage(0.53f, 0.82f)),
            )
        }
    }
}

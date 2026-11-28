package com.mesbesn.anchor.ui.screens

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.EmojiEvents
import androidx.compose.material.icons.rounded.Fastfood
import androidx.compose.material.icons.rounded.LocalFireDepartment
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.LockOpen
import androidx.compose.material.icons.rounded.PhotoCamera
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import coil.compose.AsyncImage
import com.mesbesn.anchor.data.JarGoal
import com.mesbesn.anchor.money.GoalProgress
import com.mesbesn.anchor.money.GoalStatus
import com.mesbesn.anchor.money.JarUi
import com.mesbesn.anchor.money.formatMoney
import com.mesbesn.anchor.money.price
import com.mesbesn.anchor.money.shareOf
import com.mesbesn.anchor.money.slotMargin
import com.mesbesn.anchor.ui.AnchorBar
import com.mesbesn.anchor.ui.AnchorCard
import com.mesbesn.anchor.ui.Buzz
import com.mesbesn.anchor.ui.LipButton
import com.mesbesn.anchor.ui.Motion
import com.mesbesn.anchor.ui.RollingText
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.reducedMotion
import com.mesbesn.anchor.ui.theme.Ember
import com.mesbesn.anchor.ui.theme.Gold
import com.mesbesn.anchor.ui.theme.GoldFace
import com.mesbesn.anchor.ui.theme.GoldLip
import com.mesbesn.anchor.ui.theme.OnGold
import java.io.File

/** Money's two faces: what you spend, and what you did not. */
@Composable
fun MoneyTabs(showJar: Boolean, onShowJar: (Boolean) -> Unit, spending: @Composable () -> Unit, jar: @Composable () -> Unit) {
    Column(Modifier.fillMaxSize()) {
        Row(
            Modifier
                .padding(horizontal = 20.dp, vertical = 6.dp)
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(MaterialTheme.colorScheme.surface)
                .border(1.5.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(14.dp))
                .padding(4.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            TabPill("Spending", selected = !showJar, Modifier.weight(1f)) { onShowJar(false) }
            TabPill("The Jar", selected = showJar, Modifier.weight(1f)) { onShowJar(true) }
        }
        AnimatedContent(
            targetState = showJar,
            modifier = Modifier.weight(1f),
            transitionSpec = { fadeIn(tween(180)) togetherWith fadeOut(tween(120)) },
            label = "money-tabs",
        ) { jarShown -> if (jarShown) jar() else spending() }
    }
}

@Composable
private fun TabPill(label: String, selected: Boolean, modifier: Modifier, onClick: () -> Unit) {
    Box(
        modifier
            .height(40.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(if (selected) MaterialTheme.colorScheme.surfaceVariant else Color.Transparent)
            .clickable(role = Role.Tab, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            label,
            style = MaterialTheme.typography.labelLarge.copy(fontWeight = if (selected) FontWeight.ExtraBold else FontWeight.SemiBold),
            color = if (selected) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

/**
 * The Jar: what the weeks under your limit saved, and the three things it is
 * saving for, as a path of photos. Tapping an unlocked goal's Get it claims
 * it; the dialog that follows offers to reset the path for three new ones.
 */
@Composable
fun JarScreen(
    jar: JarUi,
    contentPadding: PaddingValues,
    onSettle: () -> Unit,
    onAddGoal: (slot: Int) -> Unit,
    onEditGoal: (JarGoal) -> Unit,
    onClaim: (JarGoal, reset: Boolean) -> Unit,
    onReset: () -> Unit,
    onOpenShelf: () -> Unit,
) {
    LaunchedEffect(Unit) { onSettle() }
    var claiming by remember { mutableStateOf<GoalProgress?>(null) }
    var confirmReset by remember { mutableStateOf(false) }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = 20.dp,
            end = 20.dp,
            top = contentPadding.calculateTopPadding() + 8.dp,
            bottom = contentPadding.calculateBottomPadding() + 24.dp,
        ),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { JarCard(jar) }

        if (jar.fastFoodWeek > 0) item { FastFoodStrip(jar.fastFoodWeek, jar.nextGoal) }

        item {
            Row(Modifier.fillMaxWidth().padding(top = 10.dp), verticalAlignment = Alignment.Bottom) {
                Text(
                    "Your three goals",
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onBackground,
                    modifier = Modifier.weight(1f),
                )
                Text("stacked", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }

        item { GoalPath(jar, onAddGoal, onEditGoal) { claiming = it } }

        item {
            Row(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                LipButton(
                    "New goals",
                    onClick = { confirmReset = true },
                    secondary = true,
                    enabled = jar.path.isNotEmpty(),
                    modifier = Modifier.weight(1f),
                )
                LipButton(
                    "Trophies",
                    onClick = onOpenShelf,
                    secondary = true,
                    icon = Icons.Rounded.EmojiEvents,
                    modifier = Modifier.weight(1f),
                )
            }
        }

        item {
            Text(
                "Each week that closes under its limit pours what is left into the Jar. Going over takes the difference out. " +
                    "A goal unlocks at its price plus a margin (+300, +500, +1.000 ₺), stacked on the ones before it. " +
                    "Claiming takes only the price: the margin stays saved.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 8.dp),
            )
        }
    }

    claiming?.let { progress ->
        ClaimDialog(
            progress = progress,
            balance = jar.balance,
            onDismiss = { claiming = null },
            onClaim = { reset ->
                onClaim(progress.goal, reset)
                claiming = null
            },
        )
    }

    if (confirmReset) {
        AlertDialog(
            onDismissRequest = { confirmReset = false },
            title = { Text("Pick three new goals?") },
            text = {
                Text(
                    "Your goals leave the path. The Jar keeps its ${formatMoney(jar.balance)}, and anything you claimed stays on the trophy shelf.",
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    onReset()
                    confirmReset = false
                }) { Text("Reset") }
            },
            dismissButton = { TextButton(onClick = { confirmReset = false }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun JarCard(jar: JarUi) {
    AnchorCard {
        Row(verticalAlignment = Alignment.CenterVertically) {
            SectionLabel("The Jar", Modifier.weight(1f))
            if (jar.streak > 0) StreakChip(jar.streak)
        }
        Spacer(Modifier.height(6.dp))
        RollingText(formatMoney(jar.balance), style = MaterialTheme.typography.displayMedium, color = MaterialTheme.colorScheme.onSurface)
        Spacer(Modifier.height(4.dp))
        val last = jar.lastWeek
        Text(
            when {
                !jar.started -> "Add your first goal and the Jar starts counting this week."
                last == null -> "The first week closes on Thursday night."
                last.delta >= 0 -> "Last week poured in +${formatMoney(last.delta)}."
                else -> "Last week went over: −${formatMoney(-last.delta)} came out."
            },
            style = MaterialTheme.typography.bodySmall,
            color = if (last != null && last.delta < 0) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(14.dp))
        val week = jar.week
        Row(Modifier.fillMaxWidth()) {
            Text("This week", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
            Text(
                "${formatMoney(week.spentWeek)} of ${formatMoney(week.limit)}",
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.onSurface,
            )
        }
        Spacer(Modifier.height(8.dp))
        AnchorBar(
            week.spentWeek.toFloat() / week.limit.coerceAtLeast(1),
            color = if (week.weekLeft < 0) MaterialTheme.colorScheme.error else GoldFace,
            height = 12.dp,
        )
        Spacer(Modifier.height(8.dp))
        Text(
            if (week.weekLeft >= 0) {
                "Hold on until Thursday and +${formatMoney(week.weekLeft)} drops in."
            } else {
                "Over by ${formatMoney(-week.weekLeft)}. That comes out of the Jar on Thursday night."
            },
            style = MaterialTheme.typography.bodySmall,
            color = if (week.weekLeft >= 0) IncomeGreen else MaterialTheme.colorScheme.error,
        )
    }
}

@Composable
private fun StreakChip(weeks: Int) {
    Row(
        Modifier
            .clip(CircleShape)
            .background(Ember.copy(alpha = 0.18f))
            .padding(horizontal = 10.dp, vertical = 5.dp)
            .semantics { contentDescription = "$weeks weeks in a row under the limit" },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Rounded.LocalFireDepartment, contentDescription = null, tint = Ember, modifier = Modifier.size(16.dp))
        Spacer(Modifier.width(4.dp))
        Text(
            if (weeks == 1) "1 week" else "$weeks weeks",
            style = MaterialTheme.typography.labelLarge,
            color = Ember,
        )
    }
}

@Composable
private fun FastFoodStrip(amount: Long, goal: JarGoal?) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(Ember.copy(alpha = 0.14f))
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier.size(42.dp).clip(RoundedCornerShape(12.dp)).background(Ember.copy(alpha = 0.22f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Rounded.Fastfood, contentDescription = null, tint = Ember, modifier = Modifier.size(22.dp))
        }
        Spacer(Modifier.width(14.dp))
        Column {
            Text("Fast food this week", style = MaterialTheme.typography.labelSmall, color = Ember)
            Text(
                formatMoney(amount) + (goal?.let { ", ${shareOf(amount, it)}% of your ${it.name}" } ?: ""),
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface,
            )
        }
    }
}

/** The three slots in order, joined by a dashed line that turns gold as each is reached. */
@Composable
private fun GoalPath(jar: JarUi, onAdd: (Int) -> Unit, onEdit: (JarGoal) -> Unit, onGet: (GoalProgress) -> Unit) {
    val bySlot = jar.path.associateBy { it.goal.slot }
    Column {
        (1..3).forEach { slot ->
            if (slot > 1) {
                val reached = bySlot[slot - 1]?.status?.let { it != GoalStatus.LOCKED } == true
                DashedLink(if (reached) GoldLip else MaterialTheme.colorScheme.outline)
            }
            val progress = bySlot[slot]
            if (progress == null) EmptySlot(slot) { onAdd(slot) } else GoalRow(progress, jar.balance, { onEdit(progress.goal) }) { onGet(progress) }
        }
    }
}

@Composable
private fun DashedLink(color: Color) {
    Canvas(Modifier.padding(start = NODE / 2 - 2.dp).width(4.dp).height(28.dp)) {
        drawLine(
            color,
            Offset(size.width / 2, 0f),
            Offset(size.width / 2, size.height),
            strokeWidth = size.width,
            cap = StrokeCap.Round,
            pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 10f)),
        )
    }
}

private val NODE = 112.dp

@Composable
private fun GoalRow(progress: GoalProgress, balance: Long, onEdit: () -> Unit, onGet: () -> Unit) {
    val goal = progress.goal
    Row(verticalAlignment = Alignment.CenterVertically) {
        PhotoNode(
            goal,
            progress.status,
            progress.fraction,
            // A claimed goal is done; there is nothing left to change on it.
            if (progress.status == GoalStatus.CLAIMED) Modifier else Modifier.clip(CircleShape).clickable(onClick = onEdit, onClickLabel = "Edit ${goal.name}"),
        )
        Spacer(Modifier.width(16.dp))
        Column(Modifier.weight(1f)) {
            Text("GOAL ${goal.slot}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(goal.name, style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onSurface, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Spacer(Modifier.height(2.dp))
            PriceLine(goal)
            Spacer(Modifier.height(4.dp))
            when (progress.status) {
                GoalStatus.LOCKED -> {
                    Text(
                        "${(progress.fraction * 100).toInt()}%  ·  ${formatMoney(progress.threshold - balance)} to go",
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                    Text("Unlocks at ${formatMoney(progress.threshold)}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                GoalStatus.UNLOCKED -> {
                    Spacer(Modifier.height(4.dp))
                    LipButton("Get it", onClick = onGet, buzz = Buzz.Confirm)
                }
                GoalStatus.CLAIMED -> Text(
                    "Got it  ·  ${formatMoney(progress.margin)} kept",
                    style = MaterialTheme.typography.labelLarge,
                    color = IncomeGreen,
                )
            }
        }
    }
}

/** The price, with the one you typed struck through when the shop has dropped it. */
@Composable
private fun PriceLine(goal: JarGoal) {
    val margin = slotMargin(goal.slot)
    val current = goal.currentPriceMinor
    Row(verticalAlignment = Alignment.CenterVertically) {
        if (current != null && current < goal.priceMinor) {
            Text(
                formatMoney(goal.priceMinor),
                style = MaterialTheme.typography.bodySmall.copy(textDecoration = androidx.compose.ui.text.style.TextDecoration.LineThrough),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.width(6.dp))
        }
        Text(
            "${formatMoney(goal.price)} + ${formatMoney(margin)}",
            style = MaterialTheme.typography.bodySmall,
            color = if (current != null && current < goal.priceMinor) IncomeGreen else MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

/**
 * A goal's photo in a ring that fills toward its threshold. Locked, the photo
 * is drained of colour and dimmed; it comes back the moment the goal unlocks.
 */
@Composable
fun PhotoNode(goal: JarGoal, status: GoalStatus, fraction: Float, modifier: Modifier = Modifier, size: Dp = NODE) {
    val ring = when (status) {
        GoalStatus.CLAIMED -> IncomeGreen
        else -> GoldFace
    }
    val track = MaterialTheme.colorScheme.outlineVariant
    val shown = remember { Animatable(0f) }
    val still = reducedMotion()
    LaunchedEffect(fraction) { if (still) shown.snapTo(fraction) else shown.animateTo(fraction, Motion.settle()) }
    Box(modifier.size(size), contentAlignment = Alignment.Center) {
        Canvas(Modifier.fillMaxSize()) {
            val stroke = 7.dp.toPx()
            val inset = stroke / 2
            val arcSize = androidx.compose.ui.geometry.Size(this.size.width - stroke, this.size.height - stroke)
            drawArc(track, 0f, 360f, false, Offset(inset, inset), arcSize, style = Stroke(stroke))
            drawArc(ring, -90f, 360f * shown.value, false, Offset(inset, inset), arcSize, style = Stroke(stroke, cap = StrokeCap.Round))
        }
        GoalPhoto(goal, Modifier.size(size - 20.dp).alpha(if (status == GoalStatus.LOCKED) 0.75f else 1f), grey = status == GoalStatus.LOCKED)
        Badge(status, Modifier.align(Alignment.BottomEnd).offset(x = (-2).dp, y = (-2).dp))
    }
}

/** The goal's photo, or its first letter on a plain disc when it has none. */
@Composable
fun GoalPhoto(goal: JarGoal, modifier: Modifier, grey: Boolean = false) {
    val path = goal.photoPath
    if (path != null && File(path).exists()) {
        AsyncImage(
            model = File(path),
            contentDescription = "Photo of ${goal.name}",
            contentScale = ContentScale.Crop,
            colorFilter = if (grey) ColorFilter.colorMatrix(ColorMatrix().apply { setToSaturation(0.15f) }) else null,
            modifier = modifier.clip(CircleShape).background(MaterialTheme.colorScheme.surfaceVariant),
        )
    } else {
        Box(modifier.clip(CircleShape).background(MaterialTheme.colorScheme.surfaceVariant), contentAlignment = Alignment.Center) {
            Text(goal.name.take(1).uppercase(), style = MaterialTheme.typography.displayMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun Badge(status: GoalStatus, modifier: Modifier) {
    val (face, icon, ink, label) = when (status) {
        GoalStatus.LOCKED -> Quad(MaterialTheme.colorScheme.surfaceVariant, Icons.Rounded.Lock, MaterialTheme.colorScheme.onSurfaceVariant, "Locked")
        GoalStatus.UNLOCKED -> Quad(GoldFace, Icons.Rounded.LockOpen, OnGold, "Unlocked")
        GoalStatus.CLAIMED -> Quad(IncomeGreen, Icons.Rounded.Check, MaterialTheme.colorScheme.background, "Got it")
    }
    Box(
        modifier
            .size(34.dp)
            .clip(CircleShape)
            .background(MaterialTheme.colorScheme.background)
            .padding(3.dp)
            .clip(CircleShape)
            .background(face),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, contentDescription = label, tint = ink, modifier = Modifier.size(17.dp))
    }
}

private data class Quad(val face: Color, val icon: ImageVector, val ink: Color, val label: String)

@Composable
private fun EmptySlot(slot: Int, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).clickable(onClick = onClick, role = Role.Button),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(NODE), contentAlignment = Alignment.Center) {
            val edge = GoldLip
            Canvas(Modifier.fillMaxSize().padding(4.dp)) {
                drawCircle(edge, style = Stroke(3.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(14f, 10f))))
            }
            Icon(Icons.Rounded.PhotoCamera, contentDescription = null, tint = Gold, modifier = Modifier.size(32.dp))
        }
        Spacer(Modifier.width(16.dp))
        Column(Modifier.weight(1f)) {
            Text("GOAL $slot  ·  +${formatMoney(slotMargin(slot))}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text("Add a goal", style = MaterialTheme.typography.titleLarge, color = Gold)
            Text("A photo, a name, a price, a link", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = Gold)
    }
}

/**
 * The moment of claiming. Nothing is taken until you choose: Reset claims it
 * and clears the path for three new goals, Keep going claims it and leaves
 * the others where they are. Tapping outside claims nothing.
 */
@Composable
private fun ClaimDialog(progress: GoalProgress, balance: Long, onDismiss: () -> Unit, onClaim: (reset: Boolean) -> Unit) {
    val goal = progress.goal
    Dialog(onDismissRequest = onDismiss) {
        Column(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(28.dp))
                .background(MaterialTheme.colorScheme.surface)
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            PhotoNode(goal, GoalStatus.UNLOCKED, 1f, size = 120.dp)
            Spacer(Modifier.height(14.dp))
            Text("You earned the ${goal.name}!", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onSurface, textAlign = TextAlign.Center)
            Spacer(Modifier.height(8.dp))
            Text(
                "${formatMoney(goal.price)} comes out of the Jar, leaving ${formatMoney(balance - goal.price)}. Your ${formatMoney(progress.margin)} margin stays saved.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(16.dp))
            Box(Modifier.fillMaxWidth().height(1.5.dp).background(MaterialTheme.colorScheme.outline))
            Spacer(Modifier.height(16.dp))
            Text(
                "Reset your milestones and pick three new goals?",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(16.dp))
            LipButton("Get it & reset", onClick = { onClaim(true) }, buzz = Buzz.Confirm, modifier = Modifier.fillMaxWidth())
            Spacer(Modifier.height(10.dp))
            LipButton("Get it & keep going", onClick = { onClaim(false) }, secondary = true, buzz = Buzz.Confirm, modifier = Modifier.fillMaxWidth())
            TextButton(onClick = onDismiss, modifier = Modifier.padding(top = 4.dp)) { Text("Not yet") }
        }
    }
}

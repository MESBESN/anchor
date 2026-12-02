package com.mesbesn.anchor.ui

import android.os.Build
import android.provider.Settings
import android.view.HapticFeedbackConstants
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.SpringSpec
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarData
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawOutline
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.mesbesn.anchor.ui.theme.Ember
import com.mesbesn.anchor.ui.theme.Gold
import com.mesbesn.anchor.ui.theme.GoldFace
import com.mesbesn.anchor.ui.theme.GoldLip
import com.mesbesn.anchor.ui.theme.OnGold
import kotlinx.coroutines.delay
import kotlin.random.Random

// The few pieces every screen is built from, so the app moves and presses the
// same way everywhere. Three springs, one lip, one bar.

/** press: snappy, a hint of bounce. pop: things arriving. settle: layout and progress. */
object Motion {
    fun <T> press(): SpringSpec<T> = spring(dampingRatio = 0.6f, stiffness = 800f)
    fun <T> pop(): SpringSpec<T> = spring(dampingRatio = 0.5f, stiffness = 400f)
    fun <T> settle(): SpringSpec<T> = spring(dampingRatio = 0.8f, stiffness = 380f)
}

val CardShape = RoundedCornerShape(16.dp)

enum class Buzz { Tap, Confirm, Reject }

/**
 * Haptics through the View, not Compose: Compose's own confirm/reject types
 * arrive in UI 1.8. The system's touch-feedback setting still applies.
 */
@Composable
fun rememberBuzz(): (Buzz) -> Unit {
    val view = LocalView.current
    return remember(view) {
        { buzz ->
            view.performHapticFeedback(
                when (buzz) {
                    Buzz.Tap -> HapticFeedbackConstants.VIRTUAL_KEY
                    Buzz.Confirm ->
                        if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.LONG_PRESS
                    Buzz.Reject ->
                        if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS
                },
            )
        }
    }
}

/** True when the phone has "Remove animations" on: the frame-driven pieces skip themselves. */
@Composable
fun reducedMotion(): Boolean {
    val resolver = LocalContext.current.contentResolver
    return remember(resolver) {
        Settings.Global.getFloat(resolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    }
}

/**
 * A surface standing on a darker edge. Pressed, it sinks onto the edge, the
 * way a real key does -- no ripple, the movement is the feedback.
 */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
fun Lip(
    modifier: Modifier = Modifier,
    face: Color = MaterialTheme.colorScheme.surface,
    edge: Color = MaterialTheme.colorScheme.outline,
    shape: Shape = CardShape,
    depth: Dp = 3.dp,
    outlined: Boolean = true,
    onClick: (() -> Unit)? = null,
    enabled: Boolean = true,
    buzz: Buzz? = null,
    contentAlignment: Alignment = Alignment.TopStart,
    source: MutableInteractionSource = remember { MutableInteractionSource() },
    onLongClick: (() -> Unit)? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val pressed by source.collectIsPressedAsState()
    val sink by animateDpAsState(
        if (pressed && enabled && onClick != null) depth else 0.dp,
        Motion.press(),
        label = "sink",
    )
    val haptic = rememberBuzz()
    Box(
        modifier
            .then(
                if (onClick == null) {
                    Modifier
                } else if (onLongClick != null) {
                    Modifier.combinedClickable(
                        interactionSource = source,
                        indication = null,
                        enabled = enabled,
                        role = Role.Button,
                        onLongClick = {
                            haptic(Buzz.Tap)
                            onLongClick()
                        },
                    ) {
                        buzz?.let(haptic)
                        onClick()
                    }
                } else {
                    Modifier.clickable(source, indication = null, enabled = enabled, role = Role.Button) {
                        buzz?.let(haptic)
                        onClick()
                    }
                },
            )
            .drawBehind {
                val outline = shape.createOutline(
                    Size(size.width, size.height - depth.toPx()),
                    layoutDirection,
                    this,
                )
                translate(top = depth.toPx()) { drawOutline(outline, edge) }
            }
            .padding(bottom = depth)
            .graphicsLayer { translationY = sink.toPx() }
            .clip(shape)
            .background(face)
            .then(if (outlined) Modifier.border(1.5.dp, edge, shape) else Modifier),
        contentAlignment = contentAlignment,
        content = content,
    )
}

/** The one card. Tappable cards sink when pressed. */
@Composable
fun AnchorCard(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    padding: Dp = 18.dp,
    face: Color = MaterialTheme.colorScheme.surface,
    content: @Composable ColumnScope.() -> Unit,
) {
    Lip(modifier, face = face, onClick = onClick) {
        Column(Modifier.fillMaxWidth().padding(padding), content = content)
    }
}

/** The one primary button: gold on a darker gold, sinking when pressed. */
@Composable
fun LipButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    loading: Boolean = false,
    icon: ImageVector? = null,
    secondary: Boolean = false,
    buzz: Buzz = Buzz.Tap,
) {
    val face = when {
        !enabled -> MaterialTheme.colorScheme.surfaceVariant
        secondary -> MaterialTheme.colorScheme.surface
        else -> GoldFace
    }
    val edge = when {
        !enabled || secondary -> MaterialTheme.colorScheme.outline
        else -> GoldLip
    }
    val ink = when {
        !enabled -> MaterialTheme.colorScheme.onSurfaceVariant
        secondary -> MaterialTheme.colorScheme.onSurface
        else -> OnGold
    }
    Lip(
        modifier.height(54.dp),
        face = face,
        edge = edge,
        shape = RoundedCornerShape(16.dp),
        depth = 4.dp,
        outlined = secondary || !enabled,
        onClick = if (loading) null else onClick,
        enabled = enabled,
        buzz = buzz,
        contentAlignment = Alignment.Center,
    ) {
        if (loading) {
            CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp, color = ink)
        } else {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(horizontal = 18.dp)) {
                icon?.let {
                    Icon(it, contentDescription = null, tint = ink, modifier = Modifier.size(20.dp))
                    Spacer(Modifier.width(8.dp))
                }
                Text(text, style = MaterialTheme.typography.labelLarge.copy(fontSize = MaterialTheme.typography.titleMedium.fontSize), color = ink)
            }
        }
    }
}

/**
 * A pill bar that fills with a spring, from empty the first time it is seen.
 * [color] is the state -- it eases between colours as a budget fills.
 */
@Composable
fun AnchorBar(
    fraction: Float,
    modifier: Modifier = Modifier,
    color: Color = GoldFace,
    track: Color = MaterialTheme.colorScheme.outlineVariant,
    height: Dp = 10.dp,
) {
    val target = fraction.coerceIn(0f, 1f)
    val shown = remember { Animatable(0f) }
    LaunchedEffect(target) { shown.animateTo(target, Motion.settle()) }
    val tint by animateColorAsState(color, tween(300), label = "bar")
    Box(modifier.fillMaxWidth().height(height).clip(CircleShape).background(track)) {
        val f = shown.value.coerceIn(0f, 1f)
        if (f > 0f) {
            Box(Modifier.fillMaxHeight().fillMaxWidth(f).clip(CircleShape).background(tint)) {
                if (height >= 8.dp) {
                    // The highlight along the top that makes a bar read as a
                    // rounded thing rather than a flat stripe.
                    Box(
                        Modifier
                            .padding(start = height / 2, end = height / 2, top = height * 0.2f)
                            .fillMaxWidth()
                            .height(height * 0.22f)
                            .clip(CircleShape)
                            .background(Color.White.copy(alpha = 0.28f)),
                    )
                }
            }
        }
    }
}

/** Text that rolls to its new value instead of blinking: totals, streaks, counts. */
@Composable
fun RollingText(
    text: String,
    style: TextStyle,
    color: Color,
    modifier: Modifier = Modifier,
    textAlign: TextAlign? = null,
) {
    AnimatedContent(
        targetState = text,
        modifier = modifier.clipToBounds(),
        transitionSpec = {
            (slideInVertically(Motion.settle()) { it } + fadeIn(tween(160))) togetherWith
                (slideOutVertically(Motion.settle()) { -it } + fadeOut(tween(120))) using
                SizeTransform(clip = false)
        },
        label = "roll",
    ) { Text(it, style = style, color = color, textAlign = textAlign) }
}

/** Back arrow on the left, an optional action on the right, the title under them. */
@Composable
fun ScreenHeader(
    title: String?,
    onBack: (() -> Unit)?,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    backIcon: ImageVector = Icons.AutoMirrored.Rounded.ArrowBack,
    backLabel: String = "Back",
    action: @Composable RowScope.() -> Unit = {},
) {
    Column(modifier.fillMaxWidth()) {
        Row(Modifier.fillMaxWidth().height(48.dp), verticalAlignment = Alignment.CenterVertically) {
            if (onBack != null) {
                Box(
                    Modifier
                        .size(48.dp)
                        .clip(CircleShape)
                        .clickable(onClick = onBack, role = Role.Button),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        backIcon,
                        contentDescription = backLabel,
                        tint = MaterialTheme.colorScheme.onBackground,
                    )
                }
            }
            Spacer(Modifier.weight(1f))
            action()
        }
        if (title != null) {
            Text(
                title,
                style = MaterialTheme.typography.headlineMedium,
                color = MaterialTheme.colorScheme.onBackground,
                modifier = Modifier.padding(top = 4.dp),
            )
        }
        if (subtitle != null) {
            Text(
                subtitle,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 4.dp),
            )
        }
    }
}

/**
 * The one text field: a bordered box whose edge turns gold while you type in
 * it. [lines] above 1 makes it grow for prose.
 */
@Composable
fun AnchorField(
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    placeholder: String? = null,
    keyboard: KeyboardType = KeyboardType.Text,
    lines: Int = 1,
    textStyle: TextStyle = MaterialTheme.typography.bodyLarge,
    capitalization: KeyboardCapitalization = KeyboardCapitalization.Sentences,
) {
    val source = remember { MutableInteractionSource() }
    val focused by source.collectIsFocusedAsState()
    val edge by animateColorAsState(
        if (focused) GoldFace else MaterialTheme.colorScheme.outline,
        tween(150),
        label = "field-edge",
    )
    BasicTextField(
        value = value,
        onValueChange = onValueChange,
        singleLine = lines == 1,
        minLines = lines,
        keyboardOptions = KeyboardOptions(keyboardType = keyboard, capitalization = capitalization),
        textStyle = textStyle.copy(color = MaterialTheme.colorScheme.onSurface),
        cursorBrush = SolidColor(Gold),
        interactionSource = source,
        modifier = modifier.fillMaxWidth(),
        decorationBox = { inner ->
            Box(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(MaterialTheme.colorScheme.surface)
                    .border(if (focused) 2.dp else 1.5.dp, edge, RoundedCornerShape(14.dp))
                    .padding(horizontal = 16.dp, vertical = 14.dp),
            ) {
                if (value.isEmpty() && placeholder != null) {
                    Text(placeholder, style = textStyle, color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f))
                }
                inner()
            }
        },
    )
}

/** A choice among a few: selected ones stand tinted on a gold edge. */
@Composable
fun SelectChip(label: String, selected: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val face by animateColorAsState(
        if (selected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
        tween(150),
        label = "chip-face",
    )
    val edge by animateColorAsState(
        if (selected) GoldFace else MaterialTheme.colorScheme.outline,
        tween(150),
        label = "chip-edge",
    )
    Lip(
        modifier,
        face = face,
        edge = edge,
        shape = RoundedCornerShape(12.dp),
        depth = 3.dp,
        onClick = onClick,
        buzz = Buzz.Tap,
    ) {
        Text(
            label,
            style = MaterialTheme.typography.labelLarge,
            color = if (selected) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 9.dp),
        )
    }
}

/** On/off in Anchor's colours: gold track when on. */
@Composable
fun AnchorSwitch(checked: Boolean, onChange: (Boolean) -> Unit) {
    Switch(
        checked = checked,
        onCheckedChange = onChange,
        colors = SwitchDefaults.colors(
            checkedTrackColor = GoldFace,
            checkedThumbColor = OnGold,
            checkedBorderColor = GoldFace,
            uncheckedTrackColor = MaterialTheme.colorScheme.surfaceVariant,
            uncheckedThumbColor = MaterialTheme.colorScheme.onSurfaceVariant,
            uncheckedBorderColor = MaterialTheme.colorScheme.outline,
        ),
    )
}

/** A round ‹ or › for stepping through weeks and months. */
@Composable
fun StepButton(icon: ImageVector, label: String, enabled: Boolean, onClick: () -> Unit) {
    Box(
        Modifier
            .size(44.dp)
            .clip(CircleShape)
            .border(1.5.dp, MaterialTheme.colorScheme.outline.copy(alpha = if (enabled) 1f else 0.4f), CircleShape)
            .clickable(enabled = enabled, onClick = onClick, role = Role.Button),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            icon,
            contentDescription = label,
            tint = if (enabled) Gold else MaterialTheme.colorScheme.outline,
            modifier = Modifier.size(24.dp),
        )
    }
}

/** A text action for a header row, with a real touch target. */
@Composable
fun HeaderAction(text: String, onClick: () -> Unit, enabled: Boolean = true) {
    Text(
        text,
        style = MaterialTheme.typography.labelLarge,
        color = if (enabled) Gold else MaterialTheme.colorScheme.outline,
        modifier = Modifier
            .clip(RoundedCornerShape(12.dp))
            .clickable(enabled = enabled, onClick = onClick, role = Role.Button)
            .padding(horizontal = 12.dp, vertical = 14.dp),
    )
}

private class Piece(
    val x: Float,
    val vx: Float,
    val vy: Float,
    val spin: Float,
    val w: Float,
    val h: Float,
    val color: Color,
)

/**
 * A burst of paper, once per change of [trigger] (0 shows nothing). Kept for
 * the rare moments -- a milestone, a lesson that became part of you -- so it
 * still means something when it comes.
 */
@Composable
fun Confetti(trigger: Int, modifier: Modifier = Modifier) {
    if (trigger == 0 || reducedMotion()) return
    val palette = listOf(GoldFace, Ember, Color(0xFF6DB585), Color(0xFF7FB2D6), Color(0xFFEDE6DA))
    val pieces = remember(trigger) {
        List(80) {
            Piece(
                x = Random.nextFloat(),
                vx = (Random.nextFloat() - 0.5f) * 0.9f,
                vy = -(0.9f + Random.nextFloat() * 0.9f),
                spin = (Random.nextFloat() - 0.5f) * 900f,
                w = 6f + Random.nextFloat() * 6f,
                h = 10f + Random.nextFloat() * 8f,
                color = palette[it % palette.size],
            )
        }
    }
    var t by remember(trigger) { mutableFloatStateOf(0f) }
    val life = 1.8f
    LaunchedEffect(trigger) {
        val start = withFrameNanos { it }
        while (t < life) withFrameNanos { now -> t = (now - start) / 1_000_000_000f }
    }
    if (t >= life) return
    Canvas(modifier.fillMaxSize()) {
        val g = 1.6f
        pieces.forEach { p ->
            // In screen heights per second, so the burst looks the same on any phone.
            val x = (p.x * 0.6f + 0.2f + p.vx * t) * size.width
            val y = (0.42f + p.vy * t * 0.6f + g * t * t * 0.3f) * size.height
            val alpha = (1f - (t / life)).coerceIn(0f, 1f)
            rotate(p.spin * t, Offset(x, y)) {
                drawRect(
                    p.color.copy(alpha = alpha),
                    topLeft = Offset(x - p.w.dp.toPx() / 2, y - p.h.dp.toPx() / 2),
                    size = Size(p.w.dp.toPx(), p.h.dp.toPx()),
                )
            }
        }
    }
}

/** What [BannerHost] shows; the snackbar machinery underneath does the queueing. */
suspend fun SnackbarHostState.say(message: String, action: String? = null): Boolean {
    currentSnackbarData?.dismiss()
    return showSnackbar(message, action, duration = SnackbarDuration.Indefinite) ==
        androidx.compose.material3.SnackbarResult.ActionPerformed
}

/**
 * The slide-up banner after a save or a delete. Timed here rather than by the
 * Material host, so it can rise on a spring like everything else.
 */
@Composable
fun BannerHost(state: SnackbarHostState, modifier: Modifier = Modifier) {
    val current = state.currentSnackbarData
    // The last message stays drawn while it slides away; a plain holder, since
    // a change of [current] is already what recomposes this.
    val last = remember { arrayOfNulls<SnackbarData>(1) }
    if (current != null) last[0] = current
    LaunchedEffect(current) {
        if (current != null) {
            delay(if (current.visuals.actionLabel != null) 5_000 else 2_500)
            current.dismiss()
        }
    }
    AnimatedVisibility(
        visible = current != null,
        modifier = modifier,
        enter = slideInVertically(Motion.pop()) { it } + fadeIn(tween(150)),
        exit = slideOutVertically(tween(200)) { it } + fadeOut(tween(200)),
    ) {
        last[0]?.let { data -> Banner(data) }
    }
}

@Composable
private fun Banner(data: SnackbarData) {
    Lip(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        face = MaterialTheme.colorScheme.surfaceContainerHighest,
        contentAlignment = Alignment.CenterStart,
    ) {
        Row(
            Modifier.fillMaxWidth().padding(start = 16.dp, end = 6.dp, top = 6.dp, bottom = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(
                Icons.Rounded.CheckCircle,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.tertiary,
                modifier = Modifier.size(20.dp),
            )
            Spacer(Modifier.width(10.dp))
            Text(
                data.visuals.message,
                style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.onSurface,
                modifier = Modifier.weight(1f).padding(vertical = 10.dp),
            )
            data.visuals.actionLabel?.let { label ->
                HeaderAction(label.uppercase(), onClick = { data.performAction() })
            }
        }
    }
}

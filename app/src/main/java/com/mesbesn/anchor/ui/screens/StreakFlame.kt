package com.mesbesn.anchor.ui.screens

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.mesbesn.anchor.habits.RoutineMath
import com.mesbesn.anchor.ui.Buzz
import com.mesbesn.anchor.ui.reducedMotion
import com.mesbesn.anchor.ui.rememberBuzz
import com.mesbesn.anchor.ui.theme.GoldFace
import com.mesbesn.anchor.ui.theme.GoldLip
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlinx.coroutines.launch

// The streak flame: Anchor's own, drawn here rather than an emoji. A soft
// teardrop with a lighter heart that sways while it is lit, stands taller as
// the streak grows (RoutineMath.flameTier), flares when the streak goes up,
// and throws sparks at 7, 30 and 100 days. Gold, like the rest of the phone.

private val FlameTop = Color(0xFFF6CF63)
private val FlameBody = GoldFace
private val FlameBase = Color(0xFFD9782F)
private val FlameHeart = Color(0xFFFFF3CC)
private val Ash = Color(0xFFB8AC9C)

/**
 * The flame alone. [lit] is "done today": unlit it waits, dimmed and still,
 * for the tick that keeps the streak. A streak of zero is a small cold ember.
 */
@Composable
fun StreakFlame(streak: Int, lit: Boolean, modifier: Modifier = Modifier, size: Dp = 22.dp) {
    val still = reducedMotion()
    val tier = RoutineMath.flameTier(streak)
    val grow = remember { Animatable(0.62f + 0.1f * tier) }
    val flare = remember { Animatable(0f) }
    val sparks = remember { Animatable(1f) }
    var seen by remember { mutableIntStateOf(streak) }

    LaunchedEffect(streak, tier) {
        val up = streak > seen
        seen = streak
        val target = 0.62f + 0.1f * tier
        if (still) {
            grow.snapTo(target)
            return@LaunchedEffect
        }
        launch { grow.animateTo(target, spring(dampingRatio = 0.55f, stiffness = 260f)) }
        if (up) {
            launch { flare.snapTo(1f); flare.animateTo(0f, tween(700, easing = FastOutSlowInEasing)) }
            if (RoutineMath.isMilestone(streak)) {
                launch { sparks.snapTo(0f); sparks.animateTo(1f, tween(1100, easing = LinearEasing)) }
            }
        }
    }

    val sway = rememberInfiniteTransition(label = "flame")
    val wobble by sway.animateFloat(
        -1f, 1f,
        infiniteRepeatable(tween(1300, easing = FastOutSlowInEasing), RepeatMode.Reverse),
        label = "wobble",
    )
    val breathe by sway.animateFloat(
        0f, 1f,
        infiniteRepeatable(tween(900, easing = FastOutSlowInEasing), RepeatMode.Reverse),
        label = "breathe",
    )
    val moving = lit && !still && tier > 0

    Canvas(
        modifier
            .size(size)
            .semantics { contentDescription = if (streak > 0) "$streak day streak" else "No streak yet" },
    ) {
        val w = this.size.width
        val h = this.size.height
        val pop = 1f + 0.35f * flare.value
        val s = grow.value * pop
        val sideways = if (moving) wobble else 0f
        val stretch = if (moving) breathe else 0.5f

        // A warm glow behind a flare.
        if (flare.value > 0f) {
            drawCircle(
                Brush.radialGradient(
                    listOf(FlameTop.copy(alpha = 0.55f * flare.value), Color.Transparent),
                    center = Offset(w / 2, h * 0.62f),
                    radius = w * (0.5f + 0.6f * (1f - flare.value)),
                ),
                radius = w * (0.5f + 0.6f * (1f - flare.value)),
                center = Offset(w / 2, h * 0.62f),
            )
        }
        if (sparks.value < 1f) drawSparks(sparks.value)

        scale(s, s, pivot = Offset(w / 2, h)) {
            if (tier == 0) {
                drawPath(flamePath(w, h, 0f, 0.5f), Ash, style = Stroke(w * 0.08f))
                return@scale
            }
            val alpha = if (lit) 1f else 0.42f
            drawPath(
                flamePath(w, h, sideways, stretch),
                Brush.verticalGradient(
                    listOf(FlameTop.copy(alpha = alpha), FlameBody.copy(alpha = alpha), FlameBase.copy(alpha = alpha)),
                    startY = 0f,
                    endY = h,
                ),
            )
            if (lit) {
                // The heart: the same shape, smaller, set low, swaying the other way.
                scale(0.5f, 0.55f, pivot = Offset(w / 2, h * 0.97f)) {
                    drawPath(flamePath(w, h, -sideways * 0.6f, 1f - stretch), FlameHeart)
                }
            } else {
                drawPath(flamePath(w, h, 0f, 0.5f), GoldLip.copy(alpha = 0.5f), style = Stroke(w * 0.05f))
            }
        }
    }
}

/**
 * A teardrop with a lean: a round belly at the bottom, a tip that sways with
 * [sway] (-1..1) and reaches up with [reach] (0..1).
 */
private fun flamePath(w: Float, h: Float, sway: Float, reach: Float): Path = Path().apply {
    val cx = w / 2
    val base = h * 0.97f
    val tipX = w * (0.54f + 0.07f * sway)
    val tipY = h * (0.06f - 0.04f * reach)
    moveTo(cx, base)
    cubicTo(w * 0.1f, base, w * 0.06f, h * 0.62f, w * 0.26f, h * 0.44f)
    // A small lick on the left, so it reads as fire and not a drop of water.
    cubicTo(w * 0.3f, h * 0.52f, w * 0.36f, h * 0.5f, w * 0.38f, h * 0.42f)
    cubicTo(w * 0.42f, h * 0.28f, w * (0.44f + 0.04f * sway), h * 0.18f, tipX, tipY)
    cubicTo(w * (0.66f + 0.04f * sway), h * 0.22f, w * 0.96f, h * 0.44f, w * 0.9f, h * 0.7f)
    cubicTo(w * 0.86f, h * 0.9f, w * 0.7f, base, cx, base)
    close()
}

/** A ring of sparks flying out and fading: the 7 / 30 / 100 moment. */
private fun DrawScope.drawSparks(t: Float) {
    val w = size.width
    val center = Offset(w / 2, size.height * 0.6f)
    val count = 12
    for (i in 0 until count) {
        val angle = (i * 2 * PI / count + PI / count * (i % 2)).toFloat()
        val r = w * (0.35f + 1.1f * t) * (if (i % 2 == 0) 1f else 0.8f)
        val p = Offset(center.x + cos(angle) * r, center.y + sin(angle) * r)
        drawCircle(
            (if (i % 3 == 0) FlameHeart else FlameTop).copy(alpha = (1f - t).coerceIn(0f, 1f)),
            radius = w * 0.07f * (1f - t * 0.6f),
            center = p,
        )
    }
}

/**
 * Flame and number together, the way rows show a streak. The number counts up
 * to its new value, and a new milestone gives a firmer buzz.
 */
@Composable
fun StreakBadge(
    streak: Int,
    lit: Boolean,
    style: TextStyle,
    color: Color,
    modifier: Modifier = Modifier,
    size: Dp = 20.dp,
    showFlame: Boolean = true,
) {
    val still = reducedMotion()
    val buzz = rememberBuzz()
    val shown = remember { Animatable(streak.toFloat()) }
    LaunchedEffect(streak) {
        val up = streak > shown.value.roundToInt()
        if (up && RoutineMath.isMilestone(streak)) buzz(Buzz.Confirm)
        if (still) shown.snapTo(streak.toFloat())
        else shown.animateTo(streak.toFloat(), tween(if (up) 520 else 200, easing = FastOutSlowInEasing))
    }
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        Text(shown.value.roundToInt().toString(), style = style, color = color)
        if (showFlame) {
            Spacer(Modifier.width(3.dp))
            StreakFlame(streak, lit, size = size)
        }
    }
}

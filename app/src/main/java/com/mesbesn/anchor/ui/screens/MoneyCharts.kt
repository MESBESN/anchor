package com.mesbesn.anchor.ui.screens

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.mesbesn.anchor.money.Balance
import com.mesbesn.anchor.money.DayReport
import com.mesbesn.anchor.money.MonthTotal
import com.mesbesn.anchor.money.formatMoney
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale

// Six small charts drawn on a Canvas, no chart library. The series colours are
// the dataviz reference palette, checked against this app's own surfaces
// (#FEFAEA light, #1C1A18 dark) with validate_palette.js -- the same values the
// website uses. Single-series marks wear the theme's primary (gold, deeper by
// day); text never wears a series colour. Tap a chart to read the value under
// your finger in the line above it. Each chart draws itself in when it first
// comes into view, and again when the month changes under it.

private val VizLight = listOf(0xFF2A78D6, 0xFFEB6834, 0xFF1BAF7A, 0xFFEDA100, 0xFFE87BA4, 0xFF4A3AA7).map { Color(it) }
private val VizDark = listOf(0xFF3987E5, 0xFFD95926, 0xFF199E70, 0xFFC98500, 0xFFD55181, 0xFF9085E9).map { Color(it) }
private val OtherLight = Color(0xFFB3A796)
private val OtherDark = Color(0xFF6D6157)

/** 0 to 1 as the chart draws in; restarts when [key] changes. */
@Composable
private fun reveal(key: Any?): Float {
    val progress = remember { Animatable(0f) }
    LaunchedEffect(key) {
        progress.snapTo(0f)
        progress.animateTo(1f, tween(650, easing = FastOutSlowInEasing))
    }
    return progress.value
}

/** Item [i] of [n]'s share of [r], so columns rise one after another. */
private fun staggered(r: Float, i: Int, n: Int): Float {
    val step = 0.35f / n.coerceAtLeast(1)
    return ((r - i * step) / (1f - 0.35f)).coerceIn(0f, 1f)
}

@Composable
private fun dark() = MaterialTheme.colorScheme.background.luminance() < 0.5f

@Composable
private fun series() = if (dark()) VizDark else VizLight

private val DayFormat = DateTimeFormatter.ofPattern("EEE d MMM")
private val MonthShort = DateTimeFormatter.ofPattern("MMM")

/** Compact axis figure: 12.500 ₺ -> "12,5K". The exact amount is in the readout. */
fun shortMoney(minor: Long): String {
    val lira = minor / 100.0
    val abs = kotlin.math.abs(lira)
    return when {
        abs >= 1_000_000 -> String.format(Locale.ROOT, "%.1fM", lira / 1_000_000).replace('.', ',')
        abs >= 10_000 -> "${Math.round(lira / 1_000)}K"
        abs >= 1_000 -> String.format(Locale.ROOT, "%.1fK", lira / 1_000).replace('.', ',')
        else -> Math.round(lira).toString()
    }
}

/** The line above a chart: what the finger is on, or what the chart is, until it touches. */
@Composable
private fun Readout(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.labelSmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
    )
    Spacer(Modifier.height(6.dp))
}

/** A column from [base] up to [top], rounded at its data end only. */
private fun DrawScope.column(color: Color, x: Float, top: Float, width: Float, base: Float) {
    val h = base - top
    if (h <= 0f) return
    val r = CornerRadius(minOf(4.dp.toPx(), h, width / 2))
    drawPath(Path().apply { addRoundRect(RoundRect(Rect(x, top, x + width, base), topLeft = r, topRight = r)) }, color)
}

private fun DrawScope.label(measurer: TextMeasurer, text: String, style: androidx.compose.ui.text.TextStyle, centerX: Float, top: Float) {
    val layout = measurer.measure(text, style)
    val x = (centerX - layout.size.width / 2f).coerceIn(0f, size.width - layout.size.width)
    drawText(layout, topLeft = Offset(x, top))
}

/** The week's seven days as columns, against the even daily share of its limit. Today stands out. */
@Composable
fun WeekBarsChart(days: List<DayReport>, limit: Long, today: LocalDate) {
    val r = reveal(days.firstOrNull()?.date)
    val mark = MaterialTheme.colorScheme.primary
    val axis = MaterialTheme.colorScheme.outline
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    val ink = MaterialTheme.colorScheme.onSurface
    val style = MaterialTheme.typography.labelSmall
    val measurer = rememberTextMeasurer()
    var selected by remember(days) { mutableStateOf<Int?>(null) }
    val share = limit / 7

    Column {
        Readout(selected?.let { "${days[it].date.format(DayFormat)} · ${formatMoney(days[it].total)}" } ?: "Each day against its share, ${formatMoney(share)}")
        Canvas(
            Modifier
                .fillMaxWidth()
                .height(110.dp)
                .pointerInput(days) { detectTapGestures { selected = (it.x / (size.width / 7f)).toInt().coerceIn(0, 6) } },
        ) {
            val base = size.height - 16.dp.toPx()
            val top = maxOf(share, days.maxOf { it.total }, 1L) * 1.15f
            val slot = size.width / 7
            val bar = minOf(24.dp.toPx(), slot * 0.55f)
            fun y(v: Long) = base - v.toFloat() / top * (base - 6.dp.toPx())
            drawLine(axis, Offset(0f, base), Offset(size.width, base), 1.dp.toPx())
            if (share > 0) drawLine(muted.copy(alpha = 0.6f), Offset(0f, y(share)), Offset(size.width, y(share)), 1.dp.toPx())
            days.forEachIndexed { i, d ->
                val strong = d.date == today || selected == i
                val grow = staggered(r, i, days.size)
                column(if (strong) mark else mark.copy(alpha = 0.45f), i * slot + (slot - bar) / 2, base - (base - y(d.total)) * grow, bar, base)
                val initial = d.date.dayOfWeek.getDisplayName(java.time.format.TextStyle.NARROW, Locale.getDefault())
                label(measurer, initial, style.copy(color = if (d.date == today) ink else muted), i * slot + slot / 2, base + 3.dp.toPx())
            }
        }
    }
}

/**
 * The month's spending added up day by day, against the straight line a monthly
 * budget would follow if spent evenly. Above the line is ahead of pace.
 */
@Composable
fun BurnChart(month: YearMonth, daily: List<Long>, budget: Long, lastDay: Int) {
    val r = reveal(month)
    val mark = MaterialTheme.colorScheme.primary
    val axis = MaterialTheme.colorScheme.outline
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    val surface = MaterialTheme.colorScheme.surface
    val style = MaterialTheme.typography.labelSmall.copy(color = muted)
    val measurer = rememberTextMeasurer()
    val cumulative = remember(daily, lastDay) { daily.take(lastDay).runningReduce { a, b -> a + b } }
    var selected by remember(cumulative) { mutableStateOf<Int?>(null) }
    val n = daily.size

    Column {
        Readout(
            selected?.let { i ->
                "${month.atDay(i + 1).format(DayFormat)} · ${formatMoney(cumulative[i])} so far" +
                    if (budget > 0) " · pace ${formatMoney(budget * (i + 1) / n)}" else ""
            } ?: if (budget > 0) "Spent so far, against an even pace to ${formatMoney(budget)}" else "Spent so far this month",
        )
        Canvas(
            Modifier
                .fillMaxWidth()
                .height(130.dp)
                .pointerInput(cumulative) {
                    detectTapGestures { if (cumulative.isNotEmpty()) selected = (it.x / (size.width.toFloat() / n)).toInt().coerceIn(0, cumulative.lastIndex) }
                },
        ) {
            val base = size.height - 16.dp.toPx()
            val spent = cumulative.lastOrNull() ?: 0L
            val top = maxOf(budget, spent, 1L) * 1.1f
            fun x(day: Float) = (day - 0.5f) / n * size.width
            fun y(v: Long) = base - v.toFloat() / top * (base - 8.dp.toPx())
            drawLine(axis, Offset(0f, base), Offset(size.width, base), 1.dp.toPx())
            if (budget > 0) drawLine(muted.copy(alpha = 0.6f), Offset(x(0.5f), base), Offset(x(n + 0.5f), y(budget)), 1.dp.toPx())
            if (cumulative.isNotEmpty()) {
                val line = Path().apply {
                    cumulative.forEachIndexed { i, v -> if (i == 0) moveTo(x(1f), y(v)) else lineTo(x(i + 1f), y(v)) }
                }
                val area = Path().apply {
                    addPath(line)
                    lineTo(x(cumulative.size.toFloat()), base)
                    lineTo(x(1f), base)
                    close()
                }
                clipRect(right = size.width * r) {
                    drawPath(area, mark.copy(alpha = 0.1f))
                    drawPath(line, mark, style = Stroke(2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
                }
                if (r >= 1f) {
                    val i = selected ?: cumulative.lastIndex
                    val dot = Offset(x(i + 1f), y(cumulative[i]))
                    drawCircle(surface, 6.dp.toPx(), dot)
                    drawCircle(mark, 4.dp.toPx(), dot)
                }
            }
            listOf(1, 15, n).forEach { label(measurer, "$it", style, x(it.toFloat()), base + 3.dp.toPx()) }
        }
    }
}

/** Up to five categories by colour, the rest folded into Other: a sixth hue would not read. */
@Composable
fun CategoryDonut(rows: List<Pair<String, Long>>) {
    val total = rows.sumOf { it.second }
    if (total <= 0) return
    val slices = if (rows.size > 6) rows.take(5) + ("Other" to rows.drop(5).sumOf { it.second }) else rows
    val palette = series()
    val other = if (dark()) OtherDark else OtherLight
    val colorOf = { i: Int -> if (rows.size > 6 && i == 5) other else palette[i] }
    val ink = MaterialTheme.colorScheme.onSurface
    val style = MaterialTheme.typography.titleMedium.copy(color = ink)
    val measurer = rememberTextMeasurer()
    val r = reveal(total)

    Row(verticalAlignment = Alignment.CenterVertically) {
        Canvas(Modifier.size(110.dp)) {
            val thickness = 16.dp.toPx()
            val inset = thickness / 2
            val gap = if (slices.size > 1) 2f else 0f
            var angle = -90f
            val end = -90f + 360f * r
            slices.forEachIndexed { i, (_, value) ->
                val sweep = value.toFloat() / total * 360f
                val visible = (minOf(angle + sweep, end) - angle - gap).coerceAtLeast(0f)
                if (visible > 0f) drawArc(
                    colorOf(i),
                    startAngle = angle + gap / 2,
                    sweepAngle = visible.coerceAtLeast(0.5f),
                    useCenter = false,
                    topLeft = Offset(inset, inset),
                    size = Size(size.width - thickness, size.height - thickness),
                    style = Stroke(thickness),
                )
                angle += sweep
            }
            val layout = measurer.measure(shortMoney(total), style)
            drawText(layout, topLeft = Offset(center.x - layout.size.width / 2f, center.y - layout.size.height / 2f))
        }
        Spacer(Modifier.width(16.dp))
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            slices.forEachIndexed { i, (name, value) ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(10.dp).clip(RoundedCornerShape(2.dp)).background(colorOf(i)))
                    Spacer(Modifier.width(8.dp))
                    Text(name, style = MaterialTheme.typography.bodySmall, color = ink, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(
                        "${shortMoney(value)} · ${Math.round(value * 100.0 / total)}%",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}

/**
 * Where the money is: one bar per account from a shared zero. A card in debt
 * reads left of zero, in the error colour, so what you owe never hides inside
 * the total. Tap one to open its own screen.
 */
@Composable
fun AccountBars(balances: List<Balance>, onOpen: (String) -> Unit) {
    val mark = MaterialTheme.colorScheme.primary
    val owed = MaterialTheme.colorScheme.error
    val zeroLine = MaterialTheme.colorScheme.outline
    val most = maxOf(1L, balances.maxOfOrNull { it.balance } ?: 0L)
    val least = minOf(0L, balances.minOfOrNull { it.balance } ?: 0L)
    val span = (most - least).toFloat()
    val zero = -least / span
    val r = reveal(balances.size)

    Column {
        balances.forEach { b ->
            Row(
                Modifier.clip(RoundedCornerShape(10.dp)).clickable { onOpen(b.name) }.padding(vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(0.34f)) {
                    Text(b.name, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(b.kind?.label ?: "No account", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Canvas(Modifier.weight(0.36f).height(12.dp).padding(horizontal = 4.dp)) {
                    val zx = zero * size.width
                    val w = kotlin.math.abs(b.balance) / span * size.width * r
                    val r = CornerRadius(minOf(4.dp.toPx(), w / 2))
                    if (least < 0) drawLine(zeroLine, Offset(zx, -3.dp.toPx()), Offset(zx, size.height + 3.dp.toPx()), 1.dp.toPx())
                    if (w > 0f) {
                        val rect = if (b.balance < 0) Rect(zx - w, 0f, zx, size.height) else Rect(zx, 0f, zx + w, size.height)
                        val shape = if (b.balance < 0) RoundRect(rect, topLeft = r, bottomLeft = r) else RoundRect(rect, topRight = r, bottomRight = r)
                        drawPath(Path().apply { addRoundRect(shape) }, if (b.balance < 0) owed else mark)
                    }
                }
                Text(
                    formatMoney(b.balance),
                    style = MaterialTheme.typography.bodyMedium,
                    color = if (b.balance < 0) owed else MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.weight(0.3f),
                    textAlign = androidx.compose.ui.text.style.TextAlign.End,
                    maxLines = 1,
                )
            }
        }
    }
}

/** What is held, by everything or by one account, at the end of each day of the month so far. */
@Composable
fun WorthLine(month: YearMonth, values: List<Long>) {
    if (values.isEmpty()) return
    val mark = MaterialTheme.colorScheme.primary
    val axis = MaterialTheme.colorScheme.outline
    val surface = MaterialTheme.colorScheme.surface
    val style = MaterialTheme.typography.labelSmall.copy(color = MaterialTheme.colorScheme.onSurfaceVariant)
    val measurer = rememberTextMeasurer()
    var selected by remember(values) { mutableStateOf<Int?>(null) }
    val r = reveal(month)

    Column {
        Readout(selected?.let { "${month.atDay(it + 1).format(DayFormat)} · ${formatMoney(values[it])}" } ?: "Held at the end of each day: ${formatMoney(values.last())} " + if (month == YearMonth.now()) "now" else "on the last day")
        Canvas(
            Modifier
                .fillMaxWidth()
                .height(110.dp)
                .pointerInput(values) {
                    detectTapGestures {
                        selected = if (values.size < 2) 0 else Math.round(it.x / size.width * (values.size - 1)).coerceIn(0, values.lastIndex)
                    }
                },
        ) {
            val base = size.height - 16.dp.toPx()
            val lo = minOf(0L, values.min())
            val hi = maxOf(1L, values.max())
            val span = (hi - lo).toFloat()
            fun x(i: Int) = if (values.size < 2) size.width / 2 else i.toFloat() / values.lastIndex * size.width
            fun y(v: Long) = base - (v - lo) / span * (base - 8.dp.toPx())
            val zeroY = y(maxOf(lo, 0L))
            drawLine(axis, Offset(0f, zeroY), Offset(size.width, zeroY), 1.dp.toPx())
            val line = Path().apply { values.forEachIndexed { i, v -> if (i == 0) moveTo(x(i), y(v)) else lineTo(x(i), y(v)) } }
            clipRect(right = size.width * r) {
                drawPath(
                    Path().apply {
                        addPath(line)
                        lineTo(x(values.lastIndex), zeroY)
                        lineTo(x(0), zeroY)
                        close()
                    },
                    mark.copy(alpha = 0.1f),
                )
                drawPath(line, mark, style = Stroke(2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
            }
            if (r >= 1f) {
                val i = selected ?: values.lastIndex
                drawCircle(surface, 6.dp.toPx(), Offset(x(i), y(values[i])))
                drawCircle(mark, 4.dp.toPx(), Offset(x(i), y(values[i])))
            }
            label(measurer, "1", style, x(0), base + 3.dp.toPx())
            label(measurer, "${values.size}", style, x(values.lastIndex), base + 3.dp.toPx())
        }
    }
}

/** Money in and money out, month by month, side by side. */
@Composable
fun MonthPairs(rows: List<MonthTotal>) {
    val palette = series()
    val inColor = palette[2]
    val outColor = palette[0]
    val axis = MaterialTheme.colorScheme.outline
    val style = MaterialTheme.typography.labelSmall.copy(color = MaterialTheme.colorScheme.onSurfaceVariant)
    val measurer = rememberTextMeasurer()
    var selected by remember(rows) { mutableStateOf<Int?>(null) }
    val r = reveal(rows.lastOrNull()?.month)

    Column {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(10.dp).clip(RoundedCornerShape(2.dp)).background(inColor))
            Text("  In", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurface)
            Spacer(Modifier.width(16.dp))
            Box(Modifier.size(10.dp).clip(RoundedCornerShape(2.dp)).background(outColor))
            Text("  Out", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurface)
        }
        Spacer(Modifier.height(6.dp))
        Readout(
            selected?.let { "${rows[it].month.format(DateTimeFormatter.ofPattern("MMMM yyyy"))} · in ${formatMoney(rows[it].income)} · out ${formatMoney(rows[it].spent)}" }
                ?: "Tap a month for its figures",
        )
        Canvas(
            Modifier
                .fillMaxWidth()
                .height(120.dp)
                .pointerInput(rows) { detectTapGestures { selected = (it.x / (size.width.toFloat() / rows.size)).toInt().coerceIn(0, rows.lastIndex) } },
        ) {
            val base = size.height - 16.dp.toPx()
            val top = maxOf(1L, rows.maxOf { maxOf(it.income, it.spent) }) * 1.1f
            val slot = size.width / rows.size
            val bar = minOf(18.dp.toPx(), slot * 0.3f)
            val gap = 2.dp.toPx()
            fun y(v: Long) = base - v.toFloat() / top * (base - 6.dp.toPx())
            drawLine(axis, Offset(0f, base), Offset(size.width, base), 1.dp.toPx())
            rows.forEachIndexed { i, row ->
                val mid = i * slot + slot / 2
                val faded = selected != null && selected != i
                val grow = staggered(r, i, rows.size)
                column(if (faded) inColor.copy(alpha = 0.4f) else inColor, mid - bar - gap / 2, base - (base - y(row.income)) * grow, bar, base)
                column(if (faded) outColor.copy(alpha = 0.4f) else outColor, mid + gap / 2, base - (base - y(row.spent)) * grow, bar, base)
                label(measurer, row.month.format(MonthShort), style, mid, base + 3.dp.toPx())
            }
        }
    }
}

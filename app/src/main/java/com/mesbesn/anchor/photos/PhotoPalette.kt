package com.mesbesn.anchor.photos

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt

/**
 * The palette taken from a lesson's photo and the colours its quote is drawn
 * in. Pure Kotlin so it unit-tests without Android. The TypeScript twin is
 * web/lib/entryPhoto.ts; PhotoPaletteTest asserts the same cases as
 * web/scripts/check-entry-photo.mjs, so the phone and the website draw the
 * same quote in the same colours.
 */
object PhotoPalette {

    data class Rgb(val r: Double, val g: Double, val b: Double)

    /** Hex colours, as stored and synced. */
    data class Theme(
        val card: String,
        val text: String,
        val subtle: String,
        val accent: String,
        val onAccent: String,
    )

    const val PANEL_ALPHA = 0.82
    const val TEXT_CONTRAST = 4.5
    const val ACCENT_CONTRAST = 3.0
    private const val MAX_SAMPLES = 4096

    private val BLACK = Rgb(0.0, 0.0, 0.0)
    private val WHITE = Rgb(255.0, 255.0, 255.0)
    private val INK = Rgb(17.0, 17.0, 17.0)

    // ---- colour maths ------------------------------------------------------

    private fun clamp255(n: Double): Int = max(0, min(255, jsRound(n)))

    /** Math.round as JavaScript does it (halves go up), so both sides agree. */
    private fun jsRound(n: Double): Int = kotlin.math.floor(n + 0.5).toInt()

    fun toHex(c: Rgb): String =
        "#" + listOf(c.r, c.g, c.b).joinToString("") { clamp255(it).toString(16).padStart(2, '0') }

    fun parseHex(hex: String): Rgb? {
        val m = Regex("^#?([0-9a-fA-F]{6})$").find(hex.trim()) ?: return null
        val n = m.groupValues[1].toInt(16)
        return Rgb(((n shr 16) and 255).toDouble(), ((n shr 8) and 255).toDouble(), (n and 255).toDouble())
    }

    fun mix(a: Rgb, b: Rgb, t: Double) = Rgb(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t)

    private fun rounded(c: Rgb) = Rgb(clamp255(c.r).toDouble(), clamp255(c.g).toDouble(), clamp255(c.b).toDouble())

    private fun channel(c: Double): Double {
        val s = clamp255(c) / 255.0
        return if (s <= 0.03928) s / 12.92 else ((s + 0.055) / 1.055).pow(2.4)
    }

    fun luminance(c: Rgb) = 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b)

    fun contrast(a: Rgb, b: Rgb): Double {
        val la = luminance(a)
        val lb = luminance(b)
        return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)
    }

    /** HSL saturation and lightness, 0..1. */
    fun satLight(c: Rgb): Pair<Double, Double> {
        val mx = max(c.r, max(c.g, c.b)) / 255
        val mn = min(c.r, min(c.g, c.b)) / 255
        val l = (mx + mn) / 2
        if (mx == mn) return 0.0 to l
        val d = mx - mn
        val s = if (l > 0.5) d / (2 - mx - mn) else d / (mx + mn)
        return s to l
    }

    // ---- palette -----------------------------------------------------------

    private class Bucket(val n: Int, val rgb: Rgb)

    /**
     * [dominant, vibrant, muted, dark, light] from ARGB pixels (Bitmap.getPixels
     * order). Same bucketing and roles as the website's extractPalette.
     */
    fun extract(argb: IntArray): List<String> {
        val total = argb.size
        val step = max(1, total / MAX_SAMPLES)
        val counts = HashMap<Int, IntArray>()
        var i = 0
        while (i < total) {
            val p = argb[i]
            i += step
            if ((p ushr 24) < 128) continue
            val r = (p shr 16) and 255
            val g = (p shr 8) and 255
            val b = p and 255
            val key = ((r shr 4) shl 8) or ((g shr 4) shl 4) or (b shr 4)
            val acc = counts.getOrPut(key) { IntArray(4) }
            acc[0]++
            acc[1] += r
            acc[2] += g
            acc[3] += b
        }
        val buckets = counts.entries.sortedBy { it.key }.map { (_, a) ->
            Bucket(a[0], Rgb(a[1].toDouble() / a[0], a[2].toDouble() / a[0], a[3].toDouble() / a[0]))
        }
        if (buckets.isEmpty()) return listOf("#808080", "#808080", "#808080", "#333333", "#dddddd")

        fun best(score: (Bucket) -> Double): Rgb? {
            var top: Rgb? = null
            var topScore = 0.0
            for (b in buckets) {
                val s = score(b)
                if (s > topScore) {
                    topScore = s
                    top = b.rgb
                }
            }
            return top
        }

        val dominant = best { it.n.toDouble() }!!
        val vibrant = best {
            val (s, l) = satLight(it.rgb)
            if (s < 0.35 || l < 0.25 || l > 0.8) 0.0 else it.n * s * s * (1 - abs(l - 0.5))
        }
        val muted = best {
            val (s, l) = satLight(it.rgb)
            if (s < 0.35 && l >= 0.3 && l <= 0.7) it.n.toDouble() else 0.0
        }
        val dark = best { if (satLight(it.rgb).second < 0.3) it.n.toDouble() else 0.0 }
        val light = best { if (satLight(it.rgb).second > 0.7) it.n.toDouble() else 0.0 }

        return listOf(
            dominant,
            vibrant ?: dominant,
            muted ?: dominant,
            dark ?: mix(dominant, BLACK, 0.6),
            light ?: mix(dominant, WHITE, 0.6),
        ).map(::toHex)
    }

    /** A stored palette (JSON array of hex), or null if it is not one. */
    fun read(raw: String?): List<String>? {
        if (raw.isNullOrBlank()) return null
        val items = Regex("\"([^\"]*)\"").findAll(raw).map { it.groupValues[1] }.toList()
        if (items.isEmpty() || items.size > 8) return null
        val out = items.map { parseHex(it)?.let(::toHex) ?: return null }.toMutableList()
        while (out.size < 5) out.add(out[0])
        return out
    }

    fun toJson(palette: List<String>): String = palette.joinToString(",", "[", "]") { "\"$it\"" }

    // ---- theme -------------------------------------------------------------

    private fun panelContrast(fg: Rgb, card: Rgb) = min(
        contrast(fg, mix(WHITE, card, PANEL_ALPHA)),
        contrast(fg, mix(BLACK, card, PANEL_ALPHA)),
    )

    /**
     * The colours a quote is drawn in over its photo: the panel starts as the
     * dominant colour and is pushed away from the text until the contrast holds
     * against the panel laid over pure white and pure black.
     */
    fun theme(palette: List<String>?): Theme {
        fun p(i: Int, fallback: Rgb) = palette?.getOrNull(i)?.let(::parseHex) ?: fallback
        val dominant = p(0, Rgb(60.0, 72.0, 88.0))
        val vibrant = p(1, dominant)
        var accent = vibrant

        val text = if (contrast(WHITE, dominant) >= contrast(INK, dominant)) WHITE else INK
        val away = if (text == WHITE) BLACK else WHITE
        var card = dominant
        var t = 0.05
        while (panelContrast(text, card) < TEXT_CONTRAST && t <= 1.0001) {
            card = rounded(mix(dominant, away, t))
            t += 0.05
        }

        var subtle = rounded(mix(text, card, 0.3))
        t = 0.25
        while (panelContrast(subtle, card) < TEXT_CONTRAST && t >= 0) {
            subtle = rounded(mix(text, card, max(0.0, t)))
            t -= 0.05
        }

        t = 0.1
        while (contrast(accent, card) < ACCENT_CONTRAST && t <= 1.0001) {
            accent = rounded(mix(vibrant, text, t))
            t += 0.1
        }
        val onAccent = if (contrast(WHITE, accent) >= contrast(BLACK, accent)) WHITE else BLACK

        return Theme(toHex(card), toHex(text), toHex(subtle), toHex(accent), toHex(onAccent))
    }

    fun textContrast(theme: Theme) = panelContrast(parseHex(theme.text)!!, parseHex(theme.card)!!)
    fun subtleContrast(theme: Theme) = panelContrast(parseHex(theme.subtle)!!, parseHex(theme.card)!!)

    /** ARGB int for Compose / Android. */
    fun argb(hex: String): Int {
        val c = parseHex(hex) ?: return 0xFF808080.toInt()
        return (0xFF shl 24) or (c.r.roundToInt() shl 16) or (c.g.roundToInt() shl 8) or c.b.roundToInt()
    }
}

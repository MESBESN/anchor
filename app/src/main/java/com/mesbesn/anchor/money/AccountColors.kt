package com.mesbesn.anchor.money

/**
 * The colours an account's card can wear on the accounts pager. The same ten
 * as the website's ACCOUNT_COLORS in lib/money.ts; any other "#rrggbb" is a
 * custom pick. Stored on the account as text, synced, null for the default.
 */
val ACCOUNT_COLORS: List<String> = listOf(
    "#2f6fde", "#1f9d8b", "#3f9d4a", "#c9a227", "#e07b39",
    "#d64545", "#c2417e", "#7b4fd6", "#4b5563", "#1f2937",
)

/** The colour a card wears when none was picked: blue, or gold for a credit card. Matches accountColor on the website. */
fun accountColor(color: String?, kind: String): String =
    color?.let(::normalColor) ?: if (kind == "CARD") "#c9a227" else "#2f6fde"

/** "#rrggbb" in lower case, or null if [raw] is not one. */
fun normalColor(raw: String?): String? =
    raw?.trim()?.takeIf { Regex("^#[0-9a-fA-F]{6}$").matches(it) }?.lowercase()

/** 0xAARRGGBB, opaque, for Compose's Color(Long). */
fun colorArgb(hex: String): Long = 0xFF000000L or (normalColor(hex) ?: "#2f6fde").drop(1).toLong(16)

/** Mixes toward white ([amount] > 0) or black ([amount] < 0), as shade() does on the website. */
fun shade(hex: String, amount: Double): String {
    val n = (normalColor(hex) ?: "#2f6fde").drop(1).toInt(16)
    val target = if (amount > 0) 255 else 0
    fun mix(c: Int) = Math.round(c + (target - c) * Math.abs(amount)).toInt().coerceIn(0, 255)
    val r = mix((n shr 16) and 255)
    val g = mix((n shr 8) and 255)
    val b = mix(n and 255)
    return "#%02x%02x%02x".format(r, g, b)
}

/** From hue (0..360), saturation and value (0..1): the custom picker's two sliders. */
fun hsvColor(hue: Float, saturation: Float, value: Float): String {
    val h = ((hue % 360f) + 360f) % 360f / 60f
    val c = value * saturation
    val x = c * (1 - Math.abs(h % 2 - 1))
    val (r, g, b) = when (h.toInt()) {
        0 -> Triple(c, x, 0f)
        1 -> Triple(x, c, 0f)
        2 -> Triple(0f, c, x)
        3 -> Triple(0f, x, c)
        4 -> Triple(x, 0f, c)
        else -> Triple(c, 0f, x)
    }
    val m = value - c
    fun byte(v: Float) = Math.round((v + m) * 255).coerceIn(0, 255)
    return "#%02x%02x%02x".format(byte(r), byte(g), byte(b))
}

/** What an account owes: a card below zero, or any account gone negative. */
fun accountDebt(balance: Long): Long = if (balance < 0) -balance else 0L

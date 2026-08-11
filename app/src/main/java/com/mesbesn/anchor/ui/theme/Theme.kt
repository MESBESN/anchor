package com.mesbesn.anchor.ui.theme

import android.app.Activity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat

// The palette the website uses, ported one value at a time:
// #472F26 brown ink, #BBD3E0 azure, #FEF0B6 yellow, on white paper.
//
// The rule that shaped it holds here too. Both brand accents are pale washes —
// the yellow is 1.14:1 on white and the azure 1.55:1 — so neither can ever
// carry text or label a button. They are surfaces you put dark glyphs on. The
// yellow behind a passage is a highlighter at 10.78:1, which is the gesture
// this whole product is about; the azure deepened to #3D6F8E is what carries
// accent-coloured text.
//
// Dark is a second ramp, not an inversion: the canvas is a dark brown rather
// than neutral black, because against a neutral dark the yellow stops reading
// as a highlighter and starts reading as a warning.

/**
 * Semantic colours, resolved per theme. Screens read these rather than the raw
 * values, which is what lets one component render correctly in both themes.
 */
@Immutable
data class AnchorColors(
    val canvas: Color,
    val surface: Color,
    val surfaceElevated: Color,
    val surfaceHover: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val textMuted: Color,
    val textInverse: Color,
    val borderSubtle: Color,
    val borderDefault: Color,
    val borderStrong: Color,
    /** The strong fill: primary buttons. Brown on paper, yellow at night. */
    val ink: Color,
    val inkHover: Color,
    /** Shapes only — rails, bars, dots, fills. Never text. */
    val accent: Color,
    val accentHover: Color,
    /** The readable accent. Every accent-coloured glyph uses this. */
    val accentInk: Color,
    val accentMuted: Color,
    val accentBorder: Color,
    /** Text drawn on top of [accent]. Dark in both themes, because accent is pale in both. */
    val onAccent: Color,
    val highlight: Color,
    val onHighlight: Color,
    val success: Color,
    val warning: Color,
    val error: Color,
    val info: Color,
    val isDark: Boolean,
)

val LightColors = AnchorColors(
    canvas = Color(0xFFFFFFFF),
    surface = Color(0xFFFEFAEA),
    surfaceElevated = Color(0xFFFDF6DD),
    surfaceHover = Color(0xFFFBF1CF),
    textPrimary = Color(0xFF472F26),
    textSecondary = Color(0xFF6F4E41),
    textMuted = Color(0xFF8A6555),
    textInverse = Color(0xFFFFFFFF),
    borderSubtle = Color(0xFFF5EAD2),
    borderDefault = Color(0xFFE8DCC2),
    borderStrong = Color(0xFFD3BFA2),
    ink = Color(0xFF472F26),
    inkHover = Color(0xFF5C3F34),
    accent = Color(0xFFBBD3E0),
    accentHover = Color(0xFFA3C3D5),
    accentInk = Color(0xFF3D6F8E),
    accentMuted = Color(0xFFBBD3E0).copy(alpha = 0.35f),
    accentBorder = Color(0xFF3D6F8E).copy(alpha = 0.40f),
    onAccent = Color(0xFF472F26),
    highlight = Color(0xFFFEF0B6),
    onHighlight = Color(0xFF472F26),
    success = Color(0xFF3F6B2C),
    warning = Color(0xFF8A5A0F),
    error = Color(0xFFA33A29),
    info = Color(0xFF3D6F8E),
    isDark = false,
)

val DarkColors = AnchorColors(
    canvas = Color(0xFF16100D),
    surface = Color(0xFF1E1713),
    surfaceElevated = Color(0xFF291F19),
    surfaceHover = Color(0xFF33271F),
    textPrimary = Color(0xFFF2E7D8),
    textSecondary = Color(0xFFCBB9A6),
    textMuted = Color(0xFFA4907E),
    // Inverse means "on top of ink", and ink is the yellow here.
    textInverse = Color(0xFF2A1D15),
    borderSubtle = Color(0xFF241C17),
    borderDefault = Color(0xFF362A22),
    borderStrong = Color(0xFF4D3D32),
    ink = Color(0xFFFEF0B6),
    inkHover = Color(0xFFF7E49C),
    // Unchanged from light on purpose: the azure stays a pale wash, so glyphs
    // drawn on it stay dark in both themes (7.93:1 either way).
    accent = Color(0xFFBBD3E0),
    accentHover = Color(0xFFCFE1EB),
    accentInk = Color(0xFF9CC3DA),
    accentMuted = Color(0xFFBBD3E0).copy(alpha = 0.16f),
    accentBorder = Color(0xFFBBD3E0).copy(alpha = 0.40f),
    onAccent = Color(0xFF472F26),
    // Dimmed from the full #FEF0B6, which measures 16.5:1 against this canvas
    // and glares. This still takes dark text at 11.4:1.
    highlight = Color(0xFFE9D79A),
    onHighlight = Color(0xFF2A1D15),
    success = Color(0xFF8FBF72),
    warning = Color(0xFFE2B268),
    error = Color(0xFFE08A72),
    info = Color(0xFF9CC3DA),
    isDark = true,
)

private val LocalAnchorColors = staticCompositionLocalOf { LightColors }

object AnchorTheme {
    val colors: AnchorColors
        @Composable
        @ReadOnlyComposable
        get() = LocalAnchorColors.current
}

/** What the user picked. System is the default, since most people never look. */
enum class ThemePreference { SYSTEM, LIGHT, DARK }

private fun AnchorColors.toMaterialScheme() = if (isDark) {
    darkColorScheme(
        primary = ink,
        onPrimary = textInverse,
        primaryContainer = accentMuted,
        onPrimaryContainer = textPrimary,
        secondary = accent,
        onSecondary = onAccent,
        background = canvas,
        onBackground = textPrimary,
        surface = surface,
        onSurface = textPrimary,
        surfaceVariant = surfaceElevated,
        onSurfaceVariant = textSecondary,
        outline = borderStrong,
        outlineVariant = borderDefault,
        error = error,
        onError = canvas,
    )
} else {
    lightColorScheme(
        primary = ink,
        onPrimary = textInverse,
        primaryContainer = accentMuted,
        onPrimaryContainer = textPrimary,
        secondary = accent,
        onSecondary = onAccent,
        background = canvas,
        onBackground = textPrimary,
        surface = surface,
        onSurface = textPrimary,
        surfaceVariant = surfaceElevated,
        onSurfaceVariant = textSecondary,
        outline = borderStrong,
        outlineVariant = borderDefault,
        error = error,
        onError = Color(0xFFFFFFFF),
    )
}

// Serif is the user's own words — quotes, reflections, page titles. Sans is the
// app talking. That split is the load-bearing typographic decision and it
// carries over from the web unchanged; only the delivery differs, since these
// are the platform families rather than Fraunces and Figtree.
val QuoteStyle = TextStyle(
    fontFamily = FontFamily.Serif,
    fontSize = 24.sp,
    lineHeight = 34.sp,
    fontWeight = FontWeight.Normal,
    letterSpacing = 0.sp,
)

val QuoteStyleSmall = TextStyle(
    fontFamily = FontFamily.Serif,
    fontSize = 17.sp,
    lineHeight = 25.sp,
    fontWeight = FontWeight.Normal,
)

private val AnchorTypography = Typography(
    displaySmall = TextStyle(
        fontFamily = FontFamily.Serif,
        fontSize = 30.sp,
        lineHeight = 38.sp,
        fontWeight = FontWeight.Normal,
    ),
    titleLarge = TextStyle(fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.Medium),
    titleMedium = TextStyle(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.Medium),
    bodyLarge = TextStyle(fontSize = 16.sp, lineHeight = 24.sp),
    bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 20.sp),
    labelLarge = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.Medium, letterSpacing = 0.4.sp),
    labelSmall = TextStyle(fontSize = 11.sp, fontWeight = FontWeight.Medium, letterSpacing = 0.8.sp),
)

@Composable
fun AnchorTheme(
    preference: ThemePreference = ThemePreference.SYSTEM,
    content: @Composable () -> Unit,
) {
    val dark = when (preference) {
        ThemePreference.SYSTEM -> isSystemInDarkTheme()
        ThemePreference.LIGHT -> false
        ThemePreference.DARK -> true
    }
    val colors = if (dark) DarkColors else LightColors

    val activity = LocalContext.current as? Activity
    if (activity != null) {
        SideEffect {
            // Light status bar icons are the dark ones — the flag names the
            // background, not the icons. On the white canvas we need them dark.
            WindowCompat.getInsetsController(activity.window, activity.window.decorView)
                .isAppearanceLightStatusBars = !dark
        }
    }

    CompositionLocalProvider(LocalAnchorColors provides colors) {
        MaterialTheme(
            colorScheme = colors.toMaterialScheme(),
            typography = AnchorTypography,
            content = content,
        )
    }
}

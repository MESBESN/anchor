package com.mesbesn.anchor.ui.theme

import android.app.Activity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat

// A warm, ink-dark palette. The app is mostly read at the edges of the day, so
// it stays dark in both system themes rather than flipping to white.
val Ink = Color(0xFF121110)
val InkRaised = Color(0xFF1C1A18)
val InkHigh = Color(0xFF262320)
val Gold = Color(0xFFD9A441)
val GoldSoft = Color(0xFF6B5320)
val Cream = Color(0xFFEDE6DA)
val CreamMuted = Color(0xFF9A9086)
val Ember = Color(0xFFCC7351)

private val AnchorColors = darkColorScheme(
    primary = Gold,
    onPrimary = Ink,
    primaryContainer = GoldSoft,
    onPrimaryContainer = Cream,
    secondary = Ember,
    onSecondary = Ink,
    background = Ink,
    onBackground = Cream,
    surface = InkRaised,
    onSurface = Cream,
    surfaceVariant = InkHigh,
    onSurfaceVariant = CreamMuted,
    outline = Color(0xFF3A3531),
    outlineVariant = Color(0xFF2A2724),
    error = Color(0xFFE0715C),
)

/** Quotes are set in a serif; everything else stays in the system sans. */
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
    @Suppress("UNUSED_PARAMETER") darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    val view = LocalContext.current as? Activity
    if (view != null) {
        SideEffect {
            WindowCompat.getInsetsController(view.window, view.window.decorView)
                .isAppearanceLightStatusBars = false
        }
    }
    MaterialTheme(
        colorScheme = AnchorColors,
        typography = AnchorTypography,
        content = content,
    )
}

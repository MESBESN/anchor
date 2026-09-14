package com.mesbesn.anchor.ui.theme

import android.app.Activity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import com.mesbesn.anchor.settings.ThemeChoice

// Two ramps, one palette.
//
// The dark one came first and is still the default: the app is mostly read at
// the edges of the day. But "mostly" was being enforced as "always", and the
// website has offered System / Light / Dark since it grew a settings page.
//
// The light ramp is not invented here. Every value is a token from
// design-system/MASTER.md, which is itself derived from web/app/globals.css --
// white paper, brown ink, and two pale washes. Warmth comes from the yellowed
// surfaces and the serif, never from tinting the canvas, which is why the
// background is #ffffff and the cards are not.
//
// The rule that survives the port intact: pale accents are surfaces, never
// ink. Azure at 1.55:1 cannot carry text, so it is a shape or a fill and the
// readable azure is a different token.
val Ink = Color(0xFF121110)
val InkRaised = Color(0xFF1C1A18)
val InkHigh = Color(0xFF262320)
val Gold = Color(0xFFD9A441)
val GoldSoft = Color(0xFF6B5320)
val Cream = Color(0xFFEDE6DA)
val CreamMuted = Color(0xFF9A9086)
val Ember = Color(0xFFCC7351)

// ---- light, from design-system/MASTER.md --------------------------------

val Canvas = Color(0xFFFFFFFF)
val Surface = Color(0xFFFEFAEA)
val SurfaceElevated = Color(0xFFFDF6DD)
val TextPrimary = Color(0xFF472F26)
val TextSecondary = Color(0xFF6F4E41)
val TextMuted = Color(0xFF8A6555)
val BorderSubtle = Color(0xFFF5EAD2)
val BorderDefault = Color(0xFFE8DCC2)
val AccentInk = Color(0xFF3D6F8E)
val Highlight = Color(0xFFFEF0B6)
val ErrorInk = Color(0xFFA33A29)

private val AnchorLightColors = lightColorScheme(
    primary = AccentInk,
    onPrimary = Canvas,
    primaryContainer = Highlight,
    onPrimaryContainer = TextPrimary,
    secondary = TextSecondary,
    onSecondary = Canvas,
    background = Canvas,
    onBackground = TextPrimary,
    surface = Surface,
    onSurface = TextPrimary,
    surfaceVariant = SurfaceElevated,
    onSurfaceVariant = TextSecondary,
    outline = BorderDefault,
    outlineVariant = BorderSubtle,
    error = ErrorInk,
)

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

/**
 * [choice] is what you asked for; System is what the device says.
 *
 * The status bar icons have to be told which way round they are, and getting
 * that wrong is the one theme bug nobody reports because it looks like the
 * phone's fault: light icons on a white bar are simply invisible.
 */
@Composable
fun AnchorTheme(
    choice: ThemeChoice = ThemeChoice.DARK,
    content: @Composable () -> Unit,
) {
    val dark = when (choice) {
        ThemeChoice.DARK -> true
        ThemeChoice.LIGHT -> false
        ThemeChoice.SYSTEM -> isSystemInDarkTheme()
    }

    val view = LocalContext.current as? Activity
    if (view != null) {
        SideEffect {
            WindowCompat.getInsetsController(view.window, view.window.decorView)
                .isAppearanceLightStatusBars = !dark
        }
    }
    MaterialTheme(
        colorScheme = if (dark) AnchorColors else AnchorLightColors,
        typography = AnchorTypography,
        content = content,
    )
}

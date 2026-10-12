package com.mesbesn.anchor.ui.theme

import android.app.Activity
import android.graphics.drawable.ColorDrawable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import com.mesbesn.anchor.R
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
val GoldSoft = Color(0xFF6B5320)
val Cream = Color(0xFFEDE6DA)
val CreamMuted = Color(0xFF9A9086)
val Ember = Color(0xFFCC7351)

// Gold is two things. As a fill -- the plus, a ticked habit, a primary
// button -- it is the same bright gold in both themes, with dark ink on it and
// a darker lip under it. As ink on a surface it has to be read, and bright
// gold on cream is 2.2:1, so text and lines take the scheme's primary: the
// same gold at night, a deep one by day.
val GoldFace = Color(0xFFD9A441)
val GoldLip = Color(0xFFA87A2A)
val OnGold = Ink

/** Gold as ink: readable on the surface it sits on, in either theme. */
val Gold: Color
    @Composable @ReadOnlyComposable get() = MaterialTheme.colorScheme.primary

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
val GoldInk = Color(0xFF8F6310)

// Every role is set, light and dark. Material fills any role left out with
// its own baseline -- which is how every dialog came to be lavender.
private val AnchorLightColors = lightColorScheme(
    primary = GoldInk,
    onPrimary = Canvas,
    primaryContainer = Highlight,
    onPrimaryContainer = TextPrimary,
    secondary = TextSecondary,
    onSecondary = Canvas,
    secondaryContainer = Highlight,
    onSecondaryContainer = TextPrimary,
    tertiary = Color(0xFF2F7048),
    onTertiary = Canvas,
    tertiaryContainer = Color(0xFFDDF0E2),
    onTertiaryContainer = Color(0xFF1D4A2E),
    background = Canvas,
    onBackground = TextPrimary,
    surface = Surface,
    onSurface = TextPrimary,
    surfaceVariant = SurfaceElevated,
    onSurfaceVariant = TextSecondary,
    surfaceTint = Color.Transparent,
    surfaceBright = Canvas,
    surfaceDim = SurfaceElevated,
    surfaceContainerLowest = Canvas,
    surfaceContainerLow = Color(0xFFFFFDF5),
    surfaceContainer = Surface,
    surfaceContainerHigh = SurfaceElevated,
    surfaceContainerHighest = Color(0xFFFAF0D0),
    inverseSurface = TextPrimary,
    inverseOnSurface = Surface,
    inversePrimary = GoldFace,
    outline = BorderDefault,
    outlineVariant = BorderSubtle,
    error = ErrorInk,
    onError = Canvas,
    errorContainer = Color(0xFFFBE3DC),
    onErrorContainer = Color(0xFF7A2A1D),
    scrim = Color.Black,
)

private val AnchorColors = darkColorScheme(
    primary = GoldFace,
    onPrimary = Ink,
    primaryContainer = GoldSoft,
    onPrimaryContainer = Cream,
    secondary = Ember,
    onSecondary = Ink,
    secondaryContainer = GoldSoft,
    onSecondaryContainer = Cream,
    tertiary = Color(0xFF6DB585),
    onTertiary = Ink,
    tertiaryContainer = Color(0xFF1F3A28),
    onTertiaryContainer = Color(0xFFCDE8D5),
    background = Ink,
    onBackground = Cream,
    surface = InkRaised,
    onSurface = Cream,
    surfaceVariant = InkHigh,
    onSurfaceVariant = CreamMuted,
    surfaceTint = Color.Transparent,
    surfaceBright = Color(0xFF34302B),
    surfaceDim = Ink,
    surfaceContainerLowest = Color(0xFF0D0C0B),
    surfaceContainerLow = Color(0xFF171513),
    surfaceContainer = InkRaised,
    surfaceContainerHigh = InkHigh,
    surfaceContainerHighest = Color(0xFF2F2B27),
    inverseSurface = Cream,
    inverseOnSurface = Ink,
    inversePrimary = GoldInk,
    outline = Color(0xFF3A3531),
    outlineVariant = Color(0xFF2A2724),
    error = Color(0xFFE0715C),
    onError = Ink,
    errorContainer = Color(0xFF4A241C),
    onErrorContainer = Color(0xFFF6C1B4),
    scrim = Color.Black,
)

// The web's two faces, bundled so the phone finally matches it. Fraunces is
// set soft -- its SOFT axis rounds the terminals -- which is most of what
// makes a serif feel friendly rather than formal.
@OptIn(ExperimentalTextApi::class)
private fun fraunces(weight: Int) = Font(
    R.font.fraunces,
    weight = FontWeight(weight),
    variationSettings = FontVariation.Settings(
        FontVariation.weight(weight),
        FontVariation.Setting("SOFT", 100f),
        FontVariation.Setting("WONK", 0f),
        FontVariation.Setting("opsz", 36f),
    ),
)

@OptIn(ExperimentalTextApi::class)
private fun figtree(weight: Int) = Font(
    R.font.figtree,
    weight = FontWeight(weight),
    variationSettings = FontVariation.Settings(FontVariation.weight(weight)),
)

val Fraunces = FontFamily(fraunces(400), fraunces(500), fraunces(600), fraunces(700))
val Figtree = FontFamily(figtree(400), figtree(500), figtree(600), figtree(700), figtree(800))

/** Quotes are set in the serif; everything that is not a title is Figtree. */
val QuoteStyle = TextStyle(
    fontFamily = Fraunces,
    fontSize = 24.sp,
    lineHeight = 34.sp,
    fontWeight = FontWeight.Normal,
    letterSpacing = 0.sp,
)

val QuoteStyleSmall = TextStyle(
    fontFamily = Fraunces,
    fontSize = 17.sp,
    lineHeight = 25.sp,
    fontWeight = FontWeight.Normal,
)

private fun serif(size: Int, line: Int, weight: FontWeight = FontWeight.Medium) =
    TextStyle(fontFamily = Fraunces, fontSize = size.sp, lineHeight = line.sp, fontWeight = weight)

private fun sans(size: Int, line: Int, weight: FontWeight = FontWeight.Normal, spacing: Double = 0.0) =
    TextStyle(fontFamily = Figtree, fontSize = size.sp, lineHeight = line.sp, fontWeight = weight, letterSpacing = spacing.sp)

// Every style is set, so nothing falls back to Roboto.
private val AnchorTypography = Typography(
    displayLarge = serif(48, 56),
    displayMedium = serif(38, 46),
    displaySmall = serif(30, 38),
    headlineLarge = serif(30, 38),
    headlineMedium = serif(26, 34),
    headlineSmall = serif(22, 30),
    titleLarge = serif(20, 26),
    titleMedium = sans(16, 22, FontWeight.SemiBold),
    titleSmall = sans(14, 20, FontWeight.SemiBold),
    bodyLarge = sans(16, 24),
    bodyMedium = sans(14, 20),
    bodySmall = sans(12, 17),
    labelLarge = sans(14, 20, FontWeight.Bold, 0.2),
    labelMedium = sans(12, 16, FontWeight.SemiBold, 0.3),
    labelSmall = sans(12, 16, FontWeight.SemiBold, 0.2),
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

    val colors = if (dark) AnchorColors else AnchorLightColors
    val view = LocalContext.current as? Activity
    if (view != null) {
        SideEffect {
            WindowCompat.getInsetsController(view.window, view.window.decorView).apply {
                isAppearanceLightStatusBars = !dark
                isAppearanceLightNavigationBars = !dark
            }
            // The window shows through for a frame on every transition; left
            // at the manifest's ink, light mode blinks dark.
            view.window.setBackgroundDrawable(ColorDrawable(colors.background.toArgb()))
        }
    }
    MaterialTheme(
        colorScheme = colors,
        typography = AnchorTypography,
        content = content,
    )
}

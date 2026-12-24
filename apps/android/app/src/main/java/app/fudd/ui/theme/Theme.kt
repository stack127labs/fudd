package app.fudd.ui.theme

import androidx.compose.foundation.text.selection.LocalTextSelectionColors
import androidx.compose.foundation.text.selection.TextSelectionColors
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.sp
import app.fudd.R

/** Colour tokens and literal colours from design/android-dark.html and android-light.html. */
@Immutable
data class FuddColors(
    val isDark: Boolean,
    val bg: Color,
    val editor: Color,
    val card: Color,
    val tonal: Color,
    val key: Color,
    val ink: Color,
    val mute: Color,
    val line: Color,
    val brand: Color,
    val danger: Color,
    val dangerBg: Color,
    // literal colours next to the tokens
    val pillText: Color,
    val metaText: Color,
    val metaBorder: Color,
    val chip: Color,
    val chipOnText: Color,
    val handle: Color,
    val sumLabel: Color,
    val facts: Color,
    val badgeText: Color,
    val scrim: Color,
    val fieldBorder: Color,
    val rowShadow: Color,
    /** Category dot: [dotMix] of the category colour on [dotBase]. */
    val dotBase: Color,
    val dotMix: Float,
)

val DarkColors = FuddColors(
    isDark = true,
    bg = Color(0xFF1A1411),
    editor = Color(0xFF271D18),
    card = Color(0xFF3A2A21),
    tonal = Color(0xFF4A3328),
    key = Color(0xFF2A201B),
    ink = Color(0xFFF5E6DE),
    mute = Color(0xFFA68F85),
    line = Color(0xFF3A2D27),
    brand = Color(0xFFF25C05),
    danger = Color(0xFFFFB4AB),
    dangerBg = Color(0xFF5A1B15),
    pillText = Color(0xFFDCC6BC),
    metaText = Color(0xFFDCC6BC),
    metaBorder = Color(0xFF5A463C),
    chip = Color(0xFF3A2B24),
    chipOnText = Color(0xFF241915),
    handle = Color(0xFF5A463C),
    sumLabel = Color(0xFFCBB1A5),
    facts = Color(0xFFDCC6BC),
    badgeText = Color(0xFFCBB1A5),
    scrim = Color(0x99000000),
    fieldBorder = Color(0xFF5A463C),
    rowShadow = Color(0x73000000),
    dotBase = Color(0xFF1A1411),
    dotMix = 0.30f,
)

val LightColors = FuddColors(
    isDark = false,
    bg = Color(0xFFFFFBF9),
    editor = Color(0xFFFFEEE5),
    card = Color(0xFFFFE4D6),
    tonal = Color(0xFFFFDBCB),
    key = Color(0xFFFCEDE5),
    ink = Color(0xFF241915),
    mute = Color(0xFF8A756B),
    line = Color(0xFFF3E3DA),
    brand = Color(0xFFF25C05),
    danger = Color(0xFFB3261E),
    dangerBg = Color(0xFFFFDAD4),
    pillText = Color(0xFF5A4136),
    metaText = Color(0xFF5A4136),
    metaBorder = Color(0xFFEBCFC1),
    chip = Color(0xFFFFFBF9),
    chipOnText = Color(0xFFFFFFFF),
    handle = Color(0xFFE7CBBD),
    sumLabel = Color(0xFF7A5E51),
    facts = Color(0xFF5A4136),
    badgeText = Color(0xFF7A5E51),
    scrim = Color(0x73241915),
    fieldBorder = Color(0xFFE3C9BC),
    rowShadow = Color(0x1F5A321E),
    dotBase = Color(0xFFFFFFFF),
    dotMix = 0.20f,
)

/** CSS color-mix(in srgb, c p%, base): straight interpolation of the sRGB components. */
fun mixSrgb(base: Color, c: Color, fraction: Float): Color = Color(
    red = base.red + (c.red - base.red) * fraction,
    green = base.green + (c.green - base.green) * fraction,
    blue = base.blue + (c.blue - base.blue) * fraction,
    alpha = 1f,
)

fun FuddColors.dot(category: Color): Color = mixSrgb(dotBase, category, dotMix)

/** "#F0803C" -> Color. Falls back to the "Other" grey on bad input. */
fun parseHex(hex: String): Color {
    val clean = hex.removePrefix("#")
    val v = clean.toLongOrNull(16)
    return if (clean.length == 6 && v != null) Color(0xFF000000 or v) else Color(0xFF9A8F8A)
}

val LocalFuddColors = staticCompositionLocalOf { DarkColors }

object Fudd {
    val colors: FuddColors
        @Composable @ReadOnlyComposable get() = LocalFuddColors.current
}

@OptIn(ExperimentalTextApi::class)
val Manrope = FontFamily(
    listOf(400, 500, 600, 700, 800).map { w ->
        Font(
            resId = R.font.manrope,
            weight = FontWeight(w),
            variationSettings = FontVariation.Settings(FontVariation.weight(w)),
        )
    },
)

/** Text style helper: Manrope with tabular figures, sizes in CSS px as sp. */
fun fudd(
    size: Int,
    weight: Int,
    color: Color = Color.Unspecified,
    lineHeight: Float? = null,
    letterSpacing: TextUnit = TextUnit.Unspecified,
): TextStyle = TextStyle(
    fontFamily = Manrope,
    fontSize = size.sp,
    fontWeight = FontWeight(weight),
    color = color,
    letterSpacing = letterSpacing,
    fontFeatureSettings = "tnum",
    lineHeight = if (lineHeight != null) (size * lineHeight).sp else TextUnit.Unspecified,
    lineHeightStyle = if (lineHeight != null) {
        LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None, LineHeightStyle.Mode.Fixed)
    } else {
        null
    },
)

private fun scheme(c: FuddColors): ColorScheme {
    val base = if (c.isDark) darkColorScheme() else lightColorScheme()
    val onBrand = Color.White
    return base.copy(
        primary = c.brand,
        onPrimary = onBrand,
        primaryContainer = c.tonal,
        onPrimaryContainer = c.ink,
        inversePrimary = c.brand,
        secondary = c.brand,
        onSecondary = onBrand,
        secondaryContainer = c.tonal,
        onSecondaryContainer = c.ink,
        tertiary = c.brand,
        onTertiary = onBrand,
        tertiaryContainer = c.tonal,
        onTertiaryContainer = c.ink,
        background = c.bg,
        onBackground = c.ink,
        surface = c.bg,
        onSurface = c.ink,
        surfaceVariant = c.key,
        onSurfaceVariant = c.mute,
        surfaceTint = c.brand,
        inverseSurface = c.ink,
        inverseOnSurface = c.bg,
        error = c.danger,
        onError = c.dangerBg,
        errorContainer = c.dangerBg,
        onErrorContainer = c.danger,
        outline = c.metaBorder,
        outlineVariant = c.line,
        scrim = Color.Black,
        surfaceBright = c.editor,
        surfaceDim = c.bg,
        surfaceContainerLowest = c.bg,
        surfaceContainerLow = c.editor,
        surfaceContainer = c.editor,
        surfaceContainerHigh = c.editor,
        surfaceContainerHighest = c.card,
    )
}

private val ManropeTypography: Typography = Typography().let { t ->
    fun TextStyle.m() = copy(fontFamily = Manrope)
    Typography(
        displayLarge = t.displayLarge.m(), displayMedium = t.displayMedium.m(), displaySmall = t.displaySmall.m(),
        headlineLarge = t.headlineLarge.m(), headlineMedium = t.headlineMedium.m(), headlineSmall = t.headlineSmall.m(),
        titleLarge = t.titleLarge.m(), titleMedium = t.titleMedium.m(), titleSmall = t.titleSmall.m(),
        bodyLarge = t.bodyLarge.m(), bodyMedium = t.bodyMedium.m(), bodySmall = t.bodySmall.m(),
        labelLarge = t.labelLarge.m(), labelMedium = t.labelMedium.m(), labelSmall = t.labelSmall.m(),
    )
}

@Composable
fun FuddTheme(dark: Boolean, content: @Composable () -> Unit) {
    val colors = if (dark) DarkColors else LightColors
    val selection = TextSelectionColors(handleColor = colors.brand, backgroundColor = colors.brand.copy(alpha = 0.35f))
    MaterialTheme(colorScheme = scheme(colors), typography = ManropeTypography) {
        CompositionLocalProvider(
            LocalFuddColors provides colors,
            LocalTextSelectionColors provides selection,
            content = content,
        )
    }
}

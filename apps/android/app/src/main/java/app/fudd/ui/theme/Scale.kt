package app.fudd.ui.theme

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density

/** The mockups are drawn for a phone this many units wide. */
private const val DESIGN_WIDTH = 360f

/** Tablets stop growing here. */
private const val MAX_SCALE = 1.4f

/** The device's own density, for system pickers that should keep their normal size. */
val LocalSystemDensity = staticCompositionLocalOf<Density> { error("DesignScale is missing") }

/**
 * Makes the screen [DESIGN_WIDTH] units wide on every phone, so sizes keep the proportions
 * of the mockups. Without it a wide phone shows everything smaller than drawn.
 * The short side is used, so turning the phone does not change the scale.
 * Text never goes below the drawn size; a larger system font setting still applies.
 */
@Composable
fun DesignScale(content: @Composable () -> Unit) {
    val system = LocalDensity.current
    val scale = (LocalConfiguration.current.smallestScreenWidthDp / DESIGN_WIDTH).coerceIn(1f, MAX_SCALE)
    val scaled = Density(system.density * scale, maxOf(system.fontScale, 1f))
    CompositionLocalProvider(LocalSystemDensity provides system, LocalDensity provides scaled, content = content)
}

/** Shows [content] at the device's own size. */
@Composable
fun SystemScale(content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalDensity provides LocalSystemDensity.current, content = content)
}

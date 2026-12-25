package app.fudd.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp

/**
 * The inline SVG icons of the mockups (24-unit viewBox, round caps and joins, stroke 2),
 * built from the same path data so they match exactly.
 */
object FuddIcons {
    private fun stroked(name: String, d: String, stroke: Float = 2f): ImageVector =
        ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f).addPath(
            pathData = addPathNodes(d),
            fill = null,
            stroke = SolidColor(Color.Black),
            strokeLineWidth = stroke,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        ).build()

    private fun filled(name: String, d: String): ImageVector =
        ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f).addPath(
            pathData = addPathNodes(d),
            fill = SolidColor(Color.Black),
        ).build()

    val Gear = filled(
        "gear",
        "M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z",
    )
    val Back = stroked("back", "M19 12H5M11 6l-6 6 6 6")
    val Left = stroked("left", "M15 5l-7 7 7 7")
    val Right = stroked("right", "M9 5l7 7-7 7")
    val Check = stroked("check", "M5 12.5l4.5 4.5L19 7.5", stroke = 2.6f)
    val Backspace = stroked("bksp", "M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1zM12 9.5l5 5M17 9.5l-5 5")
    val Pen = stroked("pen", "M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4")
    val Trash = stroked("trash", "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6")
    val Plus = stroked("plus", "M12 5v14M5 12h14")
    val Calendar = stroked("cal", "M5 6h14v14H5zM5 10h14M9 3v4M15 3v4")
    val Note = stroked("note", "M5 7h14M5 12h14M5 17h9")

    // Theme button (the one control not in the mockups), drawn in the same stroke style.
    val Sun = stroked(
        "sun",
        "M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.28 5.28l1.42 1.42M17.3 17.3l1.42 1.42M5.28 18.72l1.42-1.42M17.3 6.7l1.42-1.42",
    )
    // Update button on the home screen, shown only when the server has a newer build.
    val Download = stroked("download", "M12 4v11M7 10.5l5 5 5-5M5 20h14")
    val Moon = stroked("moon", "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z")

    // Sign out, after the theme button on Categories: an open door frame with an arrow leaving it.
    val SignOut = stroked("signout", "M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9")
}

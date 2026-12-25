package app.fudd.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.layout.FirstBaseline
import androidx.compose.ui.layout.LastBaseline
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.fudd.data.Haptics
import app.fudd.data.Toasts
import app.fudd.logic.Currency
import app.fudd.ui.theme.Fudd
import app.fudd.ui.theme.dot
import app.fudd.ui.theme.fudd
import app.fudd.ui.theme.parseHex
import kotlin.math.roundToInt
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** `.ibtn`: 44dp circle with a 22dp icon. */
@Composable
fun IconCircle(
    icon: ImageVector,
    contentDescription: String?,
    modifier: Modifier = Modifier,
    background: Color = Color.Transparent,
    tint: Color = Fudd.colors.ink,
    onClick: (() -> Unit)? = null,
) {
    Box(
        modifier
            .size(44.dp)
            .clip(CircleShape)
            .background(background)
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, contentDescription, Modifier.size(22.dp), tint = tint)
    }
}

private const val ASCENT_EM = 1.066f // Manrope hhea/typo ascender 2132 / 2000
private const val CONTENT_EM = 1.366f // ascender + descender (600) / 2000

/**
 * A CSS line box: height = [lineHeight], glyphs placed with CSS half-leading, even when the
 * line height is smaller than the font (Compose would otherwise grow the box to fit the font).
 */
fun Modifier.lineBox(fontSize: TextUnit, lineHeight: TextUnit): Modifier = layout { measurable, constraints ->
    val p = measurable.measure(constraints.copy(minHeight = 0, maxHeight = Constraints.Infinity))
    val em = fontSize.toPx()
    val lh = lineHeight.toPx()
    val baselineInBox = em * ASCENT_EM + (lh - em * CONTENT_EM) / 2f
    val b = p[FirstBaseline].let { if (it == androidx.compose.ui.layout.AlignmentLine.Unspecified) 0 else it }
    val base = baselineInBox.roundToInt()
    layout(p.width, lh.roundToInt(), mapOf(FirstBaseline to base, LastBaseline to base)) {
        p.place(0, base - b)
    }
}

/** Single-line text whose style may carry a CSS line height smaller than the font. */
@Composable
fun CssText(
    text: String,
    style: TextStyle,
    modifier: Modifier = Modifier,
    overflow: TextOverflow = TextOverflow.Clip,
) {
    val lh = style.lineHeight
    if (!lh.isSp) {
        Text(text, modifier, style = style, maxLines = 1, softWrap = false, overflow = overflow)
    } else {
        Text(
            text,
            modifier.lineBox(style.fontSize, lh),
            style = style.copy(lineHeight = TextUnit.Unspecified, lineHeightStyle = null),
            maxLines = 1,
            softWrap = false,
            overflow = overflow,
        )
    }
}

/** `.handle`: 32x4 bar, margin 10 auto 8. */
@Composable
fun Handle(modifier: Modifier = Modifier) {
    Box(
        modifier
            .padding(top = 10.dp, bottom = 8.dp)
            .size(32.dp, 4.dp)
            .clip(RoundedCornerShape(2.dp))
            .background(Fudd.colors.handle),
    )
}

/** `.dot`: category emoji on its tinted circle. */
@Composable
fun CategoryDot(emoji: String, color: String, size: Int, emojiSize: Int, modifier: Modifier = Modifier) {
    val c = Fudd.colors
    Box(
        modifier
            .size(size.dp)
            .clip(CircleShape)
            .background(c.dot(parseHex(color))),
        contentAlignment = Alignment.Center,
    ) {
        Text(emoji, style = fudd(emojiSize, 400, c.ink), maxLines = 1)
    }
}

/**
 * CSS `box-shadow: 0 [dy] [blur] [color]` behind a rounded rect (Android elevation shadows are
 * much fainter). Drawn with a native shadow layer; shows on API 28+.
 */
fun Modifier.cssShadow(
    color: Color,
    blur: androidx.compose.ui.unit.Dp,
    dy: androidx.compose.ui.unit.Dp,
    topStart: androidx.compose.ui.unit.Dp = 0.dp,
    topEnd: androidx.compose.ui.unit.Dp = 0.dp,
    bottomEnd: androidx.compose.ui.unit.Dp = 0.dp,
    bottomStart: androidx.compose.ui.unit.Dp = 0.dp,
    fill: Color = Color.Black,
): Modifier = this.drawBehind {
    // CSS blur radius = 2 sigma; Android shadow radius r gives sigma = 0.57735 r + 0.5.
    val sigma = blur.toPx() / 2f
    val radius = ((sigma - 0.5f) / 0.57735f).coerceAtLeast(0.1f)
    val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply {
        this.color = fill.toArgb()
        setShadowLayer(radius, 0f, dy.toPx(), color.toArgb())
    }
    val path = android.graphics.Path().apply {
        val r = floatArrayOf(
            topStart.toPx(), topStart.toPx(), topEnd.toPx(), topEnd.toPx(),
            bottomEnd.toPx(), bottomEnd.toPx(), bottomStart.toPx(), bottomStart.toPx(),
        )
        addRoundRect(0f, 0f, size.width, size.height, r, android.graphics.Path.Direction.CW)
    }
    drawIntoCanvas { it.nativeCanvas.drawPath(path, paint) }
}

/** No ripple, for scrims and sheet backgrounds that only swallow taps. */
fun Modifier.quietClick(onClick: () -> Unit): Modifier = this.clickable(
    interactionSource = null,
    indication = null,
    onClick = onClick,
)

/**
 * The buzzes that belong to no single button: a "done" pulse after every saved change and a
 * "no" pulse with every toast. Both follow the phone's touch-feedback setting.
 */
@Composable
fun HapticHost() {
    val haptic = LocalHapticFeedback.current
    LaunchedEffect(haptic) {
        Haptics.done.collect { haptic.performHapticFeedback(HapticFeedbackType.Confirm) }
    }
    val toast by Toasts.current.collectAsStateWithLifecycle()
    LaunchedEffect(toast?.id) {
        if (toast != null) haptic.performHapticFeedback(HapticFeedbackType.Reject)
    }
}

/**
 * The only error UI: a pill at the top centre. Disappears after 4 seconds;
 * a new message replaces the old one.
 */
@Composable
fun BoxScope.ToastHost() {
    val c = Fudd.colors
    val toast by Toasts.current.collectAsStateWithLifecycle()
    var shown by remember { mutableStateOf(toast) }
    if (toast != null) shown = toast
    LaunchedEffect(toast?.id) {
        val t = toast ?: return@LaunchedEffect
        delay(4000)
        Toasts.dismiss(t.id)
    }
    AnimatedVisibility(
        visible = toast != null,
        enter = fadeIn(tween(150)) + slideInVertically(tween(200)) { -it / 2 },
        exit = fadeOut(tween(200)),
        modifier = Modifier
            .align(Alignment.TopCenter)
            .statusBarsPadding()
            .padding(top = 10.dp, start = 16.dp, end = 16.dp),
    ) {
        Text(
            text = shown?.text.orEmpty(),
            style = fudd(13, 700, c.bg),
            textAlign = TextAlign.Center,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier
                .widthIn(max = 420.dp)
                .shadow(8.dp, RoundedCornerShape(20.dp), ambientColor = Color.Black, spotColor = Color.Black)
                .clip(RoundedCornerShape(20.dp))
                .background(c.ink)
                .padding(horizontal = 16.dp, vertical = 10.dp),
        )
    }
}

/**
 * A bottom sheet over a scrim, as in mockup screen 6: radius 28 on top, page background,
 * handle on top. Back, a tap on the scrim, or a drag down closes it.
 */
@Composable
fun BoxScope.FuddSheet(
    visible: Boolean,
    onDismiss: () -> Unit,
    content: @Composable ColumnScope.() -> Unit,
) {
    val c = Fudd.colors
    BackHandler(enabled = visible, onBack = onDismiss)
    AnimatedVisibility(visible, enter = fadeIn(), exit = fadeOut(), modifier = Modifier.matchParentSize()) {
        Box(
            Modifier
                .fillMaxSize()
                .background(c.scrim)
                .quietClick(onDismiss),
        )
    }
    AnimatedVisibility(
        visible = visible,
        enter = slideInVertically(tween(250)) { it },
        exit = slideOutVertically(tween(200)) { it },
        modifier = Modifier.align(Alignment.BottomCenter),
    ) {
        val scope = rememberCoroutineScope()
        val dismiss by rememberUpdatedState(onDismiss)
        val fling = with(LocalDensity.current) { 500.dp.toPx() }
        // How far the sheet is pulled down, in px. The finger moves it directly; letting go
        // either closes the sheet or runs it back up.
        var drag by remember { mutableFloatStateOf(0f) }
        var height by remember { mutableIntStateOf(1) }
        var settling by remember { mutableStateOf<Job?>(null) }
        fun release(velocity: Float) {
            if (drag > height / 3f || velocity > fling) {
                dismiss()
            } else {
                settling?.cancel()
                settling = scope.launch {
                    animate(drag, 0f, velocity) { value, _ -> drag = value.coerceAtLeast(0f) }
                }
            }
        }
        // A list inside the sheet: once it is at its top, pulling further down moves the whole
        // sheet, and pushing back up moves the sheet first. This replaces the stretch effect.
        val nested = remember {
            object : NestedScrollConnection {
                override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
                    if (drag <= 0f || available.y >= 0f) return Offset.Zero
                    val used = maxOf(available.y, -drag)
                    drag += used
                    return Offset(0f, used)
                }

                override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
                    if (source != NestedScrollSource.UserInput || available.y <= 0f) return Offset.Zero
                    settling?.cancel()
                    drag += available.y
                    return Offset(0f, available.y)
                }

                override suspend fun onPreFling(available: Velocity): Velocity {
                    if (drag <= 0f) return Velocity.Zero
                    release(available.y)
                    return available
                }
            }
        }
        Column(
            Modifier
                .fillMaxWidth()
                .onSizeChanged { height = it.height }
                .offset { IntOffset(0, drag.roundToInt()) }
                .clip(RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp))
                .background(c.bg)
                .quietClick { }
                .nestedScroll(nested)
                .draggable(
                    orientation = Orientation.Vertical,
                    state = rememberDraggableState { d -> drag = (drag + d).coerceAtLeast(0f) },
                    onDragStarted = { settling?.cancel() },
                    onDragStopped = { velocity -> release(velocity) },
                )
                .windowInsetsPadding(WindowInsets.ime.union(WindowInsets.navigationBars))
                .padding(start = 20.dp, end = 20.dp, bottom = 20.dp),
        ) {
            Handle(Modifier.align(Alignment.CenterHorizontally))
            content()
        }
    }
}

/** The install's currency, for every amount on screen. Set once at the root from the session. */
val LocalCurrency = compositionLocalOf { Currency.INR }

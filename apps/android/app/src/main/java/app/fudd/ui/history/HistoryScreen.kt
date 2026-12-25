package app.fudd.ui.history

import androidx.compose.animation.core.animate
import androidx.compose.animation.core.spring
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.createSavedStateHandle
import androidx.lifecycle.viewmodel.compose.viewModel
import app.fudd.data.Category
import app.fudd.data.Payment
import app.fudd.data.Summary
import app.fudd.data.deviceZone
import app.fudd.logic.CategoryShare
import app.fudd.logic.DayGroup
import app.fudd.logic.Format
import app.fudd.logic.Lists
import app.fudd.ui.CategoryDot
import app.fudd.ui.CssText
import app.fudd.ui.FuddIcons
import app.fudd.ui.LocalCurrency
import app.fudd.ui.IconCircle
import app.fudd.ui.cssShadow
import app.fudd.ui.theme.Fudd
import app.fudd.ui.theme.fudd
import app.fudd.ui.theme.parseHex
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import kotlin.math.roundToInt
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

@Composable
fun HistoryScreen(onBack: () -> Unit, onEdit: (Payment) -> Unit) {
    val vm: HistoryViewModel = viewModel { HistoryViewModel(createSavedStateHandle()) }
    val month by vm.month.collectAsStateWithLifecycle()
    val filter by vm.filter.collectAsStateWithLifecycle()
    val summary by vm.summary.collectAsStateWithLifecycle()
    val payments by vm.payments.collectAsStateWithLifecycle()
    val categories by vm.categories.collectAsStateWithLifecycle()
    val openRow by vm.openRow.collectAsStateWithLifecycle()

    LifecycleStartEffect(Unit) {
        vm.reload()
        onStopOrDispose { }
    }

    val zone = deviceZone()
    val cats = categories.orEmpty()
    val ym = YearMonth.parse(month)
    HistoryContent(
        title = Format.monthTitle(ym),
        month = ym,
        summary = summary,
        shares = Lists.byCategory(summary, cats),
        categories = cats,
        groups = payments?.let { Lists.groupByDay(it, zone, filter.ifEmpty { null }) },
        filter = filter,
        openRow = openRow,
        today = LocalDate.now(zone),
        zone = zone,
        onBack = onBack,
        onPrev = { vm.shiftMonth(-1) },
        onNext = { vm.shiftMonth(1) },
        onFilter = vm::setFilter,
        onOpenRow = vm::setOpenRow,
        onEdit = { p ->
            vm.setOpenRow(null)
            onEdit(p)
        },
        onDelete = vm::delete,
    )
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun HistoryContent(
    title: String,
    month: YearMonth,
    summary: Summary?,
    shares: List<CategoryShare>,
    categories: List<Category>,
    groups: List<DayGroup>?,
    filter: String,
    openRow: String?,
    today: LocalDate,
    zone: ZoneId,
    onBack: () -> Unit,
    onPrev: () -> Unit,
    onNext: () -> Unit,
    onFilter: (String) -> Unit,
    onOpenRow: (String?) -> Unit,
    onEdit: (Payment) -> Unit,
    onDelete: (Payment) -> Unit,
) {
    val c = Fudd.colors
    val list = rememberLazyListState()
    val scope = rememberCoroutineScope()
    val byId = remember(categories) { categories.associateBy { it.id } }
    // Index of the sticky filter row: summary card, then "By category" + its rows.
    val filtersIndex = 1 + if (shares.isEmpty()) 0 else 1 + shares.size
    val pick: (String) -> Unit = { id ->
        onFilter(id)
        scope.launch { if (list.firstVisibleItemIndex > filtersIndex || id.isNotEmpty()) list.animateScrollToItem(filtersIndex) }
    }
    // Back to the top when the month changes (not when coming back from Edit).
    var shownMonth by rememberSaveable { mutableStateOf(month.toString()) }
    LaunchedEffect(month) {
        if (shownMonth != month.toString()) {
            shownMonth = month.toString()
            list.scrollToItem(0)
        }
    }

    Column(
        Modifier
            .fillMaxSize()
            .background(c.bg),
    ) {
        Spacer(Modifier.statusBarsPadding())
        MonthBar(title, onBack, onPrev, onNext)
        LazyColumn(
            state = list,
            modifier = Modifier.weight(1f),
            contentPadding = PaddingValues(bottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding() + 8.dp),
        ) {
            if (summary != null) {
                item(key = "summary") { SummaryCard(summary, shares, month) }
                if (shares.isNotEmpty()) {
                    item(key = "byhead") {
                        Text(
                            "By category",
                            style = fudd(13, 700, c.mute),
                            modifier = Modifier.padding(start = 22.dp, end = 22.dp, top = 12.dp, bottom = 4.dp),
                        )
                    }
                    items(shares, key = { "share-" + it.category.id }) { s -> ShareRow(s) { pick(s.category.id) } }
                }
                stickyHeader(key = "filters") {
                    FilterChips(shares, filter, pick)
                }
                if (groups != null) days(groups, byId, openRow, today, onOpenRow, onEdit, onDelete)
            } else {
                // keep the sticky index stable while loading
                item(key = "summary") { Spacer(Modifier.height(1.dp)) }
            }
        }
    }
}

/** `.bar`: back arrow and the month switcher. */
@Composable
private fun MonthBar(title: String, onBack: () -> Unit, onPrev: () -> Unit, onNext: () -> Unit) {
    val c = Fudd.colors
    Row(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 8.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconCircle(FuddIcons.Back, "Back", onClick = onBack)
        Row(
            Modifier.weight(1f),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            // 18dp chevrons with 10dp of padding: the gap of 10 stays, the touch area grows.
            Box(
                Modifier
                    .size(38.dp)
                    .clip(CircleShape)
                    .clickable(onClickLabel = "Previous month", onClick = onPrev),
                contentAlignment = Alignment.Center,
            ) { Icon(FuddIcons.Left, "Previous month", Modifier.size(18.dp), tint = c.mute) }
            Text(title, style = fudd(16, 800, c.ink), maxLines = 1)
            Box(
                Modifier
                    .size(38.dp)
                    .clip(CircleShape)
                    .clickable(onClickLabel = "Next month", onClick = onNext),
                contentAlignment = Alignment.Center,
            ) { Icon(FuddIcons.Right, "Next month", Modifier.size(18.dp), tint = c.mute) }
        }
        Spacer(Modifier.size(44.dp))
    }
}

/** `.sum`: month total, label, stacked bar, count and per-day average. */
@Composable
private fun SummaryCard(summary: Summary, shares: List<CategoryShare>, month: YearMonth) {
    val c = Fudd.colors
    Column(
        Modifier
            .padding(start = 16.dp, end = 16.dp, top = 2.dp)
            .fillMaxWidth()
            .clip(RoundedCornerShape(28.dp))
            .background(c.card)
            .padding(horizontal = 20.dp, vertical = 14.dp),
    ) {
        CssText(Format.money(summary.totalMinor, LocalCurrency.current), style = fudd(36, 800, c.ink, lineHeight = 1.05f, letterSpacing = (-1).sp))
        Text(Format.spentIn(month), style = fudd(13, 600, c.sumLabel), modifier = Modifier.padding(top = 2.dp))
        Row(
            Modifier
                .padding(top = 14.dp)
                .fillMaxWidth()
                .height(10.dp)
                .clip(RoundedCornerShape(5.dp))
                .background(if (shares.isEmpty()) c.tonal else Color.Transparent),
            horizontalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            shares.filter { it.share > 0 }.forEach { s ->
                Box(
                    Modifier
                        .weight(s.share.toFloat())
                        .fillMaxHeight()
                        .background(parseHex(s.category.color)),
                )
            }
        }
        Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Text(Format.paymentCount(summary.paymentCount), style = fudd(12, 700, c.facts))
            Text(Format.moneyWhole(summary.averagePerDayMinor, LocalCurrency.current) + " a day", style = fudd(12, 700, c.facts))
        }
    }
}

/** `.cat`: one "By category" row. */
@Composable
private fun ShareRow(s: CategoryShare, onClick: () -> Unit) {
    val c = Fudd.colors
    val color = parseHex(s.category.color)
    Row(
        Modifier
            .fillMaxWidth()
            .height(44.dp)
            .clickable(onClick = onClick)
            .padding(horizontal = 20.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        CategoryDot(s.category.emoji, s.category.color, size = 34, emojiSize = 16)
        Column(Modifier.weight(1f)) {
            CssText(s.category.name, style = fudd(14, 700, c.ink, lineHeight = 1.2f), overflow = TextOverflow.Ellipsis)
            Box(
                Modifier
                    .padding(top = 5.dp)
                    .fillMaxWidth()
                    .height(5.dp)
                    .clip(RoundedCornerShape(3.dp))
                    .background(c.line),
            ) {
                Box(
                    Modifier
                        .fillMaxWidth(s.barFraction)
                        .fillMaxHeight()
                        .clip(RoundedCornerShape(3.dp))
                        .background(color),
                )
            }
        }
        Column(horizontalAlignment = Alignment.End) {
            CssText(Format.money(s.totalMinor, LocalCurrency.current), style = fudd(14, 800, c.ink, lineHeight = 1.2f))
            CssText(Format.share(s.share), style = fudd(11, 600, c.mute, lineHeight = 1.2f))
        }
    }
}

/** `.filters`: All, then the "By category" order. Sticks under the app bar. */
@Composable
private fun FilterChips(shares: List<CategoryShare>, filter: String, onPick: (String) -> Unit) {
    val c = Fudd.colors
    val state = rememberLazyListState()
    LazyRow(
        state = state,
        modifier = Modifier
            .fillMaxWidth()
            .background(c.bg)
            .padding(top = 4.dp, bottom = 6.dp),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        item(key = "") { FilterChip("All", filter.isEmpty()) { onPick("") } }
        items(shares, key = { it.category.id }) { s ->
            FilterChip("${s.category.emoji} ${s.category.name}", filter == s.category.id) { onPick(s.category.id) }
        }
    }
}

@Composable
private fun FilterChip(text: String, on: Boolean, onClick: () -> Unit) {
    val c = Fudd.colors
    Box(
        Modifier
            .height(34.dp)
            .clip(RoundedCornerShape(17.dp))
            .background(if (on) c.ink else c.key)
            .clickable(onClick = onClick)
            .padding(horizontal = 13.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, style = fudd(13, 700, if (on) c.chipOnText else c.ink), maxLines = 1)
    }
}

private fun LazyListScope.days(
    groups: List<DayGroup>,
    byId: Map<String, Category>,
    openRow: String?,
    today: LocalDate,
    onOpenRow: (String?) -> Unit,
    onEdit: (Payment) -> Unit,
    onDelete: (Payment) -> Unit,
) {
    for (g in groups) {
        item(key = "day-" + g.date) { DayHeader(Format.dayHeader(g.date, today)) }
        items(g.payments, key = { it.id }) { p ->
            PaymentRow(
                payment = p,
                category = byId[p.categoryId],
                open = openRow == p.id,
                onOpen = { open -> onOpenRow(if (open) p.id else null) },
                onClick = { if (openRow == p.id) onOpenRow(null) else onEdit(p) },
                onEdit = { onEdit(p) },
                onDelete = { onDelete(p) },
            )
        }
        item(key = "tot-" + g.date) { DayTotal(g.totalMinor) }
    }
}

@Composable
private fun DayHeader(text: String) {
    Text(
        text,
        style = fudd(13, 600, Fudd.colors.mute),
        modifier = Modifier.padding(start = 22.dp, end = 22.dp, top = 12.dp, bottom = 2.dp),
    )
}

@Composable
private fun DayTotal(totalMinor: Long) {
    val c = Fudd.colors
    val total = Format.money(totalMinor, LocalCurrency.current)
    Text(
        buildAnnotatedString {
            append("Day total: ")
            withStyle(SpanStyle(color = c.ink, fontWeight = FontWeight(800))) { append(total) }
        },
        style = fudd(13, 600, c.mute),
        textAlign = TextAlign.End,
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 22.dp, end = 22.dp, top = 4.dp, bottom = 6.dp),
    )
}

private val ActionsWidth = 112.dp

/**
 * `.row`: emoji dot, note over "category · time", amount on the right.
 * Inside `.swipe`: swiping left by 112dp reveals the pen and the bin. The open row gets
 * rounded right corners and a shadow, as in screen 3.
 */
@Composable
private fun PaymentRow(
    payment: Payment,
    category: Category?,
    open: Boolean,
    onOpen: (Boolean) -> Unit,
    onClick: () -> Unit,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
) {
    val c = Fudd.colors
    val zone = deviceZone()
    val max = with(LocalDensity.current) { ActionsWidth.toPx() }
    val fling = with(LocalDensity.current) { 250.dp.toPx() }
    val scope = rememberCoroutineScope()
    val haptic = LocalHapticFeedback.current
    // The row is open or closed, never in between. The finger moves [offset] directly; every
    // release, and every change from outside, ends in [settleTo], which runs to one of the two ends.
    var offset by remember { mutableFloatStateOf(0f) }
    var goal by remember { mutableStateOf(false) }
    var settling by remember { mutableStateOf<Job?>(null) }
    var dragFrom by remember { mutableFloatStateOf(0f) }
    fun settleTo(toOpen: Boolean, velocity: Float = 0f) {
        goal = toOpen
        settling?.cancel()
        settling = scope.launch {
            animate(offset, if (toOpen) -max else 0f, velocity, spring(stiffness = 600f)) { value, _ ->
                offset = value.coerceIn(-max, 0f)
            }
        }
    }
    LaunchedEffect(open) { if (open != goal) settleTo(open) }
    val progress = (-offset / max).coerceIn(0f, 1f)

    Box(
        Modifier
            .zIndex(if (progress > 0f) 1f else 0f)
            .fillMaxWidth()
            .height(62.dp)
            .background(if (progress > 0f) c.tonal else c.bg),
    ) {
        if (progress > 0f) {
            Row(
                Modifier
                    .align(Alignment.CenterEnd)
                    .width(ActionsWidth)
                    .fillMaxHeight(),
            ) {
                Box(
                    Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .clickable(onClickLabel = "Edit") {
                            haptic.performHapticFeedback(HapticFeedbackType.VirtualKey)
                            onEdit()
                        },
                    contentAlignment = Alignment.Center,
                ) { Icon(FuddIcons.Pen, "Edit", Modifier.size(22.dp), tint = c.ink) }
                Box(
                    Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .background(c.dangerBg)
                        .clickable(onClickLabel = "Delete") {
                            haptic.performHapticFeedback(HapticFeedbackType.VirtualKey)
                            onDelete()
                        },
                    contentAlignment = Alignment.Center,
                ) { Icon(FuddIcons.Trash, "Delete", Modifier.size(22.dp), tint = c.danger) }
            }
        }
        val shape = RoundedCornerShape(topEnd = 20.dp * progress, bottomEnd = 20.dp * progress)
        Row(
            Modifier
                .fillMaxSize()
                // The row's right edge moves in (CSS `inset: 0 112px 0 0`) and the amount moves with it.
                .layout { measurable, constraints ->
                    val w = (constraints.maxWidth + offset.roundToInt()).coerceAtLeast(0)
                    val placeable = measurable.measure(constraints.copy(minWidth = w, maxWidth = w))
                    layout(constraints.maxWidth, placeable.height) { placeable.place(0, 0) }
                }
                .then(
                    if (progress > 0f) {
                        Modifier.cssShadow(
                            color = c.rowShadow.copy(alpha = c.rowShadow.alpha * progress),
                            blur = 10.dp,
                            dy = 2.dp,
                            topEnd = 20.dp * progress,
                            bottomEnd = 20.dp * progress,
                            fill = c.bg,
                        )
                    } else {
                        Modifier
                    },
                )
                .clip(shape)
                .background(c.bg)
                .draggable(
                    orientation = Orientation.Horizontal,
                    state = rememberDraggableState { d -> offset = (offset + d).coerceIn(-max, 0f) },
                    onDragStarted = {
                        settling?.cancel()
                        dragFrom = offset
                    },
                    onDragStopped = { v ->
                        // A quick flick decides by its direction. A slow drag flips the row once it
                        // has moved 30% of the way; less than that and it goes back where it was.
                        val moved = offset - dragFrom
                        val toOpen = when {
                            v < -fling -> true
                            v > fling -> false
                            goal -> moved < max * 0.3f
                            else -> moved < -max * 0.3f
                        }
                        if (toOpen != goal) {
                            haptic.performHapticFeedback(
                                if (toOpen) HapticFeedbackType.GestureThresholdActivate else HapticFeedbackType.GestureEnd,
                            )
                        }
                        settleTo(toOpen, v)
                        onOpen(toOpen)
                    },
                )
                .clickable {
                    if (open) haptic.performHapticFeedback(HapticFeedbackType.GestureEnd)
                    onClick()
                }
                .padding(horizontal = 22.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // As on the web: the note is the title and the category sits under it. With no note
            // the category is the title. The time goes beside the category, the amount on the right.
            val name = category?.name.orEmpty()
            val time = Format.time(Instant.parse(payment.paidAt).atZone(zone).toLocalTime())
            val noted = payment.note.isNotBlank()
            CategoryDot(category?.emoji ?: "📦", category?.color ?: "#9A8F8A", size = 36, emojiSize = 16)
            Column(Modifier.weight(1f)) {
                Text(
                    if (noted) payment.note else name,
                    style = fudd(15, 700, c.ink),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    if (noted && name.isNotEmpty()) "$name · $time" else time,
                    style = fudd(12, 500, c.mute),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(top = 2.dp),
                )
            }
            Text(Format.money(payment.amountMinor, LocalCurrency.current), style = fudd(16, 800, c.ink), maxLines = 1)
        }
    }
}

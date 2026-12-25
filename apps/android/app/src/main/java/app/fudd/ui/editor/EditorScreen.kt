package app.fudd.ui.editor

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.PressInteraction
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.isSpecified
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.createSavedStateHandle
import androidx.lifecycle.viewmodel.compose.viewModel
import app.fudd.Services
import app.fudd.data.Category
import app.fudd.data.UpdateState
import app.fudd.data.currentMonth
import app.fudd.data.deviceZone
import app.fudd.logic.AmountEntry
import app.fudd.logic.Format
import app.fudd.logic.Lists
import app.fudd.ui.CssText
import app.fudd.ui.FuddIcons
import app.fudd.ui.Handle
import app.fudd.ui.IconCircle
import app.fudd.ui.LocalCurrency
import app.fudd.ui.theme.Fudd
import app.fudd.ui.theme.fudd
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import kotlin.math.roundToInt
import kotlinx.coroutines.delay

@Composable
fun EditorScreen(
    onBack: () -> Unit,
    onOpenHistory: () -> Unit,
    onOpenCategories: () -> Unit,
) {
    val vm: EditorViewModel = viewModel { EditorViewModel(createSavedStateHandle()) }
    val amount by vm.amount.collectAsStateWithLifecycle()
    val note by vm.note.collectAsStateWithLifecycle()
    val paidAt by vm.paidAt.collectAsStateWithLifecycle()
    val selected by vm.selected.collectAsStateWithLifecycle()
    val chips by vm.chips.collectAsStateWithLifecycle()
    val summary by vm.homeSummary.collectAsStateWithLifecycle()

    LifecycleStartEffect(Unit) {
        vm.refresh()
        onStopOrDispose { }
    }
    LaunchedEffect(Unit) { vm.close.collect { onBack() } }

    // "now" moves on every minute while the screen is open.
    val now by produceState(LocalDateTime.now(deviceZone())) {
        while (true) {
            value = LocalDateTime.now(deviceZone())
            delay(60_000L - (System.currentTimeMillis() % 60_000L) + 50)
        }
    }
    val zone = deviceZone()
    val chosen = if (paidAt == EditorViewModel.NOW) now else LocalDateTime.ofInstant(Instant.ofEpochMilli(paidAt), zone)
    val today = now.toLocalDate()

    var noteOpen by rememberSaveable { mutableStateOf(false) }
    var categoryOpen by rememberSaveable { mutableStateOf(false) }
    var dateStep by rememberSaveable { mutableIntStateOf(0) } // 0 closed, 1 date, 2 time
    var pickedDate by rememberSaveable { mutableLongStateOf(0L) } // epoch day picked in step 1

    val month = currentMonth()
    val currency = LocalCurrency.current
    val update by Services.updater.state.collectAsStateWithLifecycle()
    val selectedId = EditorViewModel.selectedId(chips.map { it.id }, selected)
    Box(Modifier.fillMaxSize()) {
        EditorContent(
            top = {
                if (vm.isEdit) {
                    EditTopRow(onBack = onBack, onDelete = vm::delete)
                } else {
                    AddTopRow(
                        label = Format.spentIn(month),
                        total = summary?.takeIf { it.month == month.toString() }?.let { Format.money(it.totalMinor, currency) }.orEmpty(),
                        onPill = onOpenHistory,
                        onGear = onOpenCategories,
                        update = update,
                        onUpdate = Services.updater::start,
                    )
                }
            },
            amount = AmountEntry.display(amount, currency),
            dateText = Format.dateChip(chosen, today),
            noteText = note.trim().ifEmpty { null },
            category = chips.firstOrNull { it.id == selectedId },
            onDate = {
                pickedDate = chosen.toLocalDate().toEpochDay()
                dateStep = 1
            },
            onNote = { noteOpen = true },
            onCategory = { categoryOpen = true },
            onKey = vm::press,
            onBackspace = vm::backspace,
            onClear = vm::clearAmount,
            onSave = vm::save,
        )

        NoteSheet(open = noteOpen, text = note, onText = vm::setNote, onClose = { noteOpen = false })
        CategorySheet(
            open = categoryOpen,
            categories = chips,
            selectedId = selectedId,
            onPick = vm::select,
            onClose = { categoryOpen = false },
        )

        when (dateStep) {
            1 -> PaymentDatePicker(
                initial = LocalDate.ofEpochDay(pickedDate),
                onDismiss = { dateStep = 0 },
                onPicked = { d ->
                    pickedDate = d.toEpochDay()
                    dateStep = 2
                },
            )
            2 -> PaymentTimePicker(
                initial = chosen.toLocalTime(),
                onDismiss = { dateStep = 0 },
                onPicked = { t ->
                    dateStep = 0
                    val dt = LocalDate.ofEpochDay(pickedDate).atTime(t)
                    vm.setPaidAt(dt.atZone(zone).toInstant().toEpochMilli())
                },
            )
        }
    }
}

/** Screens 1 and 4: editor panel on top (grows), keypad below (fixed). Side by side in landscape. */
@Composable
fun EditorContent(
    top: @Composable () -> Unit,
    amount: String,
    dateText: String,
    noteText: String?,
    category: Category?,
    onDate: () -> Unit,
    onNote: () -> Unit,
    onCategory: () -> Unit,
    onKey: (Char) -> Unit,
    onBackspace: () -> Unit,
    onClear: () -> Unit,
    onSave: () -> Unit,
) {
    val c = Fudd.colors
    BoxWithConstraints(Modifier.fillMaxSize().background(c.bg)) {
        val landscape = maxWidth > maxHeight
        val keypadWidth = minOf(maxWidth * 0.45f, 400.dp)
        // Upright, the keypad may take up to 55% of the screen; on its side the keys stay 58dp.
        val keyHeight = if (landscape) 58.dp else (maxHeight * 0.55f - 54.dp) / 4
        val panel: @Composable (Modifier) -> Unit = { mod ->
            Column(mod.background(c.editor)) {
                Spacer(Modifier.statusBarsPadding())
                Column(
                    Modifier
                        .weight(1f)
                        .pullDown(onNote)
                        .then(
                            if (landscape) {
                                Modifier.windowInsetsPadding(WindowInsets.displayCutout.only(WindowInsetsSides.Start))
                            } else {
                                Modifier
                            },
                        ),
                ) {
                    top()
                    AmountArea(amount, dateText, noteText, category, onDate, onNote, onCategory, Modifier.weight(1f))
                    Handle(Modifier.align(Alignment.CenterHorizontally))
                }
                if (landscape) Spacer(Modifier.navigationBarsPadding())
            }
        }
        if (landscape) {
            Row(Modifier.fillMaxSize()) {
                panel(
                    Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .clip(RoundedCornerShape(topEnd = 28.dp, bottomEnd = 28.dp)),
                )
                Box(
                    Modifier
                        .width(keypadWidth)
                        .fillMaxHeight()
                        .statusBarsPadding()
                        .navigationBarsPadding(),
                    contentAlignment = Alignment.BottomCenter,
                ) {
                    Keypad(onKey, onBackspace, onClear, onSave, keyHeight)
                }
            }
        } else {
            Column(Modifier.fillMaxSize()) {
                panel(
                    Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(bottomStart = 28.dp, bottomEnd = 28.dp)),
                )
                Box(Modifier.navigationBarsPadding()) {
                    Keypad(onKey, onBackspace, onClear, onSave, keyHeight)
                }
            }
        }
    }
}

/** `.toprow` of screen 1: "Spent in …" pill and the gear. */
@Composable
fun AddTopRow(
    label: String,
    total: String,
    onPill: () -> Unit,
    onGear: () -> Unit,
    update: UpdateState = UpdateState.None,
    onUpdate: () -> Unit = {},
) {
    val c = Fudd.colors
    Row(
        Modifier
            .fillMaxWidth()
            .padding(start = 16.dp, end = 12.dp, top = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(
            Modifier
                .weight(1f)
                .height(48.dp)
                .clip(RoundedCornerShape(24.dp))
                .background(c.tonal)
                .clickable(onClick = onPill)
                .padding(start = 18.dp, end = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                label,
                style = fudd(13, 600, c.pillText),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f, fill = false),
            )
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(total, style = fudd(17, 800, c.ink), maxLines = 1)
                Icon(FuddIcons.Right, null, Modifier.size(18.dp).alpha(0.6f), tint = c.ink)
            }
        }
        // Only there while the server has a newer build: tap to download and install it.
        when (update) {
            is UpdateState.Ready -> IconCircle(FuddIcons.Download, "Update", background = c.tonal, tint = c.brand, onClick = onUpdate)
            is UpdateState.Working -> Box(Modifier.size(44.dp).clip(CircleShape).background(c.tonal), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(
                    progress = { update.progress },
                    modifier = Modifier.size(22.dp),
                    color = c.brand,
                    trackColor = c.line,
                    strokeWidth = 2.5.dp,
                )
            }
            UpdateState.None -> Unit
        }
        IconCircle(FuddIcons.Gear, "Categories", onClick = onGear)
    }
}

/** `.toprow` of screen 4: back, "Edit payment", bin. */
@Composable
fun EditTopRow(onBack: () -> Unit, onDelete: () -> Unit) {
    val c = Fudd.colors
    Row(
        Modifier
            .fillMaxWidth()
            .padding(start = 8.dp, end = 12.dp, top = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconCircle(FuddIcons.Back, "Back", onClick = onBack)
        Text("Edit payment", style = fudd(17, 800, c.ink), modifier = Modifier.weight(1f).padding(start = 4.dp))
        IconCircle(FuddIcons.Trash, "Delete", background = c.dangerBg, tint = c.danger, onClick = onDelete)
    }
}

/** `.amount`: the big number at the bottom right; category, date and note pills under it. */
@Composable
private fun AmountArea(
    amount: String,
    dateText: String,
    noteText: String?,
    category: Category?,
    onDate: () -> Unit,
    onNote: () -> Unit,
    onCategory: () -> Unit,
    modifier: Modifier,
) {
    val c = Fudd.colors
    Column(
        modifier
            .fillMaxWidth()
            .padding(start = 22.dp, end = 22.dp, bottom = 10.dp),
        verticalArrangement = Arrangement.Bottom,
        horizontalAlignment = Alignment.End,
    ) {
        AmountText(amount)
        MetaRow(
            Modifier
                .fillMaxWidth()
                .padding(top = 12.dp),
        ) {
            if (category != null) {
                MetaChip(onCategory, Modifier.layoutId(META_CATEGORY)) {
                    Text(category.emoji, style = fudd(13, 400, c.ink), maxLines = 1)
                    MetaText(category.name)
                }
            }
            MetaChip(onDate, Modifier.layoutId(META_DATE)) {
                Icon(FuddIcons.Calendar, null, Modifier.size(14.dp), tint = c.metaText)
                MetaText(dateText)
            }
            // With no note the pill is the icon alone, so the category name gets the room.
            MetaChip(onNote, Modifier.layoutId(META_NOTE), iconOnly = noteText == null) {
                Icon(FuddIcons.Note, if (noteText == null) "Add note" else null, Modifier.size(14.dp), tint = c.metaText)
                if (noteText != null) MetaText(noteText)
            }
        }
    }
}

/** The currency symbol 38/700 and the number 66/800, on one baseline. Shrinks to fit very long amounts. */
@Composable
fun AmountText(amount: String) {
    val c = Fudd.colors
    val symbol = LocalCurrency.current.symbol
    val numStyle = fudd(66, 800, c.ink, lineHeight = 1f, letterSpacing = (-2).sp)
    val symStyle = fudd(38, 700, c.ink, lineHeight = 1f)
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    BoxWithConstraints(Modifier.fillMaxWidth(), contentAlignment = Alignment.BottomEnd) {
        val gap = with(density) { 6.dp.toPx() }
        val full = measurer.measure(amount, numStyle).size.width + measurer.measure(symbol, symStyle).size.width + gap
        val avail = constraints.maxWidth.toFloat()
        val scale = if (full > avail && full > 0f) avail / full else 1f
        Row {
            CssText(
                symbol,
                style = symStyle.scaled(scale),
                modifier = Modifier
                    .alignByBaseline()
                    .padding(end = 6.dp * scale),
            )
            CssText(amount, style = numStyle.scaled(scale), modifier = Modifier.alignByBaseline())
        }
    }
}

private fun TextStyle.scaled(f: Float): TextStyle = if (f >= 1f) this else copy(
    fontSize = fontSize * f,
    lineHeight = if (lineHeight.isSpecified) lineHeight * f else lineHeight,
    letterSpacing = if (letterSpacing.isSpecified) letterSpacing * f else letterSpacing,
)

/**
 * A swipe down anywhere on the panel. [onPull] runs once per swipe, as soon as the finger has
 * moved 40dp down, with a tick. Taps on the buttons inside still work.
 */
@Composable
private fun Modifier.pullDown(onPull: () -> Unit): Modifier {
    val haptic = LocalHapticFeedback.current
    val threshold = with(LocalDensity.current) { 40.dp.toPx() }
    var moved by remember { mutableFloatStateOf(0f) }
    var fired by remember { mutableStateOf(false) }
    return draggable(
        orientation = Orientation.Vertical,
        state = rememberDraggableState { d ->
            moved += d
            if (!fired && moved > threshold) {
                fired = true
                haptic.performHapticFeedback(HapticFeedbackType.GestureThresholdActivate)
                onPull()
            }
        },
        onDragStarted = {
            moved = 0f
            fired = false
        },
    )
}

private const val META_CATEGORY = "category"
private const val META_DATE = "date"
private const val META_NOTE = "note"

/**
 * `.meta`: the pills in one row: the category at the left edge, the date and the note at the
 * right. The date pill keeps its width. The others
 * share what is left and cut their text when it is not enough; the note gives way first, down
 * to 72dp, so the category name keeps more of the room.
 */
@Composable
private fun MetaRow(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Layout(content, modifier) { measurables, constraints ->
        val gap = 6.dp.roundToPx()
        val height = 30.dp.roundToPx()
        val wants = measurables.map { it.maxIntrinsicWidth(height) }
        val room = constraints.maxWidth - gap * (measurables.size - 1).coerceAtLeast(0)
        val flexible = measurables.indices.filter { measurables[it].layoutId != META_DATE }
        val fixed = wants.sum() - flexible.sumOf { wants[it] }
        val noteMin = 72.dp.roundToPx()
        val shares = Lists.shareWidth(
            flexible.map { if (measurables[it].layoutId == META_NOTE) minOf(wants[it], noteMin) else wants[it] },
            room - fixed,
        ).toMutableList()
        var spare = (room - fixed - shares.sum()).coerceAtLeast(0)
        flexible.forEachIndexed { n, i ->
            val more = minOf(spare, wants[i] - shares[n])
            shares[n] += more
            spare -= more
        }
        val placeables = measurables.mapIndexed { i, m ->
            val n = flexible.indexOf(i)
            val max = if (n >= 0 && shares[n] < wants[i]) shares[n] else constraints.maxWidth
            m.measure(Constraints(maxWidth = max, minHeight = height, maxHeight = height))
        }
        val total = placeables.sumOf { it.width } + gap * (placeables.size - 1).coerceAtLeast(0)
        layout(constraints.maxWidth, height) {
            // The category pill starts at the left edge, so it does not move when the name
            // changes length. The rest sits at the right.
            var x = (constraints.maxWidth - total).coerceAtLeast(0)
            placeables.forEachIndexed { i, p ->
                if (measurables[i].layoutId == META_CATEGORY) {
                    p.placeRelative(0, 0)
                } else {
                    p.placeRelative(x, 0)
                }
                x += p.width + gap
            }
        }
    }
}

/** `.meta div`: outlined 30dp pill. Its content is a 14dp icon or an emoji, then the text. */
@Composable
private fun MetaChip(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    iconOnly: Boolean = false,
    content: @Composable RowScope.() -> Unit,
) {
    val c = Fudd.colors
    val shape = RoundedCornerShape(15.dp)
    Row(
        modifier
            .height(30.dp)
            .clip(shape)
            .border(1.dp, c.metaBorder, shape)
            .clickable(onClick = onClick)
            .padding(start = if (iconOnly) 8.dp else 10.dp, end = if (iconOnly) 8.dp else 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        content = content,
    )
}

@Composable
private fun MetaText(text: String) {
    Text(text, style = fudd(12, 600, Fudd.colors.metaText), maxLines = 1, overflow = TextOverflow.Ellipsis)
}

/** `.keys`: 4 columns, 58dp rows, gap 8. The tick spans rows 2-4, zero spans two columns. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun Keypad(
    onKey: (Char) -> Unit,
    onBackspace: () -> Unit,
    onClear: () -> Unit,
    onSave: () -> Unit,
    keyHeight: Dp = 58.dp,
) {
    val c = Fudd.colors
    val haptic = LocalHapticFeedback.current
    BoxWithConstraints(
        Modifier
            .fillMaxWidth()
            .padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 16.dp),
    ) {
        val gap = 8.dp
        val w = (maxWidth - gap * 3) / 4
        // Keys grow with the screen: up to a little taller than wide, never under 58dp.
        val h = minOf(w * 1.1f, keyHeight).coerceAtLeast(58.dp)
        val grow = (h / 58.dp).coerceIn(1f, 1.25f)

        @Composable
        fun Key(
            width: Dp,
            height: Dp = h,
            bg: Color = c.key,
            onLongClick: (() -> Unit)? = null,
            desc: String? = null,
            onClick: () -> Unit,
            content: @Composable () -> Unit,
        ) {
            // A tap buzz the moment the finger lands, like a keyboard, so typing feels registered.
            val source = remember { MutableInteractionSource() }
            LaunchedEffect(source) {
                source.interactions.collect {
                    if (it is PressInteraction.Press) haptic.performHapticFeedback(HapticFeedbackType.KeyboardTap)
                }
            }
            Box(
                Modifier
                    .size(width, height)
                    .clip(RoundedCornerShape(50))
                    .background(bg)
                    .combinedClickable(
                        interactionSource = source,
                        indication = LocalIndication.current,
                        onClickLabel = desc,
                        onLongClick = onLongClick?.let { lc ->
                            {
                                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                lc()
                            }
                        },
                        onClick = onClick,
                    ),
                contentAlignment = Alignment.Center,
            ) { content() }
        }

        @Composable
        fun Digit(ch: Char, width: Dp = w) = Key(width, onClick = { onKey(ch) }) {
            Text(ch.toString(), style = fudd((24 * grow).roundToInt(), 700, c.ink))
        }

        Column(verticalArrangement = Arrangement.spacedBy(gap)) {
            Row(horizontalArrangement = Arrangement.spacedBy(gap)) {
                Digit('1'); Digit('2'); Digit('3')
                Key(w, bg = c.tonal, onLongClick = onClear, desc = "Backspace", onClick = onBackspace) {
                    Icon(FuddIcons.Backspace, "Backspace", Modifier.size(22.dp * grow), tint = c.ink)
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(gap)) {
                Column(verticalArrangement = Arrangement.spacedBy(gap)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(gap)) { Digit('4'); Digit('5'); Digit('6') }
                    Row(horizontalArrangement = Arrangement.spacedBy(gap)) { Digit('7'); Digit('8'); Digit('9') }
                    Row(horizontalArrangement = Arrangement.spacedBy(gap)) { Digit('0', w * 2 + gap); Digit('.') }
                }
                Key(w, height = h * 3 + gap * 2, bg = c.brand, desc = "Save", onClick = onSave) {
                    Icon(FuddIcons.Check, "Save", Modifier.size(30.dp * grow), tint = Color.White)
                }
            }
        }
    }
}

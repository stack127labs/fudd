package app.fudd.ui.editor

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDefaults
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.TimePickerDefaults
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import app.fudd.data.Category
import app.fudd.ui.CategoryDot
import app.fudd.ui.FuddIcons
import app.fudd.ui.FuddSheet
import app.fudd.ui.theme.Fudd
import app.fudd.ui.theme.SystemScale
import app.fudd.ui.theme.fudd
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneOffset

/** Note sheet: one text field with the "Add note" placeholder and the keyboard. */
@Composable
fun BoxScope.NoteSheet(open: Boolean, text: String, onText: (String) -> Unit, onClose: () -> Unit) {
    val c = Fudd.colors
    FuddSheet(visible = open, onDismiss = onClose) {
        val focus = remember { FocusRequester() }
        LaunchedEffect(Unit) { focus.requestFocus() }
        val shape = RoundedCornerShape(14.dp)
        Box(
            Modifier
                .padding(top = 4.dp)
                .fillMaxWidth()
                .border(1.5.dp, c.fieldBorder, shape)
                .padding(horizontal = 14.dp, vertical = 12.dp),
        ) {
            BasicTextField(
                value = text,
                onValueChange = onText,
                singleLine = true,
                textStyle = fudd(16, 700, c.ink),
                cursorBrush = SolidColor(c.brand),
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { onClose() }),
                modifier = Modifier
                    .fillMaxWidth()
                    .focusRequester(focus),
                decorationBox = { inner ->
                    Box {
                        if (text.isEmpty()) Text("Add note", style = fudd(16, 700, c.mute))
                        inner()
                    }
                },
            )
        }
    }
}

/**
 * Category sheet: every category in the editor's order, the chosen one marked with a tick.
 * The list scrolls. Tapping a category picks it and closes the sheet.
 */
@Composable
fun BoxScope.CategorySheet(
    open: Boolean,
    categories: List<Category>,
    selectedId: String?,
    onPick: (String) -> Unit,
    onClose: () -> Unit,
) {
    val c = Fudd.colors
    val haptic = LocalHapticFeedback.current
    val screen = with(LocalDensity.current) { LocalWindowInfo.current.containerSize.height.toDp() }
    FuddSheet(visible = open, onDismiss = onClose) {
        LazyColumn(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = screen * 0.6f),
            // No stretch at the ends: at the top a pull moves the sheet (see FuddSheet).
            overscrollEffect = null,
        ) {
            items(categories, key = { it.id }) { cat ->
                val on = cat.id == selectedId
                Row(
                    Modifier
                        .fillMaxWidth()
                        .height(52.dp)
                        .clip(RoundedCornerShape(16.dp))
                        .background(if (on) c.tonal else Color.Transparent)
                        .clickable {
                            if (!on) haptic.performHapticFeedback(HapticFeedbackType.SegmentTick)
                            onPick(cat.id)
                            onClose()
                        }
                        .padding(horizontal = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    CategoryDot(cat.emoji, cat.color, size = 34, emojiSize = 16)
                    Text(
                        cat.name,
                        style = fudd(15, 700, c.ink),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    if (on) Icon(FuddIcons.Check, null, Modifier.size(20.dp), tint = c.brand)
                }
            }
        }
    }
}

@Composable
private fun DialogButton(text: String, onClick: () -> Unit) {
    TextButton(onClick = onClick) {
        Text(text, style = fudd(14, 700, Fudd.colors.brand))
    }
}

/** System-style date picker in the mockup colours. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PaymentDatePicker(initial: LocalDate, onDismiss: () -> Unit, onPicked: (LocalDate) -> Unit) {
    val c = Fudd.colors
    val state = rememberDatePickerState(
        initialSelectedDateMillis = initial.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli(),
    )
    val colors = DatePickerDefaults.colors(
        containerColor = c.editor,
        titleContentColor = c.mute,
        headlineContentColor = c.ink,
        weekdayContentColor = c.mute,
        subheadContentColor = c.mute,
        navigationContentColor = c.ink,
        yearContentColor = c.ink,
        currentYearContentColor = c.brand,
        selectedYearContentColor = Color.White,
        selectedYearContainerColor = c.brand,
        dayContentColor = c.ink,
        selectedDayContentColor = Color.White,
        selectedDayContainerColor = c.brand,
        todayContentColor = c.brand,
        todayDateBorderColor = c.brand,
        dividerColor = c.line,
    )
    // System pickers keep the device's own size.
    SystemScale {
        DatePickerDialog(
            onDismissRequest = onDismiss,
            confirmButton = {
                DialogButton(stringResource(android.R.string.ok)) {
                    val ms = state.selectedDateMillis
                    if (ms == null) onDismiss() else onPicked(Instant.ofEpochMilli(ms).atZone(ZoneOffset.UTC).toLocalDate())
                }
            },
            dismissButton = { DialogButton(stringResource(android.R.string.cancel), onDismiss) },
            colors = colors,
        ) {
            DatePicker(state = state, colors = colors, title = null, headline = null, showModeToggle = false)
        }
    }
}

/** System-style time picker in the mockup colours (12-hour, as the app shows times). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PaymentTimePicker(initial: LocalTime, onDismiss: () -> Unit, onPicked: (LocalTime) -> Unit) {
    val c = Fudd.colors
    val state = rememberTimePickerState(initialHour = initial.hour, initialMinute = initial.minute, is24Hour = false)
    val colors = TimePickerDefaults.colors(
        clockDialColor = c.key,
        clockDialSelectedContentColor = Color.White,
        clockDialUnselectedContentColor = c.ink,
        selectorColor = c.brand,
        containerColor = c.editor,
        periodSelectorBorderColor = c.metaBorder,
        periodSelectorSelectedContainerColor = c.tonal,
        periodSelectorUnselectedContainerColor = Color.Transparent,
        periodSelectorSelectedContentColor = c.ink,
        periodSelectorUnselectedContentColor = c.mute,
        timeSelectorSelectedContainerColor = c.tonal,
        timeSelectorUnselectedContainerColor = c.key,
        timeSelectorSelectedContentColor = c.ink,
        timeSelectorUnselectedContentColor = c.ink,
    )
    // System pickers keep the device's own size.
    SystemScale {
        Dialog(onDismissRequest = onDismiss) {
            Surface(shape = RoundedCornerShape(28.dp), color = c.editor) {
                Column(Modifier.padding(start = 24.dp, end = 24.dp, top = 24.dp, bottom = 12.dp)) {
                    TimePicker(state = state, colors = colors)
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                        DialogButton(stringResource(android.R.string.cancel), onDismiss)
                        DialogButton(stringResource(android.R.string.ok)) { onPicked(LocalTime.of(state.hour, state.minute)) }
                    }
                }
            }
        }
    }
}

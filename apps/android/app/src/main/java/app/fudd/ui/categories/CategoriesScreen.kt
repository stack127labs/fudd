package app.fudd.ui.categories

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.createSavedStateHandle
import androidx.lifecycle.viewmodel.compose.viewModel
import app.fudd.data.Category
import app.fudd.data.Summary
import app.fudd.logic.Format
import app.fudd.logic.Lists
import app.fudd.ui.CategoryDot
import app.fudd.ui.FuddIcons
import app.fudd.ui.FuddSheet
import app.fudd.ui.IconCircle
import app.fudd.ui.quietClick
import app.fudd.ui.theme.Fudd
import app.fudd.ui.theme.fudd
import app.fudd.ui.theme.parseHex

@Composable
fun CategoriesScreen(onBack: () -> Unit) {
    val vm: CategoriesViewModel = viewModel { CategoriesViewModel(createSavedStateHandle()) }
    val categories by vm.categories.collectAsStateWithLifecycle()
    val summary by vm.summary.collectAsStateWithLifecycle()
    val dark by vm.dark.collectAsStateWithLifecycle()
    val open by vm.sheetOpen.collectAsStateWithLifecycle()
    val editingId by vm.editingId.collectAsStateWithLifecycle()
    val name by vm.name.collectAsStateWithLifecycle()
    val emoji by vm.emoji.collectAsStateWithLifecycle()
    val color by vm.color.collectAsStateWithLifecycle()

    LifecycleStartEffect(Unit) {
        vm.refresh()
        onStopOrDispose { }
    }

    Box(Modifier.fillMaxSize()) {
        CategoriesContent(
            categories = categories.orEmpty(),
            summary = summary,
            dark = dark,
            onBack = onBack,
            onTheme = vm::toggleTheme,
            onSignOut = vm::signOut,
            onEdit = vm::openEdit,
            onNew = vm::openNew,
        )
        CategorySheet(
            open = open,
            isNew = editingId.isEmpty(),
            name = name,
            emoji = emoji,
            color = color,
            onName = vm::setName,
            onEmoji = vm::setEmoji,
            onColor = vm::setColor,
            onDelete = vm::delete,
            onSave = vm::save,
            onClose = vm::close,
        )
    }
}

/** Screen 5. */
@Composable
fun CategoriesContent(
    categories: List<Category>,
    summary: Summary?,
    dark: Boolean,
    onBack: () -> Unit,
    onTheme: () -> Unit,
    onSignOut: () -> Unit,
    onEdit: (Category) -> Unit,
    onNew: () -> Unit,
) {
    val c = Fudd.colors
    Column(
        Modifier
            .fillMaxSize()
            .background(c.bg),
    ) {
        Spacer(Modifier.statusBarsPadding())
        Row(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconCircle(FuddIcons.Back, "Back", onClick = onBack)
            Text(
                "Categories",
                style = fudd(17, 800, c.ink),
                modifier = Modifier
                    .weight(1f)
                    .padding(start = 4.dp),
            )
            IconCircle(
                if (dark) FuddIcons.Sun else FuddIcons.Moon,
                if (dark) "Switch to light theme" else "Switch to dark theme",
                onClick = onTheme,
            )
            IconCircle(FuddIcons.SignOut, "Sign out", onClick = onSignOut)
        }
        LazyColumn(
            Modifier.weight(1f),
            contentPadding = PaddingValues(bottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding() + 16.dp),
        ) {
            items(categories, key = { it.id }) { cat ->
                CategoryRow(cat, Lists.monthCount(summary, cat.id)) { onEdit(cat) }
            }
            if (categories.isNotEmpty()) {
                item(key = "new") {
                    Row(
                        Modifier
                            .padding(start = 16.dp, end = 16.dp, top = 10.dp)
                            .fillMaxWidth()
                            .height(48.dp)
                            .clip(RoundedCornerShape(24.dp))
                            .background(c.tonal)
                            .clickable(onClick = onNew),
                        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(FuddIcons.Plus, null, Modifier.size(22.dp), tint = c.ink)
                        Text("New category", style = fudd(15, 800, c.ink))
                    }
                }
            }
        }
    }
}

/** `.crow`. The default category has the badge and no edit control. */
@Composable
private fun CategoryRow(cat: Category, count: Int, onClick: () -> Unit) {
    val c = Fudd.colors
    Row(
        Modifier
            .fillMaxWidth()
            .height(53.dp)
            .then(if (cat.isDefault) Modifier else Modifier.clickable(onClick = onClick))
            .padding(start = 20.dp, end = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        CategoryDot(cat.emoji, cat.color, size = 40, emojiSize = 18)
        Column(Modifier.weight(1f)) {
            Text(cat.name, style = fudd(15, 700, c.ink), maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(Format.categoryCount(count), style = fudd(12, 500, c.mute), maxLines = 1)
        }
        if (cat.isDefault) {
            Text(
                "Default",
                style = fudd(11, 700, c.badgeText),
                modifier = Modifier
                    .padding(end = 8.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(c.key)
                    .padding(horizontal = 9.dp, vertical = 4.dp),
            )
        } else {
            Icon(FuddIcons.Pen, null, Modifier.padding(end = 10.dp).size(18.dp), tint = c.mute)
        }
    }
}

/** Screen 6: name, emoji, colour; Delete and Save. */
@Composable
fun BoxScope.CategorySheet(
    open: Boolean,
    isNew: Boolean,
    name: String,
    emoji: String,
    color: String,
    onName: (String) -> Unit,
    onEmoji: (String) -> Unit,
    onColor: (String) -> Unit,
    onDelete: () -> Unit,
    onSave: () -> Unit,
    onClose: () -> Unit,
) {
    val c = Fudd.colors
    FuddSheet(visible = open, onDismiss = onClose) {
        val focus = remember { FocusRequester() }
        val focusManager = LocalFocusManager.current
        Text(
            if (isNew) "New category" else "Edit category",
            style = fudd(18, 800, c.ink),
            modifier = Modifier.padding(top = 4.dp, bottom = 14.dp),
        )
        val fieldShape = RoundedCornerShape(14.dp)
        Column(
            Modifier
                .fillMaxWidth()
                .clip(fieldShape)
                .border(1.5.dp, c.fieldBorder, fieldShape)
                .quietClick { focus.requestFocus() }
                .padding(horizontal = 14.dp, vertical = 9.dp),
        ) {
            Text("Name", style = fudd(11, 700, c.mute))
            BasicTextField(
                value = name,
                onValueChange = onName,
                singleLine = true,
                textStyle = fudd(16, 700, c.ink),
                cursorBrush = SolidColor(c.brand),
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Done),
                modifier = Modifier
                    .padding(top = 1.dp)
                    .fillMaxWidth()
                    .focusRequester(focus),
            )
        }
        Text("Emoji", style = fudd(12, 700, c.mute), modifier = Modifier.padding(top = 14.dp, bottom = 8.dp))
        val cells = CategoryChoices.emojiCells(emoji)
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            cells.chunked(7).forEach { row ->
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    row.forEach { e ->
                        val on = e == emoji
                        Box(
                            Modifier
                                .weight(1f)
                                .height(38.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(if (on) c.ink else c.key)
                                .clickable {
                                    focusManager.clearFocus()
                                    onEmoji(e)
                                },
                            contentAlignment = Alignment.Center,
                        ) { Text(e, style = fudd(18, 400, c.ink), maxLines = 1) }
                    }
                }
            }
        }
        Text("Colour", style = fudd(12, 700, c.mute), modifier = Modifier.padding(top = 14.dp, bottom = 8.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            CategoryChoices.colors.forEach { hex ->
                val on = hex.equals(color, ignoreCase = true)
                val swatch = parseHex(hex)
                Box(
                    Modifier
                        .size(28.dp)
                        .drawBehind {
                            if (on) {
                                // box-shadow: 0 0 0 3px bg, 0 0 0 5px ink
                                drawCircle(c.ink, radius = size.minDimension / 2 + 5.dp.toPx())
                                drawCircle(c.bg, radius = size.minDimension / 2 + 3.dp.toPx())
                            }
                        }
                        .clip(CircleShape)
                        .background(swatch)
                        .clickable {
                            focusManager.clearFocus()
                            onColor(hex)
                        },
                )
            }
        }
        Row(
            Modifier
                .padding(top = 20.dp)
                .fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (!isNew) {
                Row(
                    Modifier
                        .width(112.dp)
                        .height(48.dp)
                        .clip(RoundedCornerShape(24.dp))
                        .background(c.dangerBg)
                        .clickable(onClick = onDelete),
                    horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(FuddIcons.Trash, null, Modifier.size(22.dp), tint = c.danger)
                    Text("Delete", style = fudd(15, 800, c.danger))
                }
            }
            Box(
                Modifier
                    .weight(1f)
                    .height(48.dp)
                    .clip(RoundedCornerShape(24.dp))
                    .background(c.brand)
                    .clickable(onClick = onSave),
                contentAlignment = Alignment.Center,
            ) { Text("Save", style = fudd(15, 800, Color.White)) }
        }
    }
}

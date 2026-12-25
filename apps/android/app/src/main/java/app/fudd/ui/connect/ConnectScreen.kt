package app.fudd.ui.connect

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import app.fudd.R
import app.fudd.logic.Address
import app.fudd.ui.quietClick
import app.fudd.ui.theme.Fudd
import app.fudd.ui.theme.fudd

/**
 * Connect (docs/ui-rules.md, "Sign-in screens"): the logo, `Server address`, `Sign-in key` and
 * one brand pill `Sign in` that stays above the keyboard. No other words.
 */
@Composable
fun ConnectScreen() {
    val vm: ConnectViewModel = viewModel { ConnectViewModel() }
    var address by rememberSaveable(stateSaver = TextFieldValue.Saver) {
        val start = vm.rememberedAddress.ifEmpty { Address.START }
        mutableStateOf(TextFieldValue(start, TextRange(start.length)))
    }
    // The key is never written to saved state.
    var key by remember { mutableStateOf("") }
    val addressFocus = remember { FocusRequester() }
    val keyFocus = remember { FocusRequester() }
    LaunchedEffect(Unit) {
        // With an address already there (after a sign-out), only the key is left to type.
        if (vm.rememberedAddress.isEmpty()) addressFocus.requestFocus() else keyFocus.requestFocus()
    }
    ConnectContent(
        address = address,
        onAddress = { address = it },
        key = key,
        onKey = { key = it },
        addressFocus = addressFocus,
        keyFocus = keyFocus,
        onSignIn = { vm.signIn(address.text, key) },
    )
}

@Composable
fun ConnectContent(
    address: TextFieldValue,
    onAddress: (TextFieldValue) -> Unit,
    key: String,
    onKey: (String) -> Unit,
    addressFocus: FocusRequester,
    keyFocus: FocusRequester,
    onSignIn: () -> Unit,
) {
    val c = Fudd.colors
    Column(
        Modifier
            .fillMaxSize()
            .background(c.bg)
            .windowInsetsPadding(WindowInsets.safeDrawing),
    ) {
        Column(
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Logo(Modifier.padding(top = 56.dp, bottom = 36.dp))
            Field(
                label = "Server address",
                focus = addressFocus,
            ) {
                BasicTextField(
                    value = address,
                    onValueChange = onAddress,
                    singleLine = true,
                    textStyle = fudd(16, 700, c.ink),
                    cursorBrush = SolidColor(c.brand),
                    keyboardOptions = KeyboardOptions(
                        capitalization = KeyboardCapitalization.None,
                        autoCorrectEnabled = false,
                        keyboardType = KeyboardType.Uri,
                        imeAction = ImeAction.Next,
                    ),
                    keyboardActions = KeyboardActions(onNext = { keyFocus.requestFocus() }),
                    modifier = it,
                )
            }
            Spacer(Modifier.height(12.dp))
            Field(
                label = "Sign-in key",
                focus = keyFocus,
            ) {
                BasicTextField(
                    value = key,
                    onValueChange = onKey,
                    singleLine = true,
                    textStyle = fudd(16, 700, c.ink),
                    cursorBrush = SolidColor(c.brand),
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(
                        capitalization = KeyboardCapitalization.None,
                        autoCorrectEnabled = false,
                        keyboardType = KeyboardType.Password,
                        imeAction = ImeAction.Done,
                    ),
                    keyboardActions = KeyboardActions(onDone = { onSignIn() }),
                    modifier = it,
                )
            }
            Spacer(Modifier.height(20.dp))
        }
        // The brand pill of the sheets (Save), at full width, above the keyboard.
        Box(
            Modifier
                .padding(start = 20.dp, end = 20.dp, top = 8.dp, bottom = 16.dp)
                .fillMaxWidth()
                .height(48.dp)
                .clip(RoundedCornerShape(24.dp))
                .background(c.brand)
                .clickable(onClick = onSignIn),
            contentAlignment = Alignment.Center,
        ) { Text("Sign in", style = fudd(15, 800, Color.White)) }
    }
}

/** The web app's logo (orange rounded square with the white double-d mark, then `fudd`), drawn larger. */
@Composable
private fun Logo(modifier: Modifier = Modifier) {
    val c = Fudd.colors
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(11.dp)) {
        Box(
            Modifier
                .size(40.dp)
                .clip(RoundedCornerShape(13.dp))
                .background(c.brand),
        ) { Image(painterResource(R.drawable.fudd_mark), contentDescription = null, modifier = Modifier.fillMaxSize()) }
        Text("fudd", style = fudd(26, 800, c.ink), maxLines = 1)
    }
}

/** The category sheet's field: rounded border, small label on top, the value under it. */
@Composable
private fun Field(
    label: String,
    focus: FocusRequester,
    input: @Composable (Modifier) -> Unit,
) {
    val c = Fudd.colors
    val shape = RoundedCornerShape(14.dp)
    Column(
        Modifier
            .fillMaxWidth()
            .clip(shape)
            .border(1.5.dp, c.fieldBorder, shape)
            .quietClick { focus.requestFocus() }
            .padding(horizontal = 14.dp, vertical = 9.dp),
    ) {
        Text(label, style = fudd(11, 700, c.mute))
        input(
            Modifier
                .padding(top = 1.dp)
                .fillMaxWidth()
                .focusRequester(focus),
        )
    }
}

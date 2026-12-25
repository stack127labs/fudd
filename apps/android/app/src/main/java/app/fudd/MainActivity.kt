package app.fudd

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.core.graphics.drawable.toDrawable
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import app.fudd.ui.HapticHost
import app.fudd.ui.ToastHost
import app.fudd.ui.nav.FuddNavHost
import app.fudd.ui.theme.DesignScale
import app.fudd.ui.theme.Fudd
import app.fudd.ui.theme.FuddTheme
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        applyBars(Services.theme.dark.value)
        super.onCreate(savedInstanceState)
        setContent {
            val dark by Services.theme.dark.collectAsStateWithLifecycle()
            LaunchedEffect(dark) { applyBars(dark) }
            FuddTheme(dark) { DesignScale { Root() } }
        }
        // Live updates run only while the app is on screen, so they cost nothing in the background.
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) { Services.store.follow() }
        }
    }

    override fun onStart() {
        super.onStart()
        Services.updater.check()
    }

    /** Edge to edge: bars are transparent so they show the screen behind, with icons to match the theme. */
    private fun applyBars(dark: Boolean) {
        val style = if (dark) {
            SystemBarStyle.dark(Color.TRANSPARENT)
        } else {
            SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
        }
        enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
        window.setBackgroundDrawable((if (dark) 0xFF1A1411.toInt() else 0xFFFFFBF9.toInt()).toDrawable())
    }
}

@Composable
private fun Root() {
    Box(
        Modifier
            .fillMaxSize()
            .background(Fudd.colors.bg),
    ) {
        FuddNavHost()
        ToastHost()
        HapticHost()
    }
}

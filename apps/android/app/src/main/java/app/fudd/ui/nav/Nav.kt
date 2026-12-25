package app.fudd.ui.nav

import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import app.fudd.Services
import app.fudd.data.Payment
import app.fudd.ui.categories.CategoriesScreen
import app.fudd.ui.connect.ConnectScreen
import app.fudd.ui.editor.EditorScreen
import app.fudd.ui.history.HistoryScreen
import kotlinx.serialization.Serializable

@Serializable
object ConnectRoute

@Serializable
object AddRoute

@Serializable
object HistoryRoute

@Serializable
object CategoriesRoute

/** The payment travels in the route, so Edit survives process death without a fetch. */
@Serializable
data class EditRoute(
    val id: String,
    val amountMinor: Long,
    val categoryId: String,
    val note: String,
    val paidAt: String,
)

fun Payment.toEditRoute() = EditRoute(id, amountMinor, categoryId, note, paidAt)

/** Back that never pops the start screen (a double tap on back must not leave a blank host). */
fun NavHostController.goBack() {
    if (previousBackStackEntry != null) popBackStack()
}

/**
 * Signed in, the app opens on Add payment; signed out, on Connect. A sign-in, a sign-out or a
 * session the server no longer accepts swaps the whole back stack, so back never returns to the
 * other side.
 */
@Composable
fun FuddNavHost() {
    val nav = rememberNavController()
    val session by Services.session.state.collectAsStateWithLifecycle()
    val signedIn = session.signedIn
    val start = remember { if (Services.session.current.signedIn) AddRoute else ConnectRoute }
    LaunchedEffect(signedIn) {
        val onConnect = nav.currentDestination?.hasRoute<ConnectRoute>() == true
        if (signedIn == !onConnect) return@LaunchedEffect
        nav.navigate(if (signedIn) AddRoute else ConnectRoute) {
            popUpTo(nav.graph.id) { inclusive = true }
            launchSingleTop = true
        }
    }
    NavHost(
        navController = nav,
        startDestination = start,
        enterTransition = { fadeIn(tween(180)) },
        exitTransition = { fadeOut(tween(180)) },
        popEnterTransition = { fadeIn(tween(180)) },
        popExitTransition = { fadeOut(tween(180)) },
    ) {
        composable<ConnectRoute> {
            ConnectScreen()
        }
        composable<AddRoute> {
            EditorScreen(
                onBack = {},
                onOpenHistory = { nav.navigate(HistoryRoute) { launchSingleTop = true } },
                onOpenCategories = { nav.navigate(CategoriesRoute) { launchSingleTop = true } },
            )
        }
        composable<EditRoute> {
            EditorScreen(
                onBack = { nav.goBack() },
                onOpenHistory = {},
                onOpenCategories = {},
            )
        }
        composable<HistoryRoute> {
            HistoryScreen(
                onBack = { nav.goBack() },
                onEdit = { p -> nav.navigate(p.toEditRoute()) { launchSingleTop = true } },
            )
        }
        composable<CategoriesRoute> {
            CategoriesScreen(onBack = { nav.goBack() })
        }
    }
}

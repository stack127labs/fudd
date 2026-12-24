package app.fudd.ui.nav

import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.runtime.Composable
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import app.fudd.data.Payment
import app.fudd.ui.categories.CategoriesScreen
import app.fudd.ui.editor.EditorScreen
import app.fudd.ui.history.HistoryScreen
import kotlinx.serialization.Serializable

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

@Composable
fun FuddNavHost() {
    val nav = rememberNavController()
    NavHost(
        navController = nav,
        startDestination = AddRoute,
        enterTransition = { fadeIn(tween(180)) },
        exitTransition = { fadeOut(tween(180)) },
        popEnterTransition = { fadeIn(tween(180)) },
        popExitTransition = { fadeOut(tween(180)) },
    ) {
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

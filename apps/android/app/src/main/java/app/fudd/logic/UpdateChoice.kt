package app.fudd.logic

import app.fudd.data.AppBuild

/** Where a newer build of the app can come from (docs/ui-rules.md, "App updates (Android)"). */
enum class BuildPlace {
    /** The official releases on GitHub. */
    Releases,

    /** The person's own server (`GET /api/app/android`). */
    Server,
}

data class UpdateOffer(val place: BuildPlace, val build: AppBuild)

object UpdateChoice {
    /** At most one look at GitHub this often. */
    const val RELEASES_EVERY_MS = 6 * 60 * 60 * 1000L

    private val HEX64 = Regex("^[0-9a-f]{64}$")

    /** A build that can be downloaded and checked. Anything else is ignored. */
    fun usable(b: AppBuild?): Boolean =
        b != null && b.versionCode > 0 && b.sizeBytes > 0 && HEX64.matches(b.sha256.lowercase())

    /**
     * The build to offer: the higher `versionCode` of the two places, if it is above [installed].
     * On a tie the person's own server wins: it is the one they chose to publish to.
     */
    fun choose(installed: Int, releases: AppBuild?, server: AppBuild?): UpdateOffer? {
        val r = releases?.takeIf { usable(it) && it.versionCode > installed }
        val s = server?.takeIf { usable(it) && it.versionCode > installed }
        return when {
            r == null && s == null -> null
            s == null -> UpdateOffer(BuildPlace.Releases, r!!)
            r == null || s.versionCode >= r.versionCode -> UpdateOffer(BuildPlace.Server, s)
            else -> UpdateOffer(BuildPlace.Releases, r)
        }
    }

    /** Whether it is time to look at GitHub again. A clock that went back counts as due. */
    fun releasesDue(lastLookMs: Long, nowMs: Long): Boolean =
        lastLookMs <= 0L || nowMs < lastLookMs || nowMs - lastLookMs >= RELEASES_EVERY_MS
}

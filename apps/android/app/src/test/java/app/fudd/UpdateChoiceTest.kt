package app.fudd

import app.fudd.data.AppBuild
import app.fudd.logic.BuildPlace
import app.fudd.logic.UpdateChoice
import app.fudd.logic.UpdateOffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class UpdateChoiceTest {
    private val sha = "021ad7" + "0".repeat(58)
    private fun build(code: Int, sha256: String = sha, size: Long = 9_294_193) = AppBuild(code, "1.$code", size, sha256)

    @Test
    fun nothingNewerMeansNoOffer() {
        assertNull(UpdateChoice.choose(7, null, null))
        assertNull(UpdateChoice.choose(7, build(7), build(6)))
        assertNull(UpdateChoice.choose(7, build(5), null))
    }

    @Test
    fun theHigherBuildWins() {
        assertEquals(UpdateOffer(BuildPlace.Releases, build(9)), UpdateChoice.choose(7, build(9), build(8)))
        assertEquals(UpdateOffer(BuildPlace.Server, build(10)), UpdateChoice.choose(7, build(9), build(10)))
    }

    @Test
    fun onePlaceIsEnough() {
        assertEquals(UpdateOffer(BuildPlace.Releases, build(8)), UpdateChoice.choose(7, build(8), null))
        assertEquals(UpdateOffer(BuildPlace.Server, build(8)), UpdateChoice.choose(7, null, build(8)))
        // The other place has an older build than the installed one: it is ignored.
        assertEquals(UpdateOffer(BuildPlace.Server, build(8)), UpdateChoice.choose(7, build(3), build(8)))
    }

    @Test
    fun aTieGoesToTheOwnServer() {
        assertEquals(UpdateOffer(BuildPlace.Server, build(8)), UpdateChoice.choose(7, build(8), build(8)))
    }

    @Test
    fun aBuildThatCannotBeCheckedIsIgnored() {
        assertNull(UpdateChoice.choose(7, build(9, sha256 = "abc"), null))
        assertNull(UpdateChoice.choose(7, build(9, size = 0), null))
        assertEquals(UpdateOffer(BuildPlace.Server, build(8)), UpdateChoice.choose(7, build(9, sha256 = ""), build(8)))
        assertTrue(UpdateChoice.usable(build(9, sha256 = sha.uppercase())))
        assertFalse(UpdateChoice.usable(null))
    }

    @Test
    fun githubAtMostEverySixHours() {
        val six = UpdateChoice.RELEASES_EVERY_MS
        val now = 1_800_000_000_000L
        assertTrue(UpdateChoice.releasesDue(0L, now))
        assertFalse(UpdateChoice.releasesDue(now - 1_000, now))
        assertFalse(UpdateChoice.releasesDue(now - six + 1, now))
        assertTrue(UpdateChoice.releasesDue(now - six, now))
        assertTrue(UpdateChoice.releasesDue(now + 60_000, now)) // the clock went back
    }
}

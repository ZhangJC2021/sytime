package cn.szzxai.sytime.android.features.campus

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.runtime.BroadcastFrameClock
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class CampusLabelFadeTest {
    @Test
    fun overlappingLabelsFadeThroughWithoutDimmingUnchangedLabels() = runTest {
        val old = label("old", 50f)
        val new = label("new", 60f)
        val unchanged = label("unchanged", 200f)
        val fade = requireNotNull(CampusLabelFade.between(listOf(old, unchanged), listOf(new, unchanged), null))
        val exit = fade.exiting.single()
        val clock = BroadcastFrameClock()
        launch(clock) { fade.play(tween(100, easing = LinearEasing)) }
        runCurrent()

        clock.sendFrame(0L)
        runCurrent()
        clock.sendFrame(20_000_000L)
        runCurrent()
        assertTrue(fade.alpha(exit) in 0.01f..0.99f)
        assertEquals(0f, fade.alpha("new"), 0f)
        assertFalse(fade.isInteractive("new"))
        assertEquals(1f, fade.alpha("unchanged"), 0f)

        clock.sendFrame(60_000_000L)
        runCurrent()
        assertEquals(0f, fade.alpha(exit), 0f)
        assertTrue(fade.alpha("new") in 0.01f..0.99f)

        clock.sendFrame(100_000_000L)
        runCurrent()
        assertTrue(fade.isInteractive("new"))
    }

    @Test
    fun independentLabelsFadeAtTheSameTimeAndCanResumeFromTheirCurrentOpacity() = runTest {
        val old = label("old", 50f)
        val new = label("new", 200f)
        val fade = requireNotNull(CampusLabelFade.between(listOf(old), listOf(new), null))
        val clock = BroadcastFrameClock()
        val animation = launch(clock) { fade.play(tween(100, easing = LinearEasing)) }
        runCurrent()
        clock.sendFrame(0L)
        runCurrent()
        clock.sendFrame(20_000_000L)
        runCurrent()

        assertEquals(0.2f, fade.alpha("new"), 0.001f)
        val interrupted = requireNotNull(CampusLabelFade.between(listOf(new), listOf(old), fade))
        assertEquals(fade.alpha(fade.exiting.single()), interrupted.alpha("old"), 0f)
        assertEquals(fade.alpha("new"), interrupted.alpha(interrupted.exiting.single()), 0f)
        animation.cancel()
    }

    private fun label(id: String, centerX: Float) = ProjectedPlaceLabel(
        place = CampusPlace(id = id, name = id, category = "teaching", x = 0.0, y = 0.0),
        centerX = centerX,
        centerY = 100f,
        selected = false,
        widthPx = 70f,
        heightPx = 26f,
    )
}

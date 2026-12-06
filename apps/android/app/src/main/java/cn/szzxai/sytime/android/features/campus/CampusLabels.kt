package cn.szzxai.sytime.android.features.campus

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FiniteAnimationSpec
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.hideFromAccessibility
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import kotlin.math.roundToInt

internal class CampusLabelFade private constructor(
    val exiting: List<Exit>,
    private val entering: Map<String, Float>,
    private val fadeThrough: Boolean,
) {
    data class Exit(val label: ProjectedPlaceLabel, val startAlpha: Float)

    private val progress = Animatable(0f)
    private val enterProgress: Float
        get() = if (fadeThrough) {
            ((progress.value - FadeThroughThreshold) / (1f - FadeThroughThreshold)).coerceIn(0f, 1f)
        } else {
            progress.value.coerceIn(0f, 1f)
        }

    fun alpha(id: String): Float = entering[id]?.let { it + (1f - it) * enterProgress } ?: 1f

    fun alpha(exit: Exit): Float {
        val end = if (fadeThrough) FadeThroughThreshold else 1f
        return exit.startAlpha * (1f - (progress.value / end).coerceIn(0f, 1f))
    }

    fun isInteractive(id: String): Boolean = alpha(id) >= 1f

    suspend fun play(spec: FiniteAnimationSpec<Float>) {
        progress.animateTo(1f, spec)
    }

    companion object {
        // As in Material Fade Through, newly visible labels wait for conflicting labels to exit.
        private const val FadeThroughThreshold = 0.35f

        fun between(
            previous: List<ProjectedPlaceLabel>,
            next: List<ProjectedPlaceLabel>,
            previousFade: CampusLabelFade?,
        ): CampusLabelFade? {
            val previousById = previous.associateBy { it.place.id }
            val nextIds = next.mapTo(hashSetOf()) { it.place.id }
            val priorExits = previousFade?.exiting.orEmpty().associateBy { it.label.place.id }
            val exiting = buildList {
                for (label in previous) {
                    if (label.place.id in nextIds) continue
                    val alpha = previousFade?.alpha(label.place.id) ?: 1f
                    if (alpha > 0f) add(Exit(label, alpha))
                }
                for ((id, exit) in priorExits) {
                    if (id in nextIds) continue
                    val alpha = previousFade?.alpha(exit) ?: 0f
                    if (alpha > 0f) add(Exit(exit.label, alpha))
                }
            }
            val entering = buildMap {
                for (label in next) {
                    val id = label.place.id
                    val alpha = if (id in previousById) {
                        previousFade?.alpha(id) ?: 1f
                    } else {
                        priorExits[id]?.let { previousFade?.alpha(it) } ?: 0f
                    }
                    if (alpha < 1f) put(id, alpha)
                }
            }
            if (entering.isEmpty() && exiting.isEmpty()) return null
            val fadeThrough = next.any { label ->
                label.place.id in entering && exiting.any { it.label.overlaps(label) }
            }
            return CampusLabelFade(exiting, entering, fadeThrough)
        }
    }
}

@Composable
internal fun CampusLabels(
    labels: List<ProjectedPlaceLabel>,
    fade: CampusLabelFade?,
    dark: Boolean,
    onSelect: (CampusPlace) -> Unit,
) {
    Box(Modifier.fillMaxSize()) {
        fade?.exiting?.forEach { exit ->
            key(exit.label.place.id) {
                CampusLabel(exit.label, dark, interactive = false, alpha = { fade.alpha(exit) }, onSelect = onSelect)
            }
        }
        labels.forEach { label ->
            key(label.place.id) {
                val id = label.place.id
                val interactive by remember(fade, id) {
                    derivedStateOf { fade?.isInteractive(id) != false }
                }
                CampusLabel(label, dark, interactive, alpha = { fade?.alpha(id) ?: 1f }, onSelect = onSelect)
            }
        }
    }
}

@Composable
private fun CampusLabel(
    label: ProjectedPlaceLabel,
    dark: Boolean,
    interactive: Boolean,
    alpha: () -> Float,
    onSelect: (CampusPlace) -> Unit,
) {
    val background = if (dark) Color(0xFF1B231E) else Color(0xFFFFFDF4)
    val text = if (dark) Color(0xFFE4ECE6) else Color(0xFF3A493D)
    val outline by animateColorAsState(
        targetValue = if (label.selected) MaterialTheme.colorScheme.primary else text.copy(alpha = 0.2f),
        animationSpec = MaterialTheme.motionScheme.fastEffectsSpec(),
        label = "campusLabelOutline",
    )
    Surface(
        color = background,
        contentColor = text,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.5.dp, outline),
        shadowElevation = 1.dp,
        modifier = Modifier
            .offset {
                IntOffset(
                    (label.centerX - label.widthPx * 0.5f).roundToInt(),
                    (label.centerY - label.heightPx * 0.5f).roundToInt(),
                )
            }
            .graphicsLayer { this.alpha = alpha() }
            .then(
                if (interactive) {
                    Modifier
                        .selectable(selected = label.selected, onClick = { onSelect(label.place) })
                        .semantics {
                            contentDescription = "${label.place.name}，${label.place.categoryName}，${label.place.summary}"
                        }
                } else {
                    Modifier.clearAndSetSemantics { hideFromAccessibility() }
                },
            ),
    ) {
        Text(
            text = label.place.name,
            style = MaterialTheme.typography.labelSmall,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
        )
    }
}

package cn.szzxai.sytime.android.features.campus

import android.content.Context
import cn.szzxai.sytime.android.core.SytimeLabels
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

enum class CampusMapMode(
    val label: String,
    val initialPitch: Double,
    val maximumPitch: Double,
    val initialBearing: Double,
) {
    OVERVIEW("2.5D", 32.0, 55.0, -22.0),
    FLAT("2D", 0.0, 0.0, -22.0),
    EXPERIMENTAL("实验性", 42.0, 60.0, -18.0),
}

@Serializable
data class CampusCatalog(
    val places: List<CampusPlace>,
    val sources: Map<String, Source> = emptyMap(),
) {
    @Serializable
    data class Source(
        val label: String,
        val url: String,
    )
}

@Serializable
data class CampusPlace(
    val id: String,
    val name: String,
    val category: String,
    val icon: String = "",
    val area: String = "",
    val description: String = "",
    val summary: String = "",
    val x: Double,
    val y: Double,
    val size: Double = 60.0,
    val height: Double? = null,
    val groundLabel: Boolean = false,
    val alias: String? = null,
    val sources: List<String>? = null,
) {
    val categoryName: String
        get() = SytimeLabels.campusCategories[category] ?: "校园"

    fun matches(query: String, categoryFilter: String): Boolean {
        if (categoryFilter.isNotEmpty() && category != categoryFilter) return false
        val q = query.trim().lowercase()
        if (q.isEmpty()) return true
        val haystack = "$name ${alias.orEmpty()} $summary $description $area $categoryName".lowercase()
        return haystack.contains(q)
    }
}

@Serializable
data class CampusSceneData(
    val overview: List<Shape> = emptyList(),
    val experimental: List<Shape> = emptyList(),
    val meshes: List<Mesh> = emptyList(),
    val details: Map<String, Detail> = emptyMap(),
) {
    @Serializable
    data class Shape(
        val rings: List<List<List<Double>>>,
        val line: Boolean = false,
        val width: Double = 1.0,
        val color: String,
        val place: String? = null,
        val building: Boolean = false,
        val height: Double = 0.0,
        val base: Double = 0.0,
    )

    @Serializable
    data class Mesh(
        val place: String? = null,
        val color: String,
        val vertices: List<Float>,
    )

    @Serializable
    data class Detail(
        val text: String,
        val height: Double = 0.0,
    )
}

data class CampusCamera(
    val x: Double = 0.0,
    val z: Double = 0.0,
    val scale: Double = 850.0,
    val bearing: Double = -22.0,
    val pitch: Double = 32.0,
) {
    val compassBearing: Int
        get() = (atan2(sin(bearing * PI / 180.0), cos(bearing * PI / 180.0)) * 180.0 / PI).roundToInt()

    fun facingNorth(): CampusCamera = copy(bearing = kotlin.math.round(bearing / 360.0) * 360.0)

    fun constrained(mode: CampusMapMode, fitScale: Double): CampusCamera = copy(
        x = x.coerceIn(-600.0, 600.0),
        z = z.coerceIn(-870.0, 870.0),
        scale = scale.coerceIn(max(20.0, fitScale / 10.0), max(100.0, fitScale * 1.5)),
        pitch = pitch.coerceIn(0.0, mode.maximumPitch),
    )
}

object CampusAssetRepository {
    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    @Volatile
    private var cachedCatalog: CampusCatalog? = null

    @Volatile
    private var cachedScene: CampusSceneData? = null

    fun loadCatalog(context: Context): CampusCatalog? {
        cachedCatalog?.let { return it }
        return runCatching {
            val raw = context.assets.open("CampusPlaces.json").bufferedReader().use { it.readText() }
            json.decodeFromString(CampusCatalog.serializer(), raw).also { cachedCatalog = it }
        }.getOrNull()
    }

    fun loadScene(context: Context): CampusSceneData? {
        cachedScene?.let { return it }
        return runCatching {
            val raw = context.assets.open("CampusScene.json").bufferedReader().use { it.readText() }
            json.decodeFromString(CampusSceneData.serializer(), raw).also { cachedScene = it }
        }.getOrNull()
    }
}

/**
 * Pure geometry helpers for polygon triangulation (ear clipping with hole bridge merging) and hit testing.
 */
object CampusGeometry {
    data class Vec2(val x: Float, val y: Float)

    fun parseHexColor(hex: String): FloatArray {
        val clean = hex.removePrefix("#")
        val rgb = clean.toLongOrNull(16) ?: 0xE0E0E0L
        return floatArrayOf(
            ((rgb shr 16) and 0xFF) / 255f,
            ((rgb shr 8) and 0xFF) / 255f,
            (rgb and 0xFF) / 255f,
        )
    }

    fun signedArea(ring: List<Vec2>): Float {
        if (ring.size < 3) return 0f
        var sum = 0.0
        for (i in ring.indices) {
            val a = ring[i]
            val b = ring[(i + 1) % ring.size]
            sum += (a.x.toDouble() * b.y.toDouble() - b.x.toDouble() * a.y.toDouble())
        }
        return (sum * 0.5).toFloat()
    }

    fun cleanRing(raw: List<List<Double>>): List<Vec2> {
        val pts = mutableListOf<Vec2>()
        for (p in raw) {
            if (p.size < 2) continue
            val v = Vec2((p[0] - 500.0).toFloat(), (p[1] - 770.0).toFloat())
            val prev = pts.lastOrNull()
            if (prev == null || kotlin.math.abs(prev.x - v.x) > 1e-4f || kotlin.math.abs(prev.y - v.y) > 1e-4f) {
                pts.add(v)
            }
        }
        if (pts.size > 1) {
            val first = pts.first()
            val last = pts.last()
            if (kotlin.math.abs(first.x - last.x) < 1e-4f && kotlin.math.abs(first.y - last.y) < 1e-4f) {
                pts.removeAt(pts.lastIndex)
            }
        }
        return pts
    }

    fun pointInPolygon(px: Float, py: Float, rings: List<List<Vec2>>): Boolean {
        var inside = false
        for (ring in rings) {
            if (ring.size < 3) continue
            var j = ring.lastIndex
            for (i in ring.indices) {
                val xi = ring[i].x
                val yi = ring[i].y
                val xj = ring[j].x
                val yj = ring[j].y
                val intersect = ((yi > py) != (yj > py)) &&
                    (px < (xj - xi) * (py - yi) / ((yj - yi).takeIf { it != 0f } ?: 1e-6f) + xi)
                if (intersect) inside = !inside
                j = i
            }
        }
        return inside
    }

    /**
     * Triangulates a polygon (outer ring + optional holes) into a flat list of triangle vertices (3 per triangle).
     */
    fun triangulate(rings: List<List<Vec2>>): List<Vec2> {
        if (rings.isEmpty()) return emptyList()
        val outerRaw = rings[0]
        if (outerRaw.size < 3) return emptyList()

        // Ensure outer ring is CCW (positive signed area in X-Z plane)
        var poly = if (signedArea(outerRaw) < 0f) outerRaw.reversed().toMutableList() else outerRaw.toMutableList()

        // Merge any hole rings into the outer ring using bridges from rightmost hole vertex
        val holes = rings.drop(1).filter { it.size >= 3 }.map { ring ->
            if (signedArea(ring) > 0f) ring.reversed() else ring
        }.sortedByDescending { ring -> ring.maxOf { it.x } }

        for (hole in holes) {
            poly = mergeHole(poly, hole)
        }

        return earClip(poly)
    }

    private fun mergeHole(outer: MutableList<Vec2>, hole: List<Vec2>): MutableList<Vec2> {
        val holeRightIdx = hole.indices.maxByOrNull { hole[it].x } ?: return outer
        val m = hole[holeRightIdx]
        var bestOuterIdx = 0
        var bestDistSq = Float.MAX_VALUE
        for (i in outer.indices) {
            val v = outer[i]
            val dx = v.x - m.x
            val dy = v.y - m.y
            val distSq = dx * dx + dy * dy
            if (v.x >= m.x - 1e-3f && distSq < bestDistSq) {
                bestDistSq = distSq
                bestOuterIdx = i
            }
        }
        if (bestDistSq == Float.MAX_VALUE) {
            for (i in outer.indices) {
                val dx = outer[i].x - m.x
                val dy = outer[i].y - m.y
                val d = dx * dx + dy * dy
                if (d < bestDistSq) {
                    bestDistSq = d
                    bestOuterIdx = i
                }
            }
        }

        val merged = ArrayList<Vec2>(outer.size + hole.size + 2)
        for (i in 0..bestOuterIdx) merged.add(outer[i])
        for (k in hole.indices) merged.add(hole[(holeRightIdx + k) % hole.size])
        merged.add(hole[holeRightIdx])
        for (i in bestOuterIdx until outer.size) merged.add(outer[i])
        return merged
    }

    private fun earClip(polygon: List<Vec2>): List<Vec2> {
        if (polygon.size < 3) return emptyList()
        val verts = polygon.toMutableList()
        val out = ArrayList<Vec2>((verts.size - 2) * 3)
        var guard = verts.size * verts.size + 10

        while (verts.size > 3 && guard-- > 0) {
            var earFound = false
            val n = verts.size
            for (i in 0 until n) {
                val prev = verts[(i - 1 + n) % n]
                val curr = verts[i]
                val next = verts[(i + 1) % n]
                if (cross(prev, curr, next) <= 1e-5f) continue
                var containsAny = false
                for (j in 0 until n) {
                    if (j == i || j == (i - 1 + n) % n || j == (i + 1) % n) continue
                    val p = verts[j]
                    if (samePoint(p, prev) || samePoint(p, curr) || samePoint(p, next)) continue
                    if (pointInTriangle(p, prev, curr, next)) {
                        containsAny = true
                        break
                    }
                }
                if (!containsAny) {
                    out.add(prev)
                    out.add(curr)
                    out.add(next)
                    verts.removeAt(i)
                    earFound = true
                    break
                }
            }
            if (!earFound) {
                // Fallback: clip the triangle with largest positive area or drop collinear vertex
                var bestIdx = 0
                var bestArea = -Float.MAX_VALUE
                for (i in verts.indices) {
                    val c = cross(verts[(i - 1 + verts.size) % verts.size], verts[i], verts[(i + 1) % verts.size])
                    if (c > bestArea) {
                        bestArea = c
                        bestIdx = i
                    }
                }
                val prev = verts[(bestIdx - 1 + verts.size) % verts.size]
                val curr = verts[bestIdx]
                val next = verts[(bestIdx + 1) % verts.size]
                if (bestArea > 1e-5f) {
                    out.add(prev)
                    out.add(curr)
                    out.add(next)
                }
                verts.removeAt(bestIdx)
            }
        }
        if (verts.size == 3 && cross(verts[0], verts[1], verts[2]) > 1e-5f) {
            out.add(verts[0])
            out.add(verts[1])
            out.add(verts[2])
        }
        return out
    }

    private fun samePoint(a: Vec2, b: Vec2): Boolean =
        kotlin.math.abs(a.x - b.x) < 1e-4f && kotlin.math.abs(a.y - b.y) < 1e-4f

    private fun cross(a: Vec2, b: Vec2, c: Vec2): Float =
        (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)

    private fun pointInTriangle(p: Vec2, a: Vec2, b: Vec2, c: Vec2): Boolean {
        val d1 = cross(a, b, p)
        val d2 = cross(b, c, p)
        val d3 = cross(c, a, p)
        val hasNeg = (d1 < -1e-5f) || (d2 < -1e-5f) || (d3 < -1e-5f)
        val hasPos = (d1 > 1e-5f) || (d2 > 1e-5f) || (d3 > 1e-5f)
        return !(hasNeg && hasPos)
    }
}

/**
 * Unified light/dark color palette matching Web MapLibre and iOS SceneKit campus themes.
 */
object CampusMapPalette {
    val lightBackground = floatArrayOf(0.941f, 0.933f, 0.898f) // #f0eee5
    val darkBackground = floatArrayOf(0.078f, 0.098f, 0.086f) // #141916

    private val darkHexMap = mapOf(
        "#f0eee5" to "#141916",
        "#e3dfd6" to "#1c231f",
        "#e4e9d4" to "#1a241e",
        "#e5ddc8" to "#252c28",
        "#d5d6c7" to "#252c28",
        "#e2daca" to "#232925",
        "#c1d7ac" to "#243829",
        "#cbdcb8" to "#29402e",
        "#a3d2d8" to "#1d3c47",
        "#82b3ac" to "#234542",
        "#d8a185" to "#5b4136",
        "#cb927e" to "#5c3932",
        "#bb675b" to "#633630",
        "#8cae8d" to "#253f2a",
        "#a0bb81" to "#2c472c",
        "#84b078" to "#26422a",
        "#a9c696" to "#325236",
        "#91b980" to "#2e4e32",
        "#fffdf4" to "#343e38",
        "#fffbed" to "#8fa195",
        "#b2ada0" to "#474e48",
        "#ede3cc" to "#4a483f",
        "#dfb58e" to "#664c38",
        "#e8c990" to "#695637",
        "#c5cddb" to "#434e61",
        "#e4b89e" to "#684b3e",
        "#d6d8cf" to "#474d49",
        "#eee8da" to "#524f46",
        "#cfbea5" to "#594c3d",
        "#e9deca" to "#595143",
        "#c58566" to "#6b4333",
        "#9f6e54" to "#5a3b2c",
    )

    fun darkRgbForHex(hex: String): FloatArray {
        val mapped = darkHexMap[hex.lowercase()]
        if (mapped != null) return CampusGeometry.parseHexColor(mapped)
        val rgb = CampusGeometry.parseHexColor(hex)
        val r = rgb[0]
        val g = rgb[1]
        val b = rgb[2]
        val luma = 0.299f * r + 0.587f * g + 0.114f * b
        return floatArrayOf(
            ((luma + (r - luma) * 0.85f) * 0.45f + 0.05f).coerceIn(0f, 1f),
            ((luma + (g - luma) * 0.85f) * 0.47f + 0.06f).coerceIn(0f, 1f),
            ((luma + (b - luma) * 0.85f) * 0.48f + 0.06f).coerceIn(0f, 1f),
        )
    }
}

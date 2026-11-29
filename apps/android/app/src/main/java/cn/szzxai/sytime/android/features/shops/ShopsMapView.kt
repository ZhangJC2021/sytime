package cn.szzxai.sytime.android.features.shops

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.FilterCenterFocus
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FloatingToolbarDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalFloatingToolbar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import cn.szzxai.sytime.android.core.Gcj02Converter
import cn.szzxai.sytime.android.core.GeoPoint
import cn.szzxai.sytime.android.core.JsonValue
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.Locale
import java.util.concurrent.TimeUnit
import kotlin.math.PI
import kotlin.math.atan
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sinh
import kotlin.math.tan

private val tileHttpClient: OkHttpClient by lazy {
    OkHttpClient.Builder()
        .connectTimeout(6, TimeUnit.SECONDS)
        .readTimeout(8, TimeUnit.SECONDS)
        .build()
}

private object SlippyTileCache {
    private val map = LinkedHashMap<String, Bitmap>(64, 0.75f, true)
    private val inflight = HashSet<String>()

    @Synchronized
    fun get(key: String): Bitmap? = map[key]

    @Synchronized
    fun isEmpty(): Boolean = map.isEmpty()

    @Synchronized
    fun markInflight(key: String): Boolean = inflight.add(key)

    @Synchronized
    fun clearInflight(key: String) {
        inflight.remove(key)
    }

    @Synchronized
    fun put(key: String, bmp: Bitmap) {
        map[key] = bmp
        if (map.size > 96) {
            val eldest = map.entries.firstOrNull()?.key
            if (eldest != null) map.remove(eldest)
        }
    }
}

private fun lonToUnitX(lon: Double): Double = (lon + 180.0) / 360.0

private fun latToUnitY(lat: Double): Double {
    val clamped = lat.coerceIn(-85.05112878, 85.05112878)
    val rad = clamped * PI / 180.0
    return (1.0 - ln(tan(rad) + 1.0 / cos(rad)) / PI) / 2.0
}

private fun unitXToLon(unitX: Double): Double = unitX * 360.0 - 180.0

private fun unitYToLat(unitY: Double): Double {
    val n = PI - 2.0 * PI * unitY
    return 180.0 / PI * atan(sinh(n))
}

data class ShopMapPoint(
    val shopId: Int,
    val key: String,
    val name: String,
    val type: String,
    val address: String,
    val walkMin: String,
    val distanceM: String,
    val ratingAvg: Double?,
    val reviewsCount: Int,
    val latitude: Double,
    val longitude: Double,
    val unitX: Double,
    val unitY: Double,
)

class ShopMapIndex(
    val signature: String,
    val points: List<ShopMapPoint>,
    val minLat: Double,
    val maxLat: Double,
    val minLng: Double,
    val maxLng: Double,
) {
    override fun equals(other: Any?): Boolean = other is ShopMapIndex && signature == other.signature
    override fun hashCode(): Int = signature.hashCode()

    fun initialCamera(campusWgs: GeoPoint): Triple<Double, Double, Double> {
        if (points.isEmpty()) return Triple(campusWgs.latitude, campusWgs.longitude, 14.5)
        if (points.size == 1) return Triple(points[0].latitude, points[0].longitude, 16.0)
        val latSpan = maxLat - minLat
        val lngSpan = maxLng - minLng
        if (latSpan <= 0.08 && lngSpan <= 0.08) {
            val midLat = (minLat + maxLat) * 0.5
            val midLng = (minLng + maxLng) * 0.5
            val span = max(latSpan, lngSpan).coerceAtLeast(0.004)
            val estZoom = (ln(0.36 / span) / ln(2.0) + 11.0).coerceIn(13.0, 16.5)
            return Triple(midLat, midLng, estZoom)
        }
        return Triple(campusWgs.latitude, campusWgs.longitude, 14.5)
    }

    companion object {
        val EMPTY = ShopMapIndex("empty", emptyList(), 0.0, 0.0, 0.0, 0.0)

        fun build(shops: List<JsonValue>, signature: String? = null): ShopMapIndex {
            if (shops.isEmpty()) return EMPTY
            val pts = ArrayList<ShopMapPoint>(shops.size)
            var loLat = Double.POSITIVE_INFINITY
            var hiLat = Double.NEGATIVE_INFINITY
            var loLng = Double.POSITIVE_INFINITY
            var hiLng = Double.NEGATIVE_INFINITY
            shops.forEachIndexed { idx, shop ->
                val lat = shop["lat"].double ?: return@forEachIndexed
                val lng = shop["lng"].double ?: return@forEachIndexed
                if (!lat.isFinite() || !lng.isFinite() || lat !in -90.0..90.0 || lng !in -180.0..180.0) {
                    return@forEachIndexed
                }
                val wgs = Gcj02Converter.toWgs84(lat, lng)
                val ux = lonToUnitX(wgs.longitude)
                val uy = latToUnitY(wgs.latitude)
                val shopId = shop["id"].int
                val key = if (shopId > 0) {
                    shopId.toString()
                } else {
                    "p-$idx-${(wgs.latitude * 1e5).roundToInt()}-${(wgs.longitude * 1e5).roundToInt()}"
                }
                if (wgs.latitude < loLat) loLat = wgs.latitude
                if (wgs.latitude > hiLat) hiLat = wgs.latitude
                if (wgs.longitude < loLng) loLng = wgs.longitude
                if (wgs.longitude > hiLng) hiLng = wgs.longitude
                pts.add(
                    ShopMapPoint(
                        shopId = shopId,
                        key = key,
                        name = shop["name"].string,
                        type = shop["type"].string,
                        address = shop["address"].string,
                        walkMin = shop["campus_walk_min"].string,
                        distanceM = shop["campus_distance_m"].string,
                        ratingAvg = shop["rating_avg"].double,
                        reviewsCount = shop["reviews_count"].int,
                        latitude = wgs.latitude,
                        longitude = wgs.longitude,
                        unitX = ux,
                        unitY = uy,
                    ),
                )
            }
            if (pts.isEmpty()) return EMPTY
            val resolvedSig = signature ?: if (pts.size == 1) {
                val p = pts[0]
                "single:${p.key}:${p.name}:${p.latitude}:${p.longitude}"
            } else {
                "list:${pts.size}:${pts.first().key}:${pts.last().key}"
            }
            return ShopMapIndex(resolvedSig, pts, loLat, hiLat, loLng, hiLng)
        }
    }
}

data class ShopMapCluster(
    val id: String,
    val count: Int,
    val latitude: Double,
    val longitude: Double,
    val unitX: Double,
    val unitY: Double,
    val minLat: Double,
    val maxLat: Double,
    val minLng: Double,
    val maxLng: Double,
    val shops: List<ShopMapPoint>,
) {
    val singleShop: ShopMapPoint?
        get() = if (count == 1) shops.firstOrNull() else null

    fun isSplittable(currentZoom: Double, maxZoom: Double = ShopMapClusterer.MAX_ZOOM): Boolean =
        currentZoom < maxZoom - 0.35 && (maxLat - minLat > 0.00025 || maxLng - minLng > 0.00025)

    fun zoomTarget(
        currentZoom: Double,
        viewportWidthPx: Int,
        viewportHeightPx: Int,
    ): Triple<Double, Double, Double> {
        val w = max(viewportWidthPx, 240).toDouble()
        val h = max(viewportHeightPx, 240).toDouble()
        val spanUx = (lonToUnitX(maxLng) - lonToUnitX(minLng)).coerceAtLeast(1e-7)
        val spanUy = (latToUnitY(minLat) - latToUnitY(maxLat)).coerceAtLeast(1e-7)
        val fitWorldW = (w * 0.62) / spanUx
        val fitWorldH = (h * 0.62) / spanUy
        val fitZoom = ln(max(min(fitWorldW, fitWorldH) / 256.0, 1.0)) / ln(2.0)
        val nextZoom = max(currentZoom + 1.4, min(fitZoom, currentZoom + 2.8))
            .coerceIn(ShopMapClusterer.MIN_ZOOM, ShopMapClusterer.MAX_ZOOM)
        return Triple(latitude, longitude, nextZoom)
    }
}

data class ShopMapClusterResult(
    val clusters: List<ShopMapCluster>,
    val visibleShopCount: Int,
) {
    companion object {
        val EMPTY = ShopMapClusterResult(emptyList(), 0)
    }
}

object ShopMapClusterer {
    const val MIN_ZOOM = 11.5
    const val MAX_ZOOM = 18.0
    const val MAX_VISIBLE_MARKERS = 96

    private class Bucket(val col: Int, val row: Int) {
        var sumLat = 0.0
        var sumLng = 0.0
        var sumUnitX = 0.0
        var sumUnitY = 0.0
        var minLat = Double.POSITIVE_INFINITY
        var maxLat = Double.NEGATIVE_INFINITY
        var minLng = Double.POSITIVE_INFINITY
        var maxLng = Double.NEGATIVE_INFINITY
        val shops = ArrayList<ShopMapPoint>(4)

        val count: Int get() = shops.size
        val avgUnitX: Double get() = sumUnitX / max(count, 1)
        val avgUnitY: Double get() = sumUnitY / max(count, 1)

        fun append(p: ShopMapPoint) {
            sumLat += p.latitude
            sumLng += p.longitude
            sumUnitX += p.unitX
            sumUnitY += p.unitY
            if (p.latitude < minLat) minLat = p.latitude
            if (p.latitude > maxLat) maxLat = p.latitude
            if (p.longitude < minLng) minLng = p.longitude
            if (p.longitude > maxLng) maxLng = p.longitude
            shops.add(p)
        }

        fun merge(other: Bucket) {
            sumLat += other.sumLat
            sumLng += other.sumLng
            sumUnitX += other.sumUnitX
            sumUnitY += other.sumUnitY
            if (other.minLat < minLat) minLat = other.minLat
            if (other.maxLat > maxLat) maxLat = other.maxLat
            if (other.minLng < minLng) minLng = other.minLng
            if (other.maxLng > maxLng) maxLng = other.maxLng
            shops.addAll(other.shops)
        }
    }

    fun formatCount(count: Int): String =
        if (count >= 1000) String.format(Locale.US, "%.1fk", count / 1000.0) else count.toString()

    fun cluster(
        points: List<ShopMapPoint>,
        centerLat: Double,
        centerLng: Double,
        zoom: Double,
        viewportWidthPx: Int,
        viewportHeightPx: Int,
        density: Float,
    ): ShopMapClusterResult {
        if (points.isEmpty() || viewportWidthPx <= 1 || viewportHeightPx <= 1) {
            return ShopMapClusterResult.EMPTY
        }
        if (points.size == 1) {
            val p = points[0]
            return ShopMapClusterResult(
                clusters = listOf(
                    ShopMapCluster(
                        id = "s-${p.key}",
                        count = 1,
                        latitude = p.latitude,
                        longitude = p.longitude,
                        unitX = p.unitX,
                        unitY = p.unitY,
                        minLat = p.latitude,
                        maxLat = p.latitude,
                        minLng = p.longitude,
                        maxLng = p.longitude,
                        shops = listOf(p),
                    ),
                ),
                visibleShopCount = 1,
            )
        }

        val worldSizePx = 256.0 * 2.0.pow(zoom)
        val centerUx = lonToUnitX(centerLng)
        val centerUy = latToUnitY(centerLat)
        val strictHalfW = viewportWidthPx / (2.0 * worldSizePx)
        val strictHalfH = viewportHeightPx / (2.0 * worldSizePx)
        val strictMinX = centerUx - strictHalfW
        val strictMaxX = centerUx + strictHalfW
        val strictMinY = centerUy - strictHalfH
        val strictMaxY = centerUy + strictHalfH

        val padHalfW = strictHalfW * 1.5
        val padHalfH = strictHalfH * 1.5
        val padMinX = centerUx - padHalfW
        val padMaxX = centerUx + padHalfW
        val padMinY = centerUy - padHalfH
        val padMaxY = centerUy + padHalfH

        val qZoom = (floor(zoom * 2.0) / 2.0).coerceIn(9.0, 18.5)
        val qZoomKey = (qZoom * 2.0).roundToInt()
        val cellDp = when {
            zoom < 15.5 -> 58f
            zoom < 17.0 -> 46f
            else -> 36f
        }
        val cellPx = cellDp * max(density, 1f)
        val qWorldSizePx = 256.0 * 2.0.pow(qZoom)
        val cellUnit = cellPx / qWorldSizePx

        val buckets = HashMap<Long, Bucket>(128)
        var visibleCount = 0

        for (i in points.indices) {
            val p = points[i]
            if (p.unitX < padMinX || p.unitX > padMaxX || p.unitY < padMinY || p.unitY > padMaxY) {
                continue
            }
            if (p.unitX in strictMinX..strictMaxX && p.unitY in strictMinY..strictMaxY) {
                visibleCount++
            }
            val col = floor(p.unitX / cellUnit).toInt()
            val row = floor(p.unitY / cellUnit).toInt()
            val packed = (col.toLong() shl 32) or (row.toLong() and 0xFFFFFFFFL)
            val bucket = buckets.getOrPut(packed) { Bucket(col, row) }
            bucket.append(p)
        }

        if (buckets.isEmpty()) {
            return ShopMapClusterResult(emptyList(), visibleCount)
        }

        var sorted = buckets.values.sortedWith(compareBy<Bucket> { it.col }.thenBy { it.row })
        var minSepUnit = (cellPx * 0.68) / qWorldSizePx
        for (pass in 0 until 3) {
            val sepSq = minSepUnit * minSepUnit
            val merged = ArrayList<Bucket>(sorted.size)
            for (b in sorted) {
                val bx = b.avgUnitX
                val by = b.avgUnitY
                var targetIdx = -1
                var bestDistSq = sepSq
                for (j in merged.indices) {
                    val dx = bx - merged[j].avgUnitX
                    val dy = by - merged[j].avgUnitY
                    val dSq = dx * dx + dy * dy
                    if (dSq <= bestDistSq) {
                        bestDistSq = dSq
                        targetIdx = j
                    }
                }
                if (targetIdx >= 0) {
                    merged[targetIdx].merge(b)
                } else {
                    merged.add(b)
                }
            }
            sorted = merged
            if (sorted.size <= MAX_VISIBLE_MARKERS) break
            minSepUnit *= 1.38
        }

        val clusters = sorted.map { b ->
            val n = b.count.toDouble()
            val id = if (b.count == 1) "s-${b.shops[0].key}" else "c-$qZoomKey-${b.col}-${b.row}"
            ShopMapCluster(
                id = id,
                count = b.count,
                latitude = b.sumLat / n,
                longitude = b.sumLng / n,
                unitX = b.sumUnitX / n,
                unitY = b.sumUnitY / n,
                minLat = b.minLat,
                maxLat = b.maxLat,
                minLng = b.minLng,
                maxLng = b.maxLng,
                shops = b.shops,
            )
        }
        return ShopMapClusterResult(clusters, visibleCount)
    }
}

/**
 * Interactive peripheral shops map supporting GCJ-02 -> WGS-84 coordinates, slippy map tiles with
 * graceful offline grid fallback, centroid-anchored pinch/pan/zoom, spatial clustering for 5,000+
 * shops, Gusu District bounds clamping, and tap-to-expand cluster sheets.
 */
@Composable
fun ShopsMapView(
    shops: List<JsonValue>,
    onSelectShop: ((Int) -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    val index by produceState(
        initialValue = remember(shops) {
            if (shops.size <= 64) ShopMapIndex.build(shops) else ShopMapIndex.EMPTY
        },
        key1 = shops,
    ) {
        value = if (shops.size > 64) {
            withContext(Dispatchers.Default) { ShopMapIndex.build(shops) }
        } else {
            ShopMapIndex.build(shops)
        }
    }
    ShopsMapView(index = index, onSelectShop = onSelectShop, modifier = modifier)
}

@Composable
fun ShopsMapView(
    index: ShopMapIndex,
    onSelectShop: ((Int) -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    // Suzhou High School本部 (GCJ-02 -> WGS-84)
    val campusWgs = remember { Gcj02Converter.toWgs84(31.2989, 120.6227) }
    val gusuCenter = remember { Gcj02Converter.toWgs84(31.317748, 120.597977) }
    val campusUnitX = remember(campusWgs) { lonToUnitX(campusWgs.longitude) }
    val campusUnitY = remember(campusWgs) { latToUnitY(campusWgs.latitude) }

    val isSingleMode = index.points.size == 1
    val initialCamera = remember(index.signature) { index.initialCamera(campusWgs) }

    var centerLat by remember(index.signature) { mutableDoubleStateOf(initialCamera.first) }
    var centerLng by remember(index.signature) { mutableDoubleStateOf(initialCamera.second) }
    var zoom by remember(index.signature) { mutableDoubleStateOf(initialCamera.third) }
    var viewport by remember { mutableStateOf(IntSize(1, 1)) }
    var clampedHint by remember { mutableStateOf(false) }
    var tilesFailed by remember { mutableStateOf(false) }
    var selectedShop by remember(index.signature) { mutableStateOf<ShopMapPoint?>(null) }
    var activeCluster by remember(index.signature) { mutableStateOf<ShopMapCluster?>(null) }
    var tileTick by remember { mutableIntStateOf(0) }

    val density = LocalDensity.current
    val densityFloat = density.density

    val tileZ = zoom.roundToInt().coerceIn(11, 18)
    val tileScale = 2.0.pow(tileZ.toDouble())
    val tileSizePx = 256.0 * 2.0.pow(zoom - tileZ)
    val worldSizePx = 256.0 * 2.0.pow(zoom)
    val centerUnitX = lonToUnitX(centerLng)
    val centerUnitY = latToUnitY(centerLat)
    val centerTileX = centerUnitX * tileScale
    val centerTileY = centerUnitY * tileScale

    val visibleTileCoords = remember(viewport, tileZ, floor(centerTileX * 2).toInt(), floor(centerTileY * 2).toInt(), tileSizePx.roundToInt() / 16) {
        if (viewport.width <= 1 || viewport.height <= 1) return@remember emptyList<Triple<Int, Int, Int>>()
        val halfW = viewport.width / (2.0 * tileSizePx)
        val halfH = viewport.height / (2.0 * tileSizePx)
        val minX = floor(centerTileX - halfW).toInt()
        val maxX = floor(centerTileX + halfW).toInt()
        val minY = floor(centerTileY - halfH).toInt()
        val maxY = floor(centerTileY + halfH).toInt()
        val list = ArrayList<Triple<Int, Int, Int>>(24)
        val maxIdx = (1 shl tileZ) - 1
        for (tx in minX..maxX) {
            for (ty in minY..maxY) {
                if (tx in 0..maxIdx && ty in 0..maxIdx) {
                    list.add(Triple(tileZ, tx, ty))
                }
            }
        }
        list.take(36)
    }

    LaunchedEffect(visibleTileCoords) {
        if (visibleTileCoords.isEmpty()) return@LaunchedEffect
        val missing = visibleTileCoords.filter { (z, x, y) ->
            SlippyTileCache.get("$z/$x/$y") == null
        }
        if (missing.isEmpty()) return@LaunchedEffect
        // Small debounce avoids hammering tile requests while continuously pinching/panning.
        delay(50L)
        missing.forEach { (z, x, y) ->
            val key = "$z/$x/$y"
            if (SlippyTileCache.get(key) != null || !SlippyTileCache.markInflight(key)) return@forEach
            launch(Dispatchers.IO) {
                try {
                    val url = "https://tile.openstreetmap.org/$z/$x/$y.png"
                    val req = Request.Builder()
                        .url(url)
                        .header("User-Agent", "SytimeAndroid/1.0 (Suzhou High School Campus Guide)")
                        .build()
                    val bmp = runCatching {
                        tileHttpClient.newCall(req).execute().use { resp ->
                            if (!resp.isSuccessful) return@use null
                            val bytes = resp.body?.bytes() ?: return@use null
                            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                        }
                    }.getOrNull()
                    withContext(Dispatchers.Main) {
                        if (bmp != null) {
                            SlippyTileCache.put(key, bmp)
                            tilesFailed = false
                            tileTick++
                        } else if (SlippyTileCache.isEmpty()) {
                            tilesFailed = true
                        }
                    }
                } finally {
                    SlippyTileCache.clearInflight(key)
                }
            }
        }
    }

    fun clampView(nextLat: Double, nextLng: Double, nextZoom: Double) {
        val cZoom = nextZoom.coerceIn(ShopMapClusterer.MIN_ZOOM, ShopMapClusterer.MAX_ZOOM)
        if (isSingleMode) {
            clampedHint = false
            centerLat = nextLat.coerceIn(-85.0, 85.0)
            centerLng = nextLng.coerceIn(-180.0, 180.0)
            zoom = cZoom
            return
        }
        val cLat = nextLat.coerceIn(31.20, 31.42)
        val cLng = nextLng.coerceIn(120.50, 120.74)
        clampedHint = (cLat != nextLat || cLng != nextLng)
        centerLat = cLat
        centerLng = cLng
        zoom = cZoom
    }

    // Recluster only when quantized zoom or ~15% viewport cell shifts, keeping pan/zoom at 60-120fps.
    val clusterZoomKey = floor(zoom * 2.0).toInt()
    val panStepX = max(viewport.width * 0.15 / worldSizePx, 1e-6)
    val panStepY = max(viewport.height * 0.15 / worldSizePx, 1e-6)
    val clusterPanXKey = floor(centerUnitX / panStepX).toInt()
    val clusterPanYKey = floor(centerUnitY / panStepY).toInt()

    val clusterResult = remember(
        index.signature,
        clusterZoomKey,
        clusterPanXKey,
        clusterPanYKey,
        viewport.width / 64,
        viewport.height / 64,
        densityFloat,
    ) {
        ShopMapClusterer.cluster(
            points = index.points,
            centerLat = centerLat,
            centerLng = centerLng,
            zoom = zoom,
            viewportWidthPx = viewport.width,
            viewportHeightPx = viewport.height,
            density = densityFloat,
        )
    }

    val latestClusters by rememberUpdatedState(clusterResult.clusters)
    val latestCenterUx by rememberUpdatedState(centerUnitX)
    val latestCenterUy by rememberUpdatedState(centerUnitY)
    val latestWorldSizePx by rememberUpdatedState(worldSizePx)
    val latestZoom by rememberUpdatedState(zoom)
    val latestViewport by rememberUpdatedState(viewport)
    val latestOnSelectShop by rememberUpdatedState(onSelectShop)
    val latestIsSingleMode by rememberUpdatedState(isSingleMode)

    val surfaceBg = MaterialTheme.colorScheme.surfaceContainerLow
    val gridColor = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f)
    val primaryColor = MaterialTheme.colorScheme.primary
    val onPrimaryColor = MaterialTheme.colorScheme.onPrimary
    val secondaryColor = MaterialTheme.colorScheme.secondary
    val onSecondaryColor = MaterialTheme.colorScheme.onSecondary
    val tertiaryColor = MaterialTheme.colorScheme.tertiary
    val onTertiaryColor = MaterialTheme.colorScheme.onTertiary
    val labelBgColor = MaterialTheme.colorScheme.surfaceContainerHigh.copy(alpha = 0.94f)
    val labelTextColor = MaterialTheme.colorScheme.onSurface

    val clusterTextPaint = remember(densityFloat, onPrimaryColor) {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = onPrimaryColor.toArgb()
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textSize = 13f * densityFloat
        }
    }
    val campusTextPaint = remember(densityFloat, onTertiaryColor) {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = onTertiaryColor.toArgb()
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textSize = 10f * densityFloat
        }
    }
    val pinLabelPaint = remember(densityFloat, labelTextColor) {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = labelTextColor.toArgb()
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textSize = 11.5f * densityFloat
        }
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .clipToBounds()
            .background(surfaceBg)
            .onSizeChanged { viewport = it }
            .pointerInput(index.signature) {
                detectTransformGestures { centroid, pan, gestureZoom, _ ->
                    val curZoom = latestZoom
                    val curWorldPx = 256.0 * 2.0.pow(curZoom)
                    val curViewport = latestViewport
                    val dx = centroid.x - curViewport.width * 0.5
                    val dy = centroid.y - curViewport.height * 0.5
                    val anchorUx = latestCenterUx + dx / curWorldPx
                    val anchorUy = latestCenterUy + dy / curWorldPx
                    val nextZoom = (curZoom + ln(gestureZoom.toDouble()) / ln(2.0))
                        .coerceIn(ShopMapClusterer.MIN_ZOOM, ShopMapClusterer.MAX_ZOOM)
                    val nextWorldPx = 256.0 * 2.0.pow(nextZoom)
                    val nextCenterUx = anchorUx - (dx + pan.x) / nextWorldPx
                    val nextCenterUy = anchorUy - (dy + pan.y) / nextWorldPx
                    clampView(unitYToLat(nextCenterUy), unitXToLon(nextCenterUx), nextZoom)
                }
            }
            .pointerInput(index.signature) {
                detectTapGestures(
                    onDoubleTap = { tapOffset ->
                        val curZoom = latestZoom
                        val curWorldPx = 256.0 * 2.0.pow(curZoom)
                        val curViewport = latestViewport
                        val dx = tapOffset.x - curViewport.width * 0.5
                        val dy = tapOffset.y - curViewport.height * 0.5
                        val anchorUx = latestCenterUx + dx / curWorldPx
                        val anchorUy = latestCenterUy + dy / curWorldPx
                        val nextZoom = (curZoom + 1.2)
                            .coerceIn(ShopMapClusterer.MIN_ZOOM, ShopMapClusterer.MAX_ZOOM)
                        val nextWorldPx = 256.0 * 2.0.pow(nextZoom)
                        val nextCenterUx = anchorUx - dx / nextWorldPx
                        val nextCenterUy = anchorUy - dy / nextWorldPx
                        clampView(unitYToLat(nextCenterUy), unitXToLon(nextCenterUx), nextZoom)
                    },
                    onTap = { tapOffset ->
                        val curViewport = latestViewport
                        val curWorldPx = latestWorldSizePx
                        val cx = latestCenterUx
                        val cy = latestCenterUy
                        val hitMinRadius = 28f * densityFloat
                        var hitCluster: ShopMapCluster? = null
                        var bestDist = Float.POSITIVE_INFINITY
                        for (cluster in latestClusters) {
                            val sx = (curViewport.width * 0.5 + (cluster.unitX - cx) * curWorldPx).toFloat()
                            val sy = (curViewport.height * 0.5 + (cluster.unitY - cy) * curWorldPx).toFloat()
                            val visualRadius = clusterRadiusPx(cluster.count, densityFloat)
                            val threshold = max(visualRadius + 8f * densityFloat, hitMinRadius)
                            val dist = hypot(tapOffset.x - sx, tapOffset.y - sy)
                            if (dist <= threshold && dist < bestDist) {
                                bestDist = dist
                                hitCluster = cluster
                            }
                        }
                        if (hitCluster == null) {
                            selectedShop = null
                            return@detectTapGestures
                        }
                        val single = hitCluster.singleShop
                        if (single != null) {
                            activeCluster = null
                            val cb = latestOnSelectShop
                            if (latestIsSingleMode && cb != null && single.shopId > 0) {
                                cb(single.shopId)
                            } else {
                                selectedShop = single
                            }
                        } else if (hitCluster.isSplittable(latestZoom)) {
                            selectedShop = null
                            activeCluster = null
                            val (tLat, tLng, tZoom) = hitCluster.zoomTarget(
                                currentZoom = latestZoom,
                                viewportWidthPx = curViewport.width,
                                viewportHeightPx = curViewport.height,
                            )
                            clampView(tLat, tLng, tZoom)
                        } else {
                            selectedShop = null
                            activeCluster = hitCluster
                        }
                    },
                )
            }
            .semantics { contentDescription = "周边店铺分布地图" },
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            // Read tileTick so Canvas invalidates when new tiles arrive without recomposing parent UI.
            val unusedTick = tileTick
            if (unusedTick < 0) return@Canvas

            val step = 64f
            var gx = 0f
            while (gx < size.width) {
                drawLine(gridColor, Offset(gx, 0f), Offset(gx, size.height), strokeWidth = 1f)
                gx += step
            }
            var gy = 0f
            while (gy < size.height) {
                drawLine(gridColor, Offset(0f, gy), Offset(size.width, gy), strokeWidth = 1f)
                gy += step
            }

            visibleTileCoords.forEach { (z, x, y) ->
                val left = (size.width * 0.5 + (x - centerTileX) * tileSizePx).roundToInt()
                val top = (size.height * 0.5 + (y - centerTileY) * tileSizePx).roundToInt()
                val side = tileSizePx.roundToInt() + 1
                val bmp = SlippyTileCache.get("$z/$x/$y")
                if (bmp != null) {
                    drawImage(
                        image = bmp.asImageBitmap(),
                        dstOffset = IntOffset(left, top),
                        dstSize = IntSize(side, side),
                    )
                } else if (z > 11) {
                    val parentBmp = SlippyTileCache.get("${z - 1}/${x / 2}/${y / 2}")
                    if (parentBmp != null) {
                        val halfW = parentBmp.width / 2
                        val halfH = parentBmp.height / 2
                        drawImage(
                            image = parentBmp.asImageBitmap(),
                            srcOffset = IntOffset((x and 1) * halfW, (y and 1) * halfH),
                            srcSize = IntSize(halfW, halfH),
                            dstOffset = IntOffset(left, top),
                            dstSize = IntSize(side, side),
                        )
                    }
                }
            }

            // Campus anchor marker (Suzhou High School本部)
            if (!isSingleMode) {
                val csx = (size.width * 0.5 + (campusUnitX - centerUnitX) * worldSizePx).toFloat()
                val csy = (size.height * 0.5 + (campusUnitY - centerUnitY) * worldSizePx).toFloat()
                if (csx in -60f..(size.width + 60f) && csy in -60f..(size.height + 60f)) {
                    val cr = 16f * densityFloat
                    drawCircle(Color.Black.copy(alpha = 0.16f), radius = cr + 1.5f * densityFloat, center = Offset(csx, csy + 2f * densityFloat))
                    drawCircle(tertiaryColor, radius = cr, center = Offset(csx, csy))
                    drawCircle(Color.White, radius = cr, center = Offset(csx, csy), style = Stroke(width = 2f * densityFloat))
                    drawIntoCanvas { canvas ->
                        val fm = campusTextPaint.fontMetrics
                        val textY = csy - (fm.ascent + fm.descent) * 0.5f
                        canvas.nativeCanvas.drawText("苏中", csx, textY, campusTextPaint)
                    }
                }
            }

            // Draw clusters first, then single pins, then selected pin on top
            val marginPx = 64f * densityFloat
            var selectedDrawPos: Pair<ShopMapPoint, Offset>? = null
            var singlePreviewPos: Pair<ShopMapPoint, Offset>? = null

            for (cluster in clusterResult.clusters) {
                val sx = (size.width * 0.5 + (cluster.unitX - centerUnitX) * worldSizePx).toFloat()
                val sy = (size.height * 0.5 + (cluster.unitY - centerUnitY) * worldSizePx).toFloat()
                if (sx < -marginPx || sx > size.width + marginPx || sy < -marginPx || sy > size.height + marginPx) {
                    continue
                }
                val single = cluster.singleShop
                if (single != null) {
                    if (selectedShop?.key == single.key) {
                        selectedDrawPos = single to Offset(sx, sy)
                        continue
                    }
                    if (isSingleMode) {
                        singlePreviewPos = single to Offset(sx, sy)
                    }
                    drawSingleShopPin(
                        center = Offset(sx, sy),
                        radius = 13.5f * densityFloat,
                        fill = primaryColor,
                        glyph = onPrimaryColor,
                        density = densityFloat,
                    )
                } else {
                    val radius = clusterRadiusPx(cluster.count, densityFloat)
                    drawCircle(
                        color = primaryColor.copy(alpha = 0.22f),
                        radius = radius + 4.5f * densityFloat,
                        center = Offset(sx, sy),
                    )
                    drawCircle(
                        color = Color.Black.copy(alpha = 0.15f),
                        radius = radius,
                        center = Offset(sx, sy + 1.8f * densityFloat),
                    )
                    drawCircle(
                        color = primaryColor,
                        radius = radius,
                        center = Offset(sx, sy),
                    )
                    drawCircle(
                        color = Color.White,
                        radius = radius,
                        center = Offset(sx, sy),
                        style = Stroke(width = 2f * densityFloat),
                    )
                    val label = ShopMapClusterer.formatCount(cluster.count)
                    drawIntoCanvas { canvas ->
                        clusterTextPaint.textSize = (if (cluster.count >= 100) 11.5f else 13f) * densityFloat
                        val fm = clusterTextPaint.fontMetrics
                        val textY = sy - (fm.ascent + fm.descent) * 0.5f
                        canvas.nativeCanvas.drawText(label, sx, textY, clusterTextPaint)
                    }
                }
            }

            // Draw selected pin (or single-shop preview label) prominently on top
            val highlighted = selectedDrawPos ?: singlePreviewPos
            if (highlighted != null) {
                val (shop, pos) = highlighted
                val isSel = selectedDrawPos != null
                val r = (if (isSel) 17f else 15f) * densityFloat
                if (isSel) {
                    drawCircle(
                        color = secondaryColor.copy(alpha = 0.25f),
                        radius = r + 5f * densityFloat,
                        center = pos,
                    )
                }
                drawSingleShopPin(
                    center = pos,
                    radius = r,
                    fill = if (isSel) secondaryColor else primaryColor,
                    glyph = if (isSel) onSecondaryColor else onPrimaryColor,
                    density = densityFloat,
                )
                if (shop.name.isNotEmpty()) {
                    val displayName = if (shop.name.length > 14) shop.name.take(13) + "…" else shop.name
                    val textW = pinLabelPaint.measureText(displayName)
                    val padH = 8f * densityFloat
                    val padV = 4f * densityFloat
                    val fm = pinLabelPaint.fontMetrics
                    val pillH = (fm.descent - fm.ascent) + padV * 2f
                    val pillW = textW + padH * 2f
                    val pillLeft = (pos.x - pillW * 0.5f).coerceIn(8f, max(8f, size.width - pillW - 8f))
                    val pillTop = pos.y + r + 5f * densityFloat
                    drawRoundRect(
                        color = labelBgColor,
                        topLeft = Offset(pillLeft, pillTop),
                        size = Size(pillW, pillH),
                        cornerRadius = CornerRadius(pillH * 0.5f, pillH * 0.5f),
                    )
                    drawIntoCanvas { canvas ->
                        canvas.nativeCanvas.drawText(
                            displayName,
                            pillLeft + pillW * 0.5f,
                            pillTop + padV - fm.ascent,
                            pinLabelPaint,
                        )
                    }
                }
            }
        }

        // Top notices (shop count summary, offline tiles, or clamped range)
        Column(
            modifier = Modifier
                .align(Alignment.TopStart)
                .padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            if (!isSingleMode && index.points.isNotEmpty()) {
                Surface(
                    color = MaterialTheme.colorScheme.surfaceContainerHigh.copy(alpha = 0.92f),
                    shape = CircleShape,
                    shadowElevation = 2.dp,
                ) {
                    Text(
                        text = "视野内 ${clusterResult.visibleShopCount} 家 · 共 ${index.points.size} 家",
                        style = MaterialTheme.typography.labelSmall,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                    )
                }
            }
            if (tilesFailed && SlippyTileCache.isEmpty()) {
                Surface(
                    color = MaterialTheme.colorScheme.surfaceContainerHigh.copy(alpha = 0.92f),
                    shape = CircleShape,
                ) {
                    Text(
                        text = "地图底图暂不可用，已保持店铺位置标记",
                        style = MaterialTheme.typography.labelSmall,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                    )
                }
            }
            if (clampedHint) {
                Surface(
                    color = MaterialTheme.colorScheme.tertiaryContainer.copy(alpha = 0.92f),
                    shape = CircleShape,
                ) {
                    Text(
                        text = "已保持在姑苏区收录范围内",
                        style = MaterialTheme.typography.labelSmall,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                    )
                }
            }
        }

        // Right-edge M3 Expressive VerticalFloatingToolbar
        VerticalFloatingToolbar(
            expanded = true,
            colors = FloatingToolbarDefaults.standardFloatingToolbarColors(),
            modifier = Modifier
                .align(Alignment.CenterEnd)
                .padding(end = 10.dp),
        ) {
            IconButton(onClick = { clampView(centerLat, centerLng, zoom + 1.0) }) {
                Icon(Icons.Rounded.Add, contentDescription = "放大地图")
            }
            IconButton(onClick = { clampView(centerLat, centerLng, zoom - 1.0) }) {
                Icon(Icons.Rounded.Remove, contentDescription = "缩小地图")
            }
            IconButton(
                onClick = {
                    clampedHint = false
                    selectedShop = null
                    activeCluster = null
                    if (isSingleMode) {
                        val init = index.initialCamera(campusWgs)
                        centerLat = init.first
                        centerLng = init.second
                        zoom = init.third
                    } else {
                        centerLat = gusuCenter.latitude
                        centerLng = gusuCenter.longitude
                        zoom = 12.8
                    }
                },
            ) {
                Icon(
                    Icons.Rounded.FilterCenterFocus,
                    contentDescription = if (isSingleMode) "回到店铺位置" else "回到姑苏区全域",
                )
            }
        }

        // Selected single-shop summary card
        selectedShop?.let { shop ->
            ElevatedCard(
                shape = MaterialTheme.shapes.large,
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(14.dp)
                    .fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            shop.name,
                            style = MaterialTheme.typography.titleMedium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        val meta = buildString {
                            if (shop.type.isNotEmpty()) append(shop.type)
                            if (shop.walkMin.isNotEmpty()) {
                                if (isNotEmpty()) append(" · ")
                                append("步行 ${shop.walkMin} 分钟")
                            }
                            if (shop.ratingAvg != null) {
                                if (isNotEmpty()) append(" · ")
                                append(String.format(Locale.US, "%.1f★", shop.ratingAvg))
                            }
                        }
                        if (meta.isNotEmpty()) {
                            Text(
                                meta,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        if (shop.address.isNotEmpty()) {
                            Text(
                                shop.address,
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                    if (onSelectShop != null && shop.shopId > 0) {
                        Spacer(Modifier.width(8.dp))
                        FilledTonalButton(onClick = { onSelectShop(shop.shopId) }) {
                            Text("查看详情")
                        }
                    }
                    Spacer(Modifier.width(4.dp))
                    IconButton(onClick = { selectedShop = null }) {
                        Icon(Icons.Rounded.Close, contentDescription = "关闭卡片")
                    }
                }
            }
        }
    }

    // Co-located / max-zoom cluster shop list sheet
    activeCluster?.let { cluster ->
        ModalBottomSheet(onDismissRequest = { activeCluster = null }) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp),
            ) {
                Text(
                    "此处有 ${cluster.count} 家店铺",
                    style = MaterialTheme.typography.titleLarge,
                    modifier = Modifier.padding(bottom = 10.dp),
                )
                LazyColumn(
                    contentPadding = PaddingValues(bottom = 24.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    items(cluster.shops, key = { it.key }) { shop ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable(enabled = onSelectShop != null && shop.shopId > 0) {
                                    activeCluster = null
                                    if (onSelectShop != null && shop.shopId > 0) {
                                        onSelectShop(shop.shopId)
                                    }
                                }
                                .padding(vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(
                                    shop.name,
                                    style = MaterialTheme.typography.titleSmall,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                if (shop.address.isNotEmpty()) {
                                    Text(
                                        shop.address,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                val subtitle = buildString {
                                    if (shop.walkMin.isNotEmpty()) append("步行 ${shop.walkMin} 分钟")
                                    if (shop.ratingAvg != null) {
                                        if (isNotEmpty()) append(" · ")
                                        append(String.format(Locale.US, "%.1f★", shop.ratingAvg))
                                    } else {
                                        if (isNotEmpty()) append(" · ")
                                        append("暂无评分")
                                    }
                                }
                                Text(
                                    subtitle,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            if (shop.type.isNotEmpty()) {
                                Spacer(Modifier.width(8.dp))
                                Surface(
                                    color = MaterialTheme.colorScheme.primaryContainer,
                                    contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                                    shape = CircleShape,
                                ) {
                                    Text(
                                        shop.type,
                                        style = MaterialTheme.typography.labelSmall,
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                    )
                                }
                            }
                        }
                        HorizontalDivider()
                    }
                }
                Spacer(Modifier.height(8.dp))
            }
        }
    }
}

private fun clusterRadiusPx(count: Int, density: Float): Float {
    val dp = when {
        count >= 1000 -> 25f
        count >= 100 -> 22.5f
        count >= 10 -> 20f
        count > 1 -> 17.5f
        else -> 13.5f
    }
    return dp * density
}

private fun androidx.compose.ui.graphics.drawscope.DrawScope.drawSingleShopPin(
    center: Offset,
    radius: Float,
    fill: Color,
    glyph: Color,
    density: Float,
) {
    drawCircle(
        color = Color.Black.copy(alpha = 0.18f),
        radius = radius,
        center = Offset(center.x, center.y + 1.8f * density),
    )
    drawCircle(color = fill, radius = radius, center = center)
    drawCircle(
        color = Color.White,
        radius = radius,
        center = center,
        style = Stroke(width = 2f * density),
    )
    // Minimal crisp fork/plate emblem inside the pin
    drawCircle(
        color = glyph,
        radius = radius * 0.32f,
        center = center,
    )
}

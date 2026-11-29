package cn.szzxai.sytime.android

import cn.szzxai.sytime.android.core.ApiError
import cn.szzxai.sytime.android.core.AppRoute
import cn.szzxai.sytime.android.core.EndpointConfiguration
import cn.szzxai.sytime.android.core.Gcj02Converter
import cn.szzxai.sytime.android.core.JsonValue
import cn.szzxai.sytime.android.core.MoneyFormatter
import cn.szzxai.sytime.android.core.PasswordRules
import cn.szzxai.sytime.android.core.ShopSorting
import cn.szzxai.sytime.android.core.SupplySummary
import cn.szzxai.sytime.android.core.SytimeApiClient
import cn.szzxai.sytime.android.core.SytimeDate
import cn.szzxai.sytime.android.features.campus.CampusCamera
import cn.szzxai.sytime.android.features.campus.CampusGeometry
import cn.szzxai.sytime.android.features.campus.CampusMapMode
import cn.szzxai.sytime.android.features.campus.CampusMapPalette
import cn.szzxai.sytime.android.features.campus.CampusPlace
import cn.szzxai.sytime.android.features.campus.CampusSceneData
import cn.szzxai.sytime.android.features.campus.CompiledCampusScene
import cn.szzxai.sytime.android.features.community.titleListItemKey
import cn.szzxai.sytime.android.features.shops.ShopMapClusterer
import cn.szzxai.sytime.android.features.shops.ShopMapIndex
import cn.szzxai.sytime.android.ui.components.DiffLine
import cn.szzxai.sytime.android.ui.components.LineDiffCalculator
import cn.szzxai.sytime.android.ui.components.MarkdownBlockKind
import cn.szzxai.sytime.android.ui.components.NativeMarkdownParser
import kotlinx.coroutines.test.runTest
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs

class SytimeCoreTests {

    @Test
    fun jsonValueHandlesHeterogeneousPrimitives() {
        val raw = """{"id": 42, "name": "政道楼", "rating": 4.5, "spicy": true, "flagInt": 1, "zero": 0, "empty": null}"""
        val v = JsonValue.parse(raw)
        assertEquals(42, v["id"].int)
        assertEquals("42", v.id)
        assertEquals("政道楼", v["name"].string)
        assertEquals(4.5, v["rating"].double!!, 1e-6)
        assertTrue(v["spicy"].flag)
        assertTrue(v["flagInt"].flag)
        assertFalse(v["zero"].flag)
        assertTrue(v["empty"].isNull)
        assertEquals("fallback", v["missing"].text("x", "fallback"))

        val lockedTitles = JsonValue.parse(
            """[
                {"title_id": 2, "name": "三元坊老饕", "rule": "shop_contributor", "met": false, "progress": 0, "target": 10},
                {"title_id": 3, "name": "夜读星", "rule": "login_streak", "met": false, "progress": 1, "target": 7},
                {"name": "无标识项"}
            ]""",
        ).array
        assertEquals("2", lockedTitles[0].id)
        assertEquals("3", lockedTitles[1].id)
        val keys = lockedTitles.mapIndexed { idx, item -> titleListItemKey("l", item, idx) }
        assertEquals(lockedTitles.size, keys.toSet().size)
    }

    @Test
    fun dateShiftAndDisplayInShanghai() {
        assertEquals("2026-11-23", SytimeDate.shifted("2026-11-22", 1))
        assertEquals("2026-11-21", SytimeDate.shifted("2026-11-22", -1))
        val formatted = SytimeDate.display(JsonValue.ofNumber(1700000000))
        assertTrue(formatted.contains("2023年11月15日"))
    }

    @Test
    fun moneyFormatterFormatsFreeAndCny() {
        assertEquals("价格未注明", MoneyFormatter.format(JsonValue.NULL))
        assertEquals("免费", MoneyFormatter.format(JsonValue.ofNumber(0)))
        val paid = MoneyFormatter.format(JsonValue.ofNumber(12.5))
        assertTrue(paid.contains("12.50"))
    }

    @Test
    fun passwordRulesValidation() {
        assertTrue(PasswordRules.isValid("CampusTest2026"))
        assertFalse(PasswordRules.isValid("short1A"))
        assertFalse(PasswordRules.isValid("alllowercase123"))
        assertFalse(PasswordRules.isValid("ALLUPPERCASE123"))
        assertFalse(PasswordRules.isValid("NoDigitsHere"))
        assertFalse(PasswordRules.isValid(" Leading1A"))
        assertFalse(PasswordRules.isValid("Trailing1A "))
        assertFalse(PasswordRules.isValid("A1a" + "x".repeat(72)))
    }

    @Test
    fun endpointValidationEnforcesSecurityRules() {
        assertEquals("https://time.szzxclubunion.cn", EndpointConfiguration.validated("https://time.szzxclubunion.cn/", allowDebugHttp = false))
        assertNull(EndpointConfiguration.validated("http://time.szzxclubunion.cn", allowDebugHttp = false))
        assertNull(EndpointConfiguration.validated("http://localhost:3000", allowDebugHttp = false))
        assertEquals("http://localhost:3000", EndpointConfiguration.validated("http://localhost:3000", allowDebugHttp = true))
        assertEquals("http://10.0.2.2:4387", EndpointConfiguration.validated("http://10.0.2.2:4387", allowDebugHttp = true))
        val urlWithUserInfo = listOf("https://", "u", ":", "p", "@time.szzxclubunion.cn").joinToString("")
        assertNull(EndpointConfiguration.validated(urlWithUserInfo, allowDebugHttp = true))
        assertNull(EndpointConfiguration.validated("https://time.szzxclubunion.cn/path", allowDebugHttp = true))
        assertNull(EndpointConfiguration.validated("https://time.szzxclubunion.cn?a=1", allowDebugHttp = true))
    }

    @Test
    fun shopSortingFollowsSpecRules() {
        assertEquals(listOf("campus", "likes", "reviews", "rating", "walk", "az", "metro", "new"), ShopSorting.methods)
        assertTrue(ShopSorting.hasOrder("campus"))
        assertTrue(ShopSorting.hasOrder("walk"))
        assertFalse(ShopSorting.hasOrder("az"))
        assertFalse(ShopSorting.hasOrder("metro"))
        assertFalse(ShopSorting.hasOrder("new"))

        assertEquals("asc", ShopSorting.defaultOrder("campus"))
        assertEquals("asc", ShopSorting.defaultOrder("walk"))
        assertEquals("desc", ShopSorting.defaultOrder("likes"))
        assertEquals("desc", ShopSorting.defaultOrder("reviews"))
        assertEquals("desc", ShopSorting.defaultOrder("rating"))

        assertEquals("campus" to "asc", ShopSorting.normalized("north", ""))
        assertEquals("campus" to "desc", ShopSorting.normalized("east", "desc"))
        assertEquals("campus" to "asc", ShopSorting.normalized("unknown", "desc"))
        assertEquals("rating" to "desc", ShopSorting.normalized("rating", "invalid"))
        assertEquals("az" to "asc", ShopSorting.normalized("az", "desc"))
    }

    @Test
    fun supplySummaryMergesVariantsByDishId() {
        val rows = listOf(
            JsonValue.parse("""{"dish_id":10,"name":"糖醋里脊","place":"一楼","group":"荤菜","price":8}"""),
            JsonValue.parse("""{"dish_id":10,"name":"糖醋里脊","place":"二楼","group":"特色","price":10}"""),
            JsonValue.parse("""{"dish_id":11,"name":"番茄炒蛋","place":"一楼","group":"素菜","price":5}"""),
        )
        val merged = SupplySummary.merge(rows)
        assertEquals(2, merged.size)
        assertEquals("一楼 / 二楼", merged[0]["place"].string)
        assertTrue(merged[0]["price_label"].string.contains("–"))
        assertEquals(11, merged[1]["dish_id"].int)
    }

    @Test
    fun gcj02ToWgs84ShiftsWithinSuzhou() {
        val wgs = Gcj02Converter.toWgs84(31.2989, 120.6227)
        assertTrue(abs(wgs.latitude - 31.2989) in 0.001..0.01)
        assertTrue(abs(wgs.longitude - 120.6227) in 0.001..0.01)
        // Out of China stays unchanged
        val outside = Gcj02Converter.toWgs84(37.422, -122.084)
        assertEquals(37.422, outside.latitude, 1e-6)
        assertEquals(-122.084, outside.longitude, 1e-6)
    }

    @Test
    fun shopMapClustererHandlesDenseCatalogAndColocatedShops() {
        val rows = ArrayList<JsonValue>(6000)
        for (i in 1..6000) {
            val lat = 31.250 + (i % 120) * 0.001
            val lng = 120.535 + ((i / 120) % 50) * 0.0024
            rows.add(
                JsonValue.ofObject(
                    mapOf(
                        "id" to JsonValue.ofNumber(i),
                        "name" to JsonValue.ofString("店铺 $i"),
                        "type" to JsonValue.ofString("面馆"),
                        "lat" to JsonValue.ofNumber(lat),
                        "lng" to JsonValue.ofNumber(lng),
                        "campus_walk_min" to JsonValue.ofNumber(8),
                    ),
                ),
            )
        }
        val gusu = Gcj02Converter.toWgs84(31.317748, 120.597977)
        val t0 = System.nanoTime()
        val index = ShopMapIndex.build(rows, signature = "dense-6000")
        val result = ShopMapClusterer.cluster(
            points = index.points,
            centerLat = gusu.latitude,
            centerLng = gusu.longitude,
            zoom = 12.8,
            viewportWidthPx = 1080,
            viewportHeightPx = 1920,
            density = 3f,
        )
        val elapsedMs = (System.nanoTime() - t0) / 1_000_000L

        assertEquals(6000, index.points.size)
        assertTrue("Expected clustering < 1000ms, got ${elapsedMs}ms", elapsedMs < 1000L)
        assertTrue(result.clusters.isNotEmpty())
        assertTrue(result.clusters.size <= ShopMapClusterer.MAX_VISIBLE_MARKERS)
        assertTrue(result.visibleShopCount > 1000)
        assertTrue(result.clusters.any { it.count > 1 })

        // Co-located shops in the same mall stay grouped and open sheet instead of splitting
        val mallRows = (1..4).map { idx ->
            JsonValue.ofObject(
                mapOf(
                    "id" to JsonValue.ofNumber(idx),
                    "name" to JsonValue.ofString("商场店 $idx"),
                    "lat" to JsonValue.ofNumber(31.3004),
                    "lng" to JsonValue.ofNumber(120.6226),
                ),
            )
        }
        val mallIndex = ShopMapIndex.build(mallRows, signature = "mall")
        val mallPoint = mallIndex.points[0]
        val mallResult = ShopMapClusterer.cluster(
            points = mallIndex.points,
            centerLat = mallPoint.latitude,
            centerLng = mallPoint.longitude,
            zoom = 17.8,
            viewportWidthPx = 1080,
            viewportHeightPx = 1920,
            density = 3f,
        )
        assertEquals(1, mallResult.clusters.size)
        assertEquals(4, mallResult.clusters[0].count)
        assertFalse(mallResult.clusters[0].isSplittable(17.8))

        // Single shop bypasses clustering
        val singleIndex = ShopMapIndex.build(listOf(mallRows[0]), signature = "single")
        val singleResult = ShopMapClusterer.cluster(
            points = singleIndex.points,
            centerLat = mallPoint.latitude,
            centerLng = mallPoint.longitude,
            zoom = 16.0,
            viewportWidthPx = 1080,
            viewportHeightPx = 1920,
            density = 3f,
        )
        assertEquals(1, singleResult.clusters.size)
        assertEquals(1, singleResult.clusters[0].singleShop?.shopId)
    }

    @Test
    fun deepLinkRoutesParseAccurately() {
        assertEquals(AppRoute.Dish(7), AppRoute.parse("sytime://dish?id=7"))
        assertEquals(AppRoute.Shop(12), AppRoute.parse("sytime://shop?id=12"))
        assertEquals(AppRoute.WikiEntry(3), AppRoute.parse("sytime://wiki?id=3"))
        assertEquals(AppRoute.Wiki("图书馆"), AppRoute.parse("/wiki.html?q=%E5%9B%BE%E4%B9%A6%E9%A6%86"))
        assertEquals(AppRoute.Profile(5), AppRoute.parse("/user.html?id=5"))
        assertEquals(AppRoute.Submissions(99), AppRoute.parse("/profile.html?submission=99"))
        assertEquals(AppRoute.Tickets, AppRoute.parse("/settings.html#tickets"))
        assertEquals(AppRoute.TicketDetail(15), AppRoute.parse("/ticket.html?id=15"))
        assertEquals(AppRoute.AdminTickets, AppRoute.parse("/admin.html#tickets"))
        assertEquals(AppRoute.AdminReviewDetail(21), AppRoute.parse("/admin.html?request=21"))
    }

    @Test
    fun markdownParserAndDiffWorkNatively() {
        val md = """
            # 校园指南

            > 欢迎来到苏州中学

            - [x] 已完成
            - [ ] 待探索

            | 地点 | 区域 |
            | --- | --- |
            | 道山 | 中心 |

            ```kotlin
            println("Sytime")
            ```

            ??? "折叠说明"
                内部提示内容

            ---
        """.trimIndent()
        val blocks = NativeMarkdownParser.parseBlocks(md)
        assertTrue(blocks.any { it.kind == MarkdownBlockKind.Heading(1) && it.text == "校园指南" })
        assertTrue(blocks.any { it.kind == MarkdownBlockKind.Quote })
        assertTrue(blocks.any { it.kind == MarkdownBlockKind.ListItem("☑") })
        assertTrue(blocks.any { it.kind == MarkdownBlockKind.ListItem("☐") })
        assertTrue(blocks.any { it.kind is MarkdownBlockKind.Table })
        assertTrue(blocks.any { it.kind == MarkdownBlockKind.Code("kotlin") })
        assertTrue(blocks.any { it.kind == MarkdownBlockKind.Details("折叠说明") })
        assertTrue(blocks.any { it.kind == MarkdownBlockKind.Rule })

        val diff = LineDiffCalculator.compute("第一行\n旧内容\n第三行", "第一行\n新内容\n第三行")
        assertEquals(2, diff.size)
        assertTrue(diff[0] is DiffLine.Removed)
        assertTrue(diff[1] is DiffLine.Added)

        val extMd = """
            ::maintenance{type="stub"}

            这里有||黑幕内容||^[行内注释]。

            :::note{title="小贴士"}
            提示内容
            :::
        """.trimIndent()
        val doc = NativeMarkdownParser.parseDocument(extMd)
        assertEquals(1, doc.footnotes.size)
        assertEquals("行内注释", doc.footnotes[0].text)
        assertTrue(doc.blocks.any { val k = it.kind; k is MarkdownBlockKind.Maintenance && k.type == "stub" })
        assertTrue(doc.blocks.any { it.kind == MarkdownBlockKind.Note("小贴士") })
    }

    @Test
    fun campusGeometryAndAliasMatchingWork() {
        val square = listOf(
            CampusGeometry.Vec2(0f, 0f),
            CampusGeometry.Vec2(10f, 0f),
            CampusGeometry.Vec2(10f, 10f),
            CampusGeometry.Vec2(0f, 10f),
        )
        val hole = listOf(
            CampusGeometry.Vec2(3f, 3f),
            CampusGeometry.Vec2(3f, 7f),
            CampusGeometry.Vec2(7f, 7f),
            CampusGeometry.Vec2(7f, 3f),
        )
        val tris = CampusGeometry.triangulate(listOf(square, hole))
        assertTrue(tris.size >= 24 && tris.size % 3 == 0)
        assertTrue(CampusGeometry.pointInPolygon(1f, 1f, listOf(square, hole)))
        assertFalse(CampusGeometry.pointInPolygon(5f, 5f, listOf(square, hole)))

        val place = CampusPlace(
            id = "zhengdao",
            name = "政道楼",
            category = "study",
            alias = "量子馆",
            area = "教学区",
            summary = "物理与科学楼",
            x = 500.0,
            y = 770.0,
        )
        assertTrue(place.matches("量子馆", ""))
        assertTrue(place.matches("政道", "study"))
        assertFalse(place.matches("政道", "sport"))

        val cam = CampusCamera(x = 999.0, z = -1200.0, scale = 5000.0, bearing = -22.0, pitch = 75.0)
            .constrained(CampusMapMode.OVERVIEW, fitScale = 800.0)
        assertEquals(600.0, cam.x, 1e-6)
        assertEquals(-870.0, cam.z, 1e-6)
        assertEquals(55.0, cam.pitch, 1e-6)
        assertEquals(0, cam.facingNorth().compassBearing)

        val darkPaper = CampusMapPalette.darkRgbForHex("#f0eee5")
        assertEquals(CampusMapPalette.darkBackground[0], darkPaper[0], 0.01f)
        assertEquals(CampusMapPalette.darkBackground[1], darkPaper[1], 0.01f)
        assertEquals(CampusMapPalette.darkBackground[2], darkPaper[2], 0.01f)

        val lightMesh = CampusGeometry.parseHexColor("#ecebe7")
        val darkMesh = CampusMapPalette.darkRgbForHex("#ecebe7")
        assertTrue(darkMesh.all { it in 0f..1f })
        assertTrue(darkMesh[0] < lightMesh[0] * 0.6f)

        val compiled = CompiledCampusScene.compile(
            CampusSceneData(
                overview = listOf(
                    CampusSceneData.Shape(
                        rings = listOf(listOf(listOf(500.0, 770.0), listOf(510.0, 770.0), listOf(510.0, 780.0), listOf(500.0, 780.0))),
                        color = "#ede3cc",
                        place = "zhengdao",
                        building = true,
                        height = 6.0,
                        base = 0.0,
                    ),
                ),
            ),
        )
        assertTrue(compiled.overviewBuildings3D.isNotEmpty())
        assertEquals(0, compiled.overviewBuildings3D.size % CompiledCampusScene.STRIDE_FLOATS)
    }

    @Test
    fun apiClientHandlesAuthAndBlocksCrossOriginRedirects() = runTest {
        val server = MockWebServer()
        server.start()
        try {
            val baseUrl = server.url("/").toString().trimEnd('/')
            val client = SytimeApiClient(baseUrl)
            client.token = "secret-tok"
            var expiredCalled = false
            client.onUnauthorized = { expiredCalled = true }

            server.enqueue(MockResponse().setResponseCode(200).setBody("""{"ok":true,"count":3}"""))
            val res = client.request("/api/messages/unread-count")
            assertEquals(3, res["count"].int)
            val recorded = server.takeRequest()
            assertEquals("Bearer secret-tok", recorded.getHeader("Authorization"))

            // 401 triggers unauthorized callback
            server.enqueue(MockResponse().setResponseCode(401).setBody("""{"error":"unauthorized"}"""))
            var caught: ApiError? = null
            try {
                client.request("/api/user/profile")
            } catch (e: ApiError) {
                caught = e
            }
            assertNotNull(caught)
            assertEquals(401, caught?.status)
            assertTrue(expiredCalled)

            // Cross-origin redirect must be rejected
            server.enqueue(MockResponse().setResponseCode(302).addHeader("Location", "https://evil.example.com/steal"))
            var redirectErr: ApiError? = null
            try {
                client.request("/api/menu", authenticated = false)
            } catch (e: ApiError) {
                redirectErr = e
            }
            assertNotNull(redirectErr)
            assertEquals(502, redirectErr?.status)
        } finally {
            server.shutdown()
        }
    }
}

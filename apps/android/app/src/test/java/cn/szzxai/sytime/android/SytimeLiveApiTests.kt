package cn.szzxai.sytime.android

import cn.szzxai.sytime.android.core.ApiError
import cn.szzxai.sytime.android.core.JsonValue
import cn.szzxai.sytime.android.core.SytimeApiClient
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test

/**
 * End-to-end integration tests against the disposable local server (`apps/ios/scripts/test-server.cjs`).
 * Automatically skipped unless SYTIME_LIVE_TEST_URL is provided in the environment.
 */
class SytimeLiveApiTests {

    @Test
    fun endToEndLiveServerWorkflow() = runTest {
        val baseUrl = System.getenv("SYTIME_LIVE_TEST_URL").orEmpty().trim()
        assumeTrue("Set SYTIME_LIVE_TEST_URL to run live API integration tests", baseUrl.isNotEmpty())

        val api = SytimeApiClient(baseUrl)

        // 1. Public endpoints: Menu, Shops, Wiki
        val menu = api.request("/api/menu?all=1", authenticated = false)
        assertTrue(menu["records"].array.isNotEmpty())
        assertTrue(menu["weeks"].array.isNotEmpty())

        val shops = api.request("/api/shops?sort=campus&order=asc", authenticated = false)
        assertTrue(shops["shops"].array.isNotEmpty())
        val firstShopId = shops["shops"].array.first()["id"].int
        assertTrue(firstShopId > 0)

        val wiki = api.request("/api/wiki", authenticated = false)
        assertTrue(wiki["entries"].array.isNotEmpty())
        val firstWikiId = wiki["entries"].array.first()["id"].int

        // 2. Student login + Profile
        val loginRes = api.request(
            "/api/login",
            method = "POST",
            body = JsonValue.ofStrings(mapOf("username" to "ios_student", "password" to "CampusTest2026")),
            authenticated = false,
        )
        val token = loginRes["token"].string
        assertTrue(token.isNotEmpty())
        api.token = token

        val profile = api.request("/api/user/profile")
        assertEquals("student", profile["user"]["role"].string)

        // 3. Collections: create, add shop, dedupe, rename
        val colRes = api.request(
            "/api/collections",
            method = "POST",
            body = JsonValue.ofObject(
                mapOf(
                    "name" to JsonValue.ofString("Android联调收藏"),
                    "section" to JsonValue.ofString("shops"),
                    "is_public" to JsonValue.ofNumber(1),
                ),
            ),
        )
        val colId = colRes["collection"]["id"].int.takeIf { it > 0 } ?: colRes["id"].int
        assertTrue(colId > 0)

        val add1 = api.request(
            "/api/collections/$colId/items",
            method = "POST",
            body = JsonValue.ofObject(mapOf("item_type" to JsonValue.ofString("shop"), "item_id" to JsonValue.ofNumber(firstShopId))),
        )
        assertTrue(add1["added"].flag)

        val add2 = api.request(
            "/api/collections/$colId/items",
            method = "POST",
            body = JsonValue.ofObject(mapOf("item_type" to JsonValue.ofString("shop"), "item_id" to JsonValue.ofNumber(firstShopId))),
        )
        assertFalse(add2["added"].flag)

        api.request(
            "/api/collections/$colId",
            method = "PUT",
            body = JsonValue.ofStrings(mapOf("name" to "Android已重命名")),
        )

        // 4. Multi-turn Ticket create -> detail -> reply -> close -> reopen
        val createdTicket = api.request(
            "/api/tickets",
            method = "POST",
            body = JsonValue.ofStrings(
                mapOf(
                    "title" to "Android 客户端联调工单",
                    "category" to "feature",
                    "content" to "测试多轮工单时间线与状态流转",
                    "visibility" to "admin",
                ),
            ),
        )
        val ticketId = createdTicket["ticket"]["id"].int
        assertTrue(ticketId > 0)

        val replyRes = api.request(
            "/api/tickets/$ticketId/replies",
            method = "POST",
            body = JsonValue.ofStrings(mapOf("content" to "补充一条客户端跟进回复", "kind" to "reply")),
        )
        assertTrue(replyRes["ok"].flag)
        assertTrue(replyRes["timeline"].array.isNotEmpty())

        val resolved = api.request(
            "/api/tickets/$ticketId/status",
            method = "PATCH",
            body = JsonValue.ofStrings(mapOf("status" to "resolved")),
        )
        assertEquals("resolved", resolved["ticket"]["status"].string)

        val reopened = api.request(
            "/api/tickets/$ticketId/status",
            method = "PATCH",
            body = JsonValue.ofStrings(mapOf("status" to "pending")),
        )
        assertEquals("pending", reopened["ticket"]["status"].string)

        // 5. Wiki edit auto-lock -> withdraw unlocks
        val entryBefore = api.request("/api/wiki/entries/$firstWikiId")["entry"]
        assertFalse(entryBefore["auto_locked"].flag)

        val editSub = api.request(
            "/api/wiki/entries/$firstWikiId/submissions",
            method = "POST",
            body = JsonValue.ofObject(
                mapOf(
                    "title" to entryBefore["title"],
                    "folder_id" to entryBefore["folder_id"],
                    "markdown" to JsonValue.ofString(entryBefore["markdown"].string + "\n\nAndroid 补充段落"),
                    "aliases" to entryBefore["aliases"],
                    "sources" to entryBefore["sources"],
                    "summary" to JsonValue.ofString("Android 联调修改"),
                    "images" to entryBefore["images"],
                    "base_revision_id" to entryBefore["current_revision_id"],
                ),
            ),
        )
        val subId = editSub["id"].int
        assertTrue(subId > 0)

        val entryLocked = api.request("/api/wiki/entries/$firstWikiId")["entry"]
        assertTrue(entryLocked["auto_locked"].flag)

        api.request("/api/user/submissions/$subId/withdraw", method = "POST")
        val entryUnlocked = api.request("/api/wiki/entries/$firstWikiId")["entry"]
        assertFalse(entryUnlocked["auto_locked"].flag)

        // 6. Logout invalidates session token
        api.request("/api/logout", method = "POST")
        var unauthErr: ApiError? = null
        try {
            api.request("/api/user/profile")
        } catch (e: ApiError) {
            unauthErr = e
        }
        assertNotNull(unauthErr)
        assertEquals(401, unauthErr?.status)
    }
}

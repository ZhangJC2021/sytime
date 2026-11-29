package cn.szzxai.sytime.android.core

import java.net.URI
import java.net.URLDecoder

sealed interface AppRoute {
    data class Wiki(val query: String = "") : AppRoute
    data class WikiEntry(val id: Int) : AppRoute
    data class WikiEditor(val entryId: Int? = null) : AppRoute
    data class WikiHistory(val entryId: Int, val currentRevisionId: Int) : AppRoute
    data class WikiRevision(
        val entryId: Int,
        val revisionId: Int,
        val previousId: Int?,
        val currentRevisionId: Int,
    ) : AppRoute
    data class WikiEntryManage(val entryId: Int) : AppRoute
    data object WikiFolderManage : AppRoute

    data class Dish(val id: Int) : AppRoute
    data class Shop(val id: Int) : AppRoute
    data object ShopRecommend : AppRoute

    data class Profile(val userId: Int? = null) : AppRoute
    data object Account : AppRoute
    data object Announcements : AppRoute
    data object About : AppRoute
    data object Settings : AppRoute
    data object PrivacyInfo : AppRoute
    data object Inbox : AppRoute
    data object Collections : AppRoute
    data class CollectionDetail(val id: Int, val own: Boolean) : AppRoute
    data class Submissions(val focusedId: Int? = null) : AppRoute
    data object Titles : AppRoute
    data object Tickets : AppRoute
    data class TicketDetail(val id: Int) : AppRoute

    data object Admin : AppRoute
    data object AdminOverview : AppRoute
    data class AdminReviews(val initialKind: String = "") : AppRoute
    data class AdminReviewDetail(val id: Int, val siblingIds: List<Int> = emptyList()) : AppRoute
    data object AdminUsers : AppRoute
    data class AdminUserDetail(val userId: Int) : AppRoute
    data class AdminUserTitles(val userId: Int) : AppRoute
    data object AdminTickets : AppRoute
    data object AdminContent : AppRoute
    data object AdminTitles : AppRoute
    data object AdminAudit : AppRoute

    companion object {
        fun parse(rawUrl: String): AppRoute? {
            val trimmed = rawUrl.trim()
            if (trimmed.isEmpty()) return null
            val uri = runCatching {
                if (trimmed.startsWith("/")) URI("https://sytime.local$trimmed") else URI(trimmed)
            }.getOrNull() ?: return null

            val scheme = uri.scheme?.lowercase()
            val name = if (scheme == "sytime") {
                uri.host.orEmpty().lowercase()
            } else {
                val segment = uri.path.orEmpty().trimEnd('/').substringAfterLast('/')
                segment.substringBefore('.').lowercase()
            }
            val params = parseQuery(uri.rawQuery)
            val id = params["id"]?.toIntOrNull() ?: 0
            val fragment = uri.fragment.orEmpty().lowercase()

            return when (name) {
                "wiki" -> if (id > 0) WikiEntry(id) else Wiki(params["q"].orEmpty())
                "dish" -> if (id > 0) Dish(id) else null
                "shop" -> if (id > 0) Shop(id) else null
                "user" -> if (id > 0) Profile(id) else null
                "announcements" -> Announcements
                "inbox" -> Inbox
                "profile", "submissions" -> {
                    val subId = params["submission"]?.toIntOrNull()?.takeIf { it > 0 }
                    Submissions(subId)
                }
                "settings" -> if (fragment == "tickets") Tickets else Settings
                "ticket" -> if (id > 0) TicketDetail(id) else Tickets
                "tickets" -> if (id > 0) TicketDetail(id) else Tickets
                "about" -> About
                "admin" -> {
                    val reqId = params["request"]?.toIntOrNull()?.takeIf { it > 0 }
                    when {
                        reqId != null -> AdminReviewDetail(reqId)
                        fragment == "tickets" -> AdminTickets
                        else -> Admin
                    }
                }
                else -> null
            }
        }

        private fun parseQuery(rawQuery: String?): Map<String, String> {
            if (rawQuery.isNullOrBlank()) return emptyMap()
            return rawQuery.split('&').mapNotNull { pair ->
                val idx = pair.indexOf('=')
                if (idx <= 0) return@mapNotNull null
                val k = URLDecoder.decode(pair.substring(0, idx), "UTF-8")
                val v = URLDecoder.decode(pair.substring(idx + 1), "UTF-8")
                k to v
            }.toMap()
        }
    }
}

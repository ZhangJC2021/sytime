package cn.szzxai.sytime.android.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import java.text.NumberFormat
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Dynamic wrapper around [JsonElement] matching backend API payloads cleanly across heterogeneous fields.
 */
@JvmInline
value class JsonValue(val element: JsonElement) {
    operator fun get(key: String): JsonValue {
        val obj = element as? JsonObject ?: return NULL
        return JsonValue(obj[key] ?: JsonNull)
    }

    val isNull: Boolean
        get() = element is JsonNull

    val string: String
        get() = when (val e = element) {
            is JsonPrimitive -> {
                if (e.isString) {
                    e.content
                } else {
                    val b = e.booleanOrNull
                    if (b != null) {
                        if (b) "1" else "0"
                    } else {
                        val d = e.doubleOrNull
                        if (d != null) {
                            if (d == floor(d) && !d.isInfinite() && !d.isNaN()) {
                                d.toLong().toString()
                            } else {
                                d.toString()
                            }
                        } else {
                            ""
                        }
                    }
                }
            }
            else -> ""
        }

    val double: Double?
        get() = when (val e = element) {
            is JsonPrimitive -> e.doubleOrNull ?: e.content.toDoubleOrNull()
            else -> null
        }

    val int: Int
        get() = double?.toInt() ?: 0

    val long: Long
        get() = double?.toLong() ?: 0L

    val flag: Boolean
        get() = when (val e = element) {
            is JsonPrimitive -> e.booleanOrNull ?: (int != 0)
            else -> false
        }

    val array: List<JsonValue>
        get() = (element as? JsonArray)?.map { JsonValue(it) } ?: emptyList()

    val obj: Map<String, JsonValue>
        get() = (element as? JsonObject)?.mapValues { JsonValue(it.value) } ?: emptyMap()

    val id: String
        get() {
            val direct = this["id"].string
            if (direct.isNotEmpty()) return direct
            val recordKey = this["record_key"].string
            if (recordKey.isNotEmpty()) return recordKey
            val titleId = this["title_id"].string
            return titleId.ifEmpty { string }
        }

    fun text(key: String, fallback: String = ""): String {
        val value = this[key].string
        return value.ifEmpty { fallback }
    }

    fun toJsonString(): String = jsonCodec.encodeToString(JsonElement.serializer(), element)

    companion object {
        val NULL = JsonValue(JsonNull)
        val jsonCodec = Json {
            ignoreUnknownKeys = true
            isLenient = true
            coerceInputValues = true
        }

        fun parse(raw: String): JsonValue {
            if (raw.isBlank()) return NULL
            return runCatching { JsonValue(jsonCodec.parseToJsonElement(raw)) }.getOrDefault(NULL)
        }

        fun ofObject(pairs: Map<String, JsonValue>): JsonValue =
            JsonValue(JsonObject(pairs.mapValues { it.value.element }))

        fun ofStrings(pairs: Map<String, String>): JsonValue =
            JsonValue(JsonObject(pairs.mapValues { JsonPrimitive(it.value) }))

        fun ofArray(items: List<JsonValue>): JsonValue =
            JsonValue(JsonArray(items.map { it.element }))

        fun ofString(value: String): JsonValue = JsonValue(JsonPrimitive(value))
        fun ofNumber(value: Number): JsonValue = JsonValue(JsonPrimitive(value))
        fun ofBool(value: Boolean): JsonValue = JsonValue(JsonPrimitive(value))
    }
}

object SytimeDate {
    val shanghaiZone: ZoneId = ZoneId.of("Asia/Shanghai")
    private val dayFormatter: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd", Locale.US)
    private val displayFormatter: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy年M月d日 HH:mm", Locale.CHINA)
    private val sqlFormatter: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss", Locale.US)

    fun today(): LocalDate = LocalDate.now(shanghaiZone)

    fun day(date: LocalDate = today()): String = date.format(dayFormatter)

    fun shifted(day: String, days: Long): String = runCatching {
        LocalDate.parse(day, dayFormatter).plusDays(days).format(dayFormatter)
    }.getOrDefault(day)

    fun parseDay(day: String): LocalDate? = runCatching {
        LocalDate.parse(day, dayFormatter)
    }.getOrNull()

    fun display(value: JsonValue): String {
        if (value.isNull) return ""
        val epochNum = value.double
        val instant: Instant? = if (epochNum != null) {
            val seconds = if (epochNum > 10_000_000_000.0) (epochNum / 1000.0).toLong() else epochNum.toLong()
            if (seconds <= 0L) null else Instant.ofEpochSecond(seconds)
        } else {
            val raw = value.string.trim()
            if (raw.isEmpty()) {
                null
            } else {
                runCatching { Instant.parse(raw) }.getOrNull()
                    ?: runCatching {
                        LocalDateTime.parse(raw, sqlFormatter).atZone(shanghaiZone).toInstant()
                    }.getOrNull()
                    ?: runCatching {
                        LocalDateTime.parse(raw.replace(" ", "T")).atZone(shanghaiZone).toInstant()
                    }.getOrNull()
            }
        }
        return if (instant != null) {
            instant.atZone(shanghaiZone).format(displayFormatter)
        } else {
            value.string
        }
    }
}

object MoneyFormatter {
    private val cnyFormat: NumberFormat
        get() = NumberFormat.getCurrencyInstance(Locale.CHINA)

    fun format(value: JsonValue): String {
        val price = value.double ?: return "价格未注明"
        return if (price == 0.0) "免费" else cnyFormat.format(price)
    }

    fun format(price: Double): String = if (price == 0.0) "免费" else cnyFormat.format(price)
}

object SytimeLabels {
    val roleNames = mapOf(
        "guest" to "访客",
        "user" to "普通用户",
        "student" to "学生",
        "teacher" to "教师",
        "admin" to "管理员",
        "operator" to "运营者",
    )

    val kindNames = linkedMapOf(
        "wiki_create" to "Wiki 新建",
        "wiki_edit" to "Wiki 修改",
        "nickname" to "昵称变更",
        "signature" to "签名变更",
        "username" to "拾光号",
        "avatar" to "头像变更",
        "appeal" to "封禁申诉",
        "dish_review" to "菜品评价",
        "shop_review" to "店铺评价",
        "shop" to "店铺推荐",
    )

    val statusNames = mapOf(
        "pending" to "待审核",
        "approved" to "已通过",
        "rejected" to "未通过",
        "withdrawn" to "已撤回",
        "resolved" to "已解决",
        "in_progress" to "处理中",
        "closed" to "已关闭",
        "active" to "正常",
        "banned" to "已封禁",
    )

    fun userPrimaryName(user: JsonValue, fallback: String = "同学"): String {
        val realName = user["real_name"].string.trim()
        val username = user["username"].string.trim()
        val nickname = user["nickname"].string.trim()
        val uid = if (user["id"].int > 0) user["id"].int else user["user_id"].int
        if (user["auth_source"].string == "sso" || realName.isNotEmpty()) {
            if (realName.isNotEmpty()) return realName
            if (nickname.isNotEmpty()) return nickname
            if (username.isNotEmpty()) return username
            return if (uid > 0) "UID $uid" else fallback
        }
        if (username.isNotEmpty()) return username
        if (nickname.isNotEmpty()) return nickname
        return if (uid > 0) "UID $uid" else fallback
    }

    fun userSecondaryNickname(user: JsonValue): String {
        val nick = user["nickname"].string.trim()
        if (nick.isEmpty()) return ""
        return if (nick == userPrimaryName(user)) "" else nick
    }

    fun userHandleLabel(user: JsonValue): String {
        val handle = user["username"].string.trim()
        if (handle.isNotEmpty()) return "@$handle"
        val uid = if (user["id"].int > 0) user["id"].int else user["user_id"].int
        return if (uid > 0) "UID $uid" else ""
    }

    fun normalizeDefaultPage(raw: String): String = when (raw.trim()) {
        "/map", "map", "map.html" -> "/map"
        "/recipe", "recipe", "recipe.html" -> "/recipe"
        else -> "/"
    }

    val ticketStatusNames = linkedMapOf(
        "pending" to "待处理",
        "in_progress" to "处理中",
        "resolved" to "已解决",
        "closed" to "已关闭",
    )

    val ticketCategories = linkedMapOf(
        "bug" to "问题反馈",
        "feature" to "功能建议",
        "content" to "内容纠错",
        "account" to "账号相关",
        "other" to "其他",
    )

    val ticketPriorities = linkedMapOf(
        "low" to "低",
        "normal" to "常规",
        "high" to "高",
        "urgent" to "紧急",
    )

    val mealOrder = listOf("morning", "noon", "evening", "night", "break")

    val mealNames = mapOf(
        "morning" to "早餐",
        "noon" to "午餐",
        "evening" to "晚餐",
        "night" to "夜宵",
        "break" to "课间加餐",
    )

    val shopSorts = linkedMapOf(
        "campus" to "距离",
        "likes" to "点赞数",
        "reviews" to "评价数",
        "rating" to "评分",
        "walk" to "步行时间",
        "az" to "拼音排序",
        "metro" to "距地铁最近",
        "new" to "最新收录",
    )

    val titleHues = listOf(
        "teal" to "黛青",
        "vermilion" to "朱印",
        "ochre" to "赭石",
        "bamboo" to "竹青",
        "wisteria" to "紫藤",
        "indigo" to "靛蓝",
        "rose" to "绛红",
        "stone" to "石灰",
    )

    val auditCategories = listOf(
        "" to "全部",
        "accounts" to "账号",
        "reviews" to "审核",
        "content" to "站点内容",
        "wiki" to "Wiki",
        "titles" to "头衔",
        "tickets" to "工单",
    )

    val campusCategories = linkedMapOf(
        "study" to "教学",
        "heritage" to "人文",
        "nature" to "园林",
        "life" to "生活",
        "sport" to "运动",
        "gate" to "出入口",
    )
}

object ShopSorting {
    val methods = listOf("campus", "likes", "reviews", "rating", "walk", "az", "metro", "new")

    fun hasOrder(sort: String): Boolean = sort in setOf("campus", "likes", "reviews", "rating", "walk")

    fun defaultOrder(sort: String): String =
        if (sort in setOf("likes", "reviews", "rating", "new")) "desc" else "asc"

    fun normalized(method: String, order: String = ""): Pair<String, String> {
        val sort = if (method == "north" || method == "east") "campus" else method
        if (sort !in methods) return "campus" to "asc"
        val resolvedOrder = if (hasOrder(sort) && (order == "asc" || order == "desc")) {
            order
        } else {
            defaultOrder(sort)
        }
        return sort to resolvedOrder
    }
}

object SupplySummary {
    fun merge(rows: List<JsonValue>): List<JsonValue> {
        val order = mutableListOf<Int>()
        val groups = linkedMapOf<Int, MutableList<JsonValue>>()
        for (row in rows) {
            val id = row["dish_id"].int
            if (!groups.containsKey(id)) {
                order.add(id)
                groups[id] = mutableListOf()
            }
            groups[id]?.add(row)
        }
        return order.mapNotNull { id ->
            val variants = groups[id] ?: return@mapNotNull null
            val first = variants.firstOrNull() ?: return@mapNotNull null
            val value = first.obj.toMutableMap()
            val prices = variants.mapNotNull { it["price"].double }.toSortedSet().toList()
            if (prices.isNotEmpty()) {
                val min = prices.first()
                val max = prices.last()
                value["price_label"] = JsonValue.ofString(
                    if (min == max) MoneyFormatter.format(min)
                    else "${MoneyFormatter.format(min)}–${MoneyFormatter.format(max)}",
                )
            }
            value["place"] = JsonValue.ofString(
                variants.map { it["place"].string }.filter { it.isNotEmpty() }.toSortedSet()
                    .joinToString(" / "),
            )
            value["group"] = JsonValue.ofString(
                variants.map { it["group"].string }.filter { it.isNotEmpty() }.toSortedSet()
                    .joinToString(" / "),
            )
            JsonValue.ofObject(value)
        }
    }
}

object PasswordRules {
    const val EXPLANATION = "密码须至少 8 个字符且不超过 72 个 UTF-8 字节，包含大小写字母和数字，首尾不能有空白。"

    fun isValid(password: String): Boolean {
        if (password.length < 8) return false
        if (password.toByteArray(Charsets.UTF_8).size > 72) return false
        if (password != password.trim()) return false
        val hasUpper = password.any { it in 'A'..'Z' }
        val hasLower = password.any { it in 'a'..'z' }
        val hasDigit = password.any { it in '0'..'9' }
        return hasUpper && hasLower && hasDigit
    }
}

data class GeoPoint(val latitude: Double, val longitude: Double)

/**
 * Backend stores AMap GCJ-02 coordinates; convert accurately to WGS-84 for open map tiles.
 */
object Gcj02Converter {
    fun toWgs84(latitude: Double, longitude: Double): GeoPoint {
        if (longitude !in 72.004..137.8347 || latitude !in 0.8293..55.8271) {
            return GeoPoint(latitude, longitude)
        }
        val x = longitude - 105.0
        val y = latitude - 35.0
        val pi = Math.PI
        var dLat = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * sqrt(abs(x))
        dLat += (20.0 * sin(6.0 * x * pi) + 20.0 * sin(2.0 * x * pi)) * 2.0 / 3.0
        dLat += (20.0 * sin(y * pi) + 40.0 * sin(y / 3.0 * pi)) * 2.0 / 3.0
        dLat += (160.0 * sin(y / 12.0 * pi) + 320.0 * sin(y * pi / 30.0)) * 2.0 / 3.0

        var dLng = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * sqrt(abs(x))
        dLng += (20.0 * sin(6.0 * x * pi) + 20.0 * sin(2.0 * x * pi)) * 2.0 / 3.0
        dLng += (20.0 * sin(x * pi) + 40.0 * sin(x / 3.0 * pi)) * 2.0 / 3.0
        dLng += (150.0 * sin(x / 12.0 * pi) + 300.0 * sin(x / 30.0 * pi)) * 2.0 / 3.0

        val rad = latitude / 180.0 * pi
        val magic = 1.0 - 0.00669342162296594323 * sin(rad).pow(2)
        dLat = dLat * 180.0 / ((6_378_245.0 * (1.0 - 0.00669342162296594323)) / (magic * sqrt(magic)) * pi)
        dLng = dLng * 180.0 / (6_378_245.0 / sqrt(magic) * cos(rad) * pi)
        return GeoPoint(latitude - dLat, longitude - dLng)
    }
}

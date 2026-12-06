package cn.szzxai.sytime.android.core

import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.Uri
import android.provider.Settings
import android.util.Base64
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import cn.szzxai.sytime.android.BuildConfig
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.launch
import java.security.MessageDigest
import java.security.SecureRandom

enum class AppearanceMode(val key: String, val label: String) {
    SYSTEM("system", "跟随系统"),
    LIGHT("light", "浅色"),
    DARK("dark", "深色");

    companion object {
        fun fromKey(key: String?): AppearanceMode = entries.firstOrNull { it.key == key } ?: SYSTEM
    }
}

enum class SsoPurpose { LOGIN, REVOKE }

data class SsoCallbackEvent(
    val ticket: String?,
    val error: String?,
)

class AppState(private val appContext: Context) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val prefs = appContext.getSharedPreferences("sytime_prefs", Context.MODE_PRIVATE)
    private val credentialStore = CredentialStore(appContext)

    val api: SytimeApiClient

    var user by mutableStateOf(JsonValue.NULL)
    var unreadCount by mutableIntStateOf(0)
    var isOffline by mutableStateOf(false)
    var showLogin by mutableStateOf(false)
    var showConnection by mutableStateOf(false)
    var sessionRevision by mutableIntStateOf(0)
    var appearance by mutableStateOf(AppearanceMode.fromKey(prefs.getString("appearance", "system")))
        private set
    var useDynamicColor by mutableStateOf(prefs.getBoolean("dynamic_color", false))
        private set
    var dismissedBannerKey by mutableStateOf(prefs.getString("dismissed_banner", "").orEmpty())
        private set

    var pendingSsoVerifier: String? = null
        private set
    var pendingSsoPurpose: SsoPurpose = SsoPurpose.LOGIN
        private set

    private val _notices = MutableSharedFlow<String>(extraBufferCapacity = 8)
    val notices: SharedFlow<String> = _notices.asSharedFlow()

    private val _deepLinks = MutableSharedFlow<AppRoute>(extraBufferCapacity = 4)
    val deepLinks: SharedFlow<AppRoute> = _deepLinks.asSharedFlow()

    private val _ssoEvents = MutableSharedFlow<SsoCallbackEvent>(extraBufferCapacity = 4)
    val ssoEvents: SharedFlow<SsoCallbackEvent> = _ssoEvents.asSharedFlow()

    val isLoggedIn: Boolean get() = !api.token.isNullOrEmpty()
    val isStudent: Boolean get() = user["role"].string in setOf("student", "teacher", "admin", "operator")
    val isStaff: Boolean get() = user["role"].string in setOf("admin", "operator")
    val isOperator: Boolean get() = user["role"].string == "operator"
    val origin: String get() = api.baseUrl

    private var wasOffline = false

    init {
        val saved = prefs.getString("server_url", null) ?: BuildConfig.DEFAULT_SERVER_URL
        val validated = EndpointConfiguration.validated(saved) ?: BuildConfig.DEFAULT_SERVER_URL
        api = SytimeApiClient(validated)
        api.token = credentialStore.read(validated)
        api.onUnauthorized = {
            scope.launch {
                clearSession()
                postNotice("登录已过期，请重新登录。当前浏览内容已保留。")
            }
        }
        startNetworkMonitor()
    }

    fun applyDebugServerOverride(overrideUrl: String?) {
        if (!BuildConfig.DEBUG || overrideUrl.isNullOrBlank()) return
        val valid = EndpointConfiguration.validated(overrideUrl, allowDebugHttp = true) ?: return
        if (valid != api.baseUrl) {
            switchOrigin(valid, persist = false)
        }
    }

    fun isReduceMotionEnabled(): Boolean {
        val scale = runCatching {
            Settings.Global.getFloat(appContext.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
        }.getOrDefault(1f)
        return scale == 0f
    }

    fun setAppearanceMode(mode: AppearanceMode) {
        appearance = mode
        prefs.edit().putString("appearance", mode.key).apply()
    }

    fun setDynamicColorEnabled(enabled: Boolean) {
        useDynamicColor = enabled
        prefs.edit().putBoolean("dynamic_color", enabled).apply()
    }

    fun dismissBanner(key: String) {
        dismissedBannerKey = key
        prefs.edit().putString("dismissed_banner", key).apply()
    }

    fun readDraft(key: String): String? = prefs.getString("draft_$key", null)

    fun saveDraft(key: String, value: String) {
        prefs.edit().putString("draft_$key", value).apply()
    }

    fun clearDraft(key: String) {
        prefs.edit().remove("draft_$key").apply()
    }

    fun postNotice(message: String) {
        if (message.isNotBlank()) {
            _notices.tryEmit(message)
        }
    }

    fun connect(input: String) {
        val valid = EndpointConfiguration.validated(input)
            ?: throw ApiError(0, JsonValue.ofStrings(mapOf("error" to "请输入完整的 HTTPS 站点地址，不包含路径、账号或查询参数")))
        switchOrigin(valid, persist = true)
    }

    private fun switchOrigin(validUrl: String, persist: Boolean) {
        if (validUrl == api.baseUrl) return
        api.token = null
        user = JsonValue.NULL
        unreadCount = 0
        api.clearImageCache()
        api.baseUrl = validUrl
        api.token = credentialStore.read(validUrl)
        if (persist) {
            prefs.edit().putString("server_url", validUrl).apply()
        }
        sessionRevision++
    }

    suspend fun login(username: String, password: String) {
        val value = api.request(
            "/api/login",
            method = "POST",
            body = JsonValue.ofStrings(mapOf("username" to username, "password" to password)),
            authenticated = false,
        )
        acceptLogin(value)
    }

    suspend fun acceptLogin(value: JsonValue) {
        val token = value["token"].string
        val userObj = value["user"]
        if (token.isEmpty() || userObj.isNull) {
            throw ApiError(502, JsonValue.NULL)
        }
        credentialStore.write(token, origin)
        api.token = token
        user = userObj
        sessionRevision++
        showLogin = false
        refreshAccount()
    }

    fun clearSession() {
        runCatching { credentialStore.write(null, origin) }
        api.token = null
        user = JsonValue.NULL
        unreadCount = 0
        api.clearImageCache()
        sessionRevision++
    }

    suspend fun logout(context: Context) {
        try {
            val value = api.request("/api/logout", method = "POST")
            val logoutUrl = value["logout_url"].string
            clearSession()
            if (logoutUrl.startsWith("https://")) {
                openExternalUrl(context, logoutUrl)
            }
            postNotice("已退出登录")
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            postNotice("退出未完成：${e.message ?: "请重试"}。请重试以结束服务器会话。")
        }
    }

    suspend fun refreshAccount() {
        if (!isLoggedIn) return
        val rev = sessionRevision
        try {
            val profile = api.request("/api/user/profile")
            if (rev != sessionRevision) return
            user = profile["user"]
            val counts = api.request("/api/messages/unread-count")
            if (rev != sessionRevision) return
            unreadCount = counts["count"].int
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            // Keep public browsing functional during transient network glitches.
        }
    }

    fun requireAccount(student: Boolean = false): Boolean {
        if (!isLoggedIn) {
            showLogin = true
            return false
        }
        if (student && !isStudent) {
            showLogin = true
            postNotice("请通过社盟账号登录，即可参与点赞、评价和店铺推荐。")
            return false
        }
        return true
    }

    suspend fun act(
        path: String,
        method: String = "POST",
        body: JsonValue? = null,
        success: String = "已保存",
    ): Boolean {
        return try {
            val value = api.request(path, method = method, body = body)
            if (value["reauthenticate"].flag) {
                clearSession()
            }
            postNotice(success)
            true
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            postNotice(e.message ?: "操作失败，请重试")
            false
        }
    }

    fun startSsoFlow(context: Context, purpose: SsoPurpose = SsoPurpose.LOGIN) {
        val randomBytes = ByteArray(48)
        SecureRandom().nextBytes(randomBytes)
        val verifier = Base64.encodeToString(randomBytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
        val digest = MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.UTF_8))
        val challenge = Base64.encodeToString(digest, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)

        pendingSsoVerifier = verifier
        pendingSsoPurpose = purpose

        val startUrl = "$origin/api/sso/start?native_challenge=$challenge"
        openExternalUrl(context, startUrl)
    }

    fun handleIncomingUri(uri: Uri) {
        if (uri.scheme == "sytime" && uri.host == "auth") {
            val ticket = uri.getQueryParameter("ticket")
            val error = uri.getQueryParameter("error")
            if (pendingSsoPurpose == SsoPurpose.REVOKE) {
                scope.launch { completeSsoRevoke(ticket, error) }
            } else {
                _ssoEvents.tryEmit(SsoCallbackEvent(ticket = ticket, error = error))
            }
            return
        }
        val route = AppRoute.parse(uri.toString())
        if (route != null) {
            _deepLinks.tryEmit(route)
        }
    }

    suspend fun exchangeSsoTicket(ticket: String, intent: String? = null): JsonValue {
        val verifier = pendingSsoVerifier
            ?: throw ApiError(400, JsonValue.ofStrings(mapOf("error" to "登录会话状态丢失，请重新发起社盟登录")))
        pendingSsoVerifier = null
        val fields = mutableMapOf("ticket" to ticket, "verifier" to verifier)
        if (!intent.isNullOrEmpty()) fields["intent"] = intent
        return api.request(
            "/api/sso/native/exchange",
            method = "POST",
            body = JsonValue.ofStrings(fields),
            authenticated = intent == "revoke",
        )
    }

    private suspend fun completeSsoRevoke(ticket: String?, error: String?) {
        pendingSsoPurpose = SsoPurpose.LOGIN
        if (!error.isNullOrEmpty()) {
            postNotice(error)
            return
        }
        if (ticket.isNullOrEmpty()) {
            postNotice("社盟登录回调无效")
            return
        }
        try {
            exchangeSsoTicket(ticket, intent = "revoke")
            clearSession()
            postNotice("所有设备的本站会话已退出")
        } catch (e: Exception) {
            postNotice(e.message ?: "撤销会话失败，请重试")
        }
    }

    fun openExternalUrl(context: Context, url: String) {
        val uri = runCatching { Uri.parse(url) }.getOrNull() ?: return
        val scheme = uri.scheme?.lowercase()
        if (scheme != "https" && scheme != "http") return
        runCatching {
            CustomTabsIntent.Builder()
                .setShowTitle(true)
                .build()
                .launchUrl(context, uri)
        }.onFailure {
            runCatching {
                context.startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
        }
    }

    private fun startNetworkMonitor() {
        val cm = appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return
        val activeCaps = cm.getNetworkCapabilities(cm.activeNetwork)
        val initialOnline = activeCaps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
        isOffline = !initialOnline
        wasOffline = isOffline

        val request = NetworkRequest.Builder()
            .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            .build()
        runCatching {
            cm.registerNetworkCallback(
                request,
                object : ConnectivityManager.NetworkCallback() {
                    override fun onAvailable(network: Network) {
                        scope.launch {
                            isOffline = false
                            if (wasOffline) {
                                wasOffline = false
                                postNotice("网络已恢复")
                            }
                        }
                    }

                    override fun onLost(network: Network) {
                        scope.launch {
                            val caps = cm.getNetworkCapabilities(cm.activeNetwork)
                            val stillOnline = caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
                            isOffline = !stillOnline
                            if (isOffline) wasOffline = true
                        }
                    }
                },
            )
        }
    }
}

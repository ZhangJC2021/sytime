package cn.szzxai.sytime.android.features.account

import android.os.Build
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Assignment
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.AccountCircle
import androidx.compose.material.icons.rounded.AdminPanelSettings
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Feedback
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.Password
import androidx.compose.material.icons.rounded.PrivacyTip
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material.icons.rounded.WorkspacePremium
import androidx.compose.material3.Badge
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonGroupDefaults
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedCard
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.ToggleButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import cn.szzxai.sytime.android.core.AppRoute
import cn.szzxai.sytime.android.core.AppState
import cn.szzxai.sytime.android.core.AppearanceMode
import cn.szzxai.sytime.android.core.PasswordRules
import cn.szzxai.sytime.android.core.ShopSorting
import cn.szzxai.sytime.android.core.SsoPurpose
import cn.szzxai.sytime.android.core.SytimeLabels
import cn.szzxai.sytime.android.features.community.PublicCollectionsSection
import cn.szzxai.sytime.android.features.community.PublicTitlesSection
import cn.szzxai.sytime.android.ui.components.ApiContent
import cn.szzxai.sytime.android.ui.components.FormFieldKind
import cn.szzxai.sytime.android.ui.components.FormFieldSpec
import cn.szzxai.sytime.android.ui.components.NativeFormDialog
import cn.szzxai.sytime.android.ui.components.NativeFormRequest
import cn.szzxai.sytime.android.ui.components.PersonRow
import cn.szzxai.sytime.android.ui.components.SytimeSubScreenTopBar
import kotlinx.coroutines.launch

@Composable
fun AccountScreen(
    app: AppState,
    onBack: (() -> Unit)? = null,
    onNavigate: (AppRoute) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    LaunchedEffect(app.sessionRevision) {
        app.refreshAccount()
    }

    Scaffold(
        topBar = {
            if (onBack != null) {
                SytimeSubScreenTopBar(title = "我的", onBack = onBack)
            } else {
                TopAppBar(title = { Text("我的") })
            }
        },
    ) { innerPadding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            item("header") {
                ElevatedCard(shape = MaterialTheme.shapes.extraLarge) {
                    if (app.isLoggedIn) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { onNavigate(AppRoute.Profile(null)) }
                                .padding(18.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(modifier = Modifier.weight(1f)) {
                                PersonRow(app = app, user = app.user)
                            }
                            Icon(Icons.Rounded.ChevronRight, contentDescription = "查看个人主页")
                        }
                    } else {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(20.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Icon(
                                Icons.Rounded.AccountCircle,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(48.dp),
                            )
                            Text("留下你的校园足迹", style = MaterialTheme.typography.headlineSmall)
                            Text(
                                "登录后收藏喜欢的小店，参与食堂菜品评价与校园 Wiki 共建。",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Button(onClick = { app.showLogin = true }) { Text("登录") }
                        }
                    }
                }
            }

            if (app.isLoggedIn) {
                item("campus_life") {
                    OutlinedCard(shape = MaterialTheme.shapes.extraLarge) {
                        Column {
                            AccountNavItem(
                                icon = Icons.Rounded.Notifications,
                                title = "消息箱",
                                badgeCount = app.unreadCount,
                                onClick = { onNavigate(AppRoute.Inbox) },
                            )
                            HorizontalDivider()
                            AccountNavItem(
                                icon = Icons.Rounded.Bookmark,
                                title = "我的收藏",
                                onClick = { onNavigate(AppRoute.Collections) },
                            )
                            HorizontalDivider()
                            AccountNavItem(
                                icon = Icons.Rounded.WorkspacePremium,
                                title = "头衔与成就",
                                onClick = { onNavigate(AppRoute.Titles) },
                            )
                            HorizontalDivider()
                            AccountNavItem(
                                icon = Icons.AutoMirrored.Rounded.Assignment,
                                title = "我的申请",
                                onClick = { onNavigate(AppRoute.Submissions()) },
                            )
                            HorizontalDivider()
                            AccountNavItem(
                                icon = Icons.Rounded.Feedback,
                                title = "问题与建议（工单）",
                                onClick = { onNavigate(AppRoute.Tickets) },
                            )
                        }
                    }
                }

                if (app.isStaff) {
                    item("admin") {
                        ElevatedCard(shape = MaterialTheme.shapes.extraLarge) {
                            AccountNavItem(
                                icon = Icons.Rounded.AdminPanelSettings,
                                title = "审核与运营",
                                supporting = "管理后台、统一审核队列与工单处理",
                                onClick = { onNavigate(AppRoute.Admin) },
                            )
                        }
                    }
                }
            }

            item("general") {
                OutlinedCard(shape = MaterialTheme.shapes.extraLarge) {
                    Column {
                        AccountNavItem(
                            icon = Icons.Rounded.Settings,
                            title = "设置",
                            supporting = "主题外观、浏览偏好、账号安全与服务器",
                            onClick = { onNavigate(AppRoute.Settings) },
                        )
                        HorizontalDivider()
                        AccountNavItem(
                            icon = Icons.Rounded.Info,
                            title = "关于拾光酥糕",
                            onClick = { onNavigate(AppRoute.About) },
                        )
                    }
                }
            }

            if (app.isLoggedIn) {
                item("logout") {
                    OutlinedButton(
                        onClick = { scope.launch { app.logout(context) } },
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Icon(Icons.AutoMirrored.Rounded.Logout, contentDescription = null, tint = MaterialTheme.colorScheme.error)
                        Spacer(Modifier.size(8.dp))
                        Text("退出当前设备", color = MaterialTheme.colorScheme.error)
                    }
                }
            }
        }
    }
}

@Composable
private fun AccountNavItem(
    icon: ImageVector,
    title: String,
    supporting: String? = null,
    badgeCount: Int = 0,
    onClick: () -> Unit,
) {
    ListItem(
        headlineContent = { Text(title) },
        supportingContent = supporting?.let { { Text(it) } },
        leadingContent = { Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.primary) },
        trailingContent = {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (badgeCount > 0) {
                    Badge { Text(if (badgeCount > 99) "99+" else badgeCount.toString()) }
                }
                Icon(Icons.Rounded.ChevronRight, contentDescription = null)
            }
        },
        modifier = Modifier.clickable(onClick = onClick),
    )
}

@Composable
fun ProfileScreen(
    app: AppState,
    userId: Int?,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    val isOwn = userId == null || (app.isLoggedIn && userId == app.user["id"].int)
    var formRequest by remember { mutableStateOf<NativeFormRequest?>(null) }
    var revision by remember { mutableIntStateOf(0) }
    val scope = rememberCoroutineScope()

    Scaffold(
        topBar = { SytimeSubScreenTopBar(title = if (isOwn) "个人主页" else "同学主页", onBack = onBack) },
    ) { innerPadding ->
        Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
            val path = if (isOwn) "/api/user/profile" else "/api/users/$userId/profile"
            ApiContent(app = app, path = path, authenticated = isOwn, refreshKey = revision) { data, _ ->
                val user = data["user"]
                val isSso = user["auth_source"].string == "sso"
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    item("person") {
                        ElevatedCard(shape = MaterialTheme.shapes.extraLarge) {
                            Column(
                                modifier = Modifier.fillMaxWidth().padding(20.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                PersonRow(app = app, user = user)
                                Text(
                                    text = user.text("signature", "还没有留下个性签名"),
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }

                    item("public_info") {
                        OutlinedCard(shape = MaterialTheme.shapes.large) {
                            Column {
                                if (isSso) {
                                    ListItem(
                                        headlineContent = { Text("姓名（社盟同步）") },
                                        trailingContent = { Text(user["nickname"].string) },
                                    )
                                } else {
                                    ListItem(
                                        headlineContent = { Text("用户名") },
                                        trailingContent = { Text(user["username"].string) },
                                    )
                                    ListItem(
                                        headlineContent = { Text("昵称") },
                                        trailingContent = { Text(user.text("nickname", "未设置")) },
                                    )
                                }
                                HorizontalDivider()
                                ListItem(
                                    headlineContent = { Text("展示 ID") },
                                    trailingContent = { Text(user["display_id"].string) },
                                )
                            }
                        }
                    }

                    if (isOwn) {
                        item("edit_profile") {
                            OutlinedCard(shape = MaterialTheme.shapes.large) {
                                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                    Text("修改资料 · 审核通过后公开", style = MaterialTheme.typography.titleMedium)
                                    val editable = listOf(
                                        Triple("nickname", "昵称", 20),
                                        Triple("signature", "个性签名", 200),
                                        Triple("display_id", "展示 ID", 24),
                                    ).filter { it.first != "nickname" || !isSso }
                                    editable.forEach { (key, label, max) ->
                                        FilledTonalButton(
                                            onClick = {
                                                formRequest = NativeFormRequest(
                                                    title = "修改$label",
                                                    path = "/api/user/$key",
                                                    method = "PUT",
                                                    fields = listOf(
                                                        FormFieldSpec(
                                                            id = key,
                                                            title = label,
                                                            kind = if (key == "signature") FormFieldKind.Multiline else FormFieldKind.Text,
                                                            required = key != "signature",
                                                            maxLength = max,
                                                            help = if (key == "display_id") "3–24 位字母、数字或下划线" else null,
                                                        ),
                                                    ),
                                                    initial = mapOf(key to user[key].string),
                                                    successMessage = "资料已提交审核，公开资料在通过前保持不变",
                                                )
                                            },
                                            modifier = Modifier.fillMaxWidth(),
                                        ) { Text("修改$label") }
                                    }
                                    FilledTonalButton(
                                        onClick = {
                                            formRequest = NativeFormRequest(
                                                title = "更换头像",
                                                path = "/api/user/avatar",
                                                method = "POST",
                                                photoField = "avatar",
                                                multipart = true,
                                                explanation = "头像会在本地压缩后提交审核，通过前保持原头像。",
                                                successMessage = "头像已提交审核",
                                            )
                                        },
                                        modifier = Modifier.fillMaxWidth(),
                                    ) { Text("更换头像") }
                                }
                            }
                        }
                        item("links") {
                            OutlinedCard(shape = MaterialTheme.shapes.large) {
                                Column {
                                    AccountNavItem(Icons.Rounded.Bookmark, "我的收藏夹", onClick = { onNavigate(AppRoute.Collections) })
                                    HorizontalDivider()
                                    AccountNavItem(Icons.Rounded.WorkspacePremium, "头衔与成就", onClick = { onNavigate(AppRoute.Titles) })
                                    HorizontalDivider()
                                    AccountNavItem(Icons.AutoMirrored.Rounded.Assignment, "我的申请", onClick = { onNavigate(AppRoute.Submissions()) })
                                }
                            }
                        }
                    } else {
                        item("other_collections") {
                            PublicCollectionsSection(app = app, userId = userId, onNavigate = onNavigate)
                        }
                        item("other_titles") {
                            PublicTitlesSection(app = app, userId = userId)
                        }
                    }
                }
            }
        }
    }

    formRequest?.let { req ->
        NativeFormDialog(
            app = app,
            request = req,
            onDismiss = { formRequest = null },
            onSaved = {
                formRequest = null
                revision++
                scope.launch { app.refreshAccount() }
            },
        )
    }
}

@Composable
fun SettingsScreen(
    app: AppState,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var formRequest by remember { mutableStateOf<NativeFormRequest?>(null) }

    Scaffold(topBar = { SytimeSubScreenTopBar(title = "设置", onBack = onBack) }) { innerPadding ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(innerPadding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            item("appearance") {
                ElevatedCard(shape = MaterialTheme.shapes.extraLarge) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        Text("外观主题", style = MaterialTheme.typography.titleMedium)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween),
                        ) {
                            AppearanceMode.entries.forEachIndexed { idx, mode ->
                                ToggleButton(
                                    checked = app.appearance == mode,
                                    onCheckedChange = { app.setAppearanceMode(mode) },
                                    shapes = when (idx) {
                                        0 -> ButtonGroupDefaults.connectedLeadingButtonShapes()
                                        AppearanceMode.entries.lastIndex -> ButtonGroupDefaults.connectedTrailingButtonShapes()
                                        else -> ButtonGroupDefaults.connectedMiddleButtonShapes()
                                    },
                                    modifier = Modifier
                                        .weight(1f)
                                        .semantics { role = Role.RadioButton },
                                ) {
                                    Text(mode.label)
                                }
                            }
                        }
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("跟随系统动态配色（Material You）", style = MaterialTheme.typography.bodyLarge)
                                    Text(
                                        "关闭时使用「拾光酥糕」专属苏中青翠色调",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                Switch(
                                    checked = app.useDynamicColor,
                                    onCheckedChange = { app.setDynamicColorEnabled(it) },
                                )
                            }
                        }
                    }
                }
            }

            if (app.isLoggedIn) {
                item("preferences") {
                    OutlinedCard(shape = MaterialTheme.shapes.extraLarge) {
                        Column {
                            AccountNavItem(
                                icon = Icons.Rounded.Tune,
                                title = "首页、食谱与必吃榜偏好",
                                supporting = "同步保存到账号，跨端生效",
                                onClick = {
                                    val u = app.user
                                    val (normSort, normOrder) = ShopSorting.normalized(
                                        u.text("shop_default_sort", "campus"),
                                        u["shop_default_order"].string,
                                    )
                                    val fields = listOf(
                                        FormFieldSpec(
                                            "default_page",
                                            "默认打开页面",
                                            FormFieldKind.Choice(
                                                listOf(
                                                    "index.html" to "拾光首页",
                                                    "map.html" to "校园地图",
                                                    "recipe.html" to "菜品与食谱",
                                                ),
                                            ),
                                        ),
                                        FormFieldSpec(
                                            "recipe_default_view",
                                            "食谱默认视图",
                                            FormFieldKind.Choice(
                                                listOf(
                                                    "daily" to "今日与明日",
                                                    "weekly" to "每周食谱",
                                                    "all" to "全部菜品",
                                                    "reviews" to "大家的评价",
                                                ),
                                            ),
                                        ),
                                        FormFieldSpec(
                                            "shop_default_sort",
                                            "必吃榜默认排序方式",
                                            FormFieldKind.Choice(
                                                ShopSorting.methods.map { it to (SytimeLabels.shopSorts[it] ?: it) },
                                            ),
                                            onChange = { map, newSort ->
                                                map["shop_default_order"] = ShopSorting.defaultOrder(newSort)
                                            },
                                        ),
                                        FormFieldSpec(
                                            "shop_default_order",
                                            "必吃榜默认排序顺序",
                                            FormFieldKind.Choice(listOf("asc" to "从低到高", "desc" to "从高到低")),
                                            visibleWhen = { ShopSorting.hasOrder(it["shop_default_sort"] ?: "campus") },
                                        ),
                                        FormFieldSpec("shop_default_type", "默认店铺类型（留空表示全部）", required = false),
                                        FormFieldSpec(
                                            "shop_layout_mode",
                                            "店铺详情布局模式",
                                            FormFieldKind.Choice(listOf("auto" to "自动适配", "manual" to "手动选择")),
                                        ),
                                        FormFieldSpec(
                                            "shop_layout",
                                            "手动布局方向",
                                            FormFieldKind.Choice(listOf("stacked" to "纵向", "split" to "双栏")),
                                        ),
                                        FormFieldSpec("collection_default_public", "新建收藏夹默认公开", FormFieldKind.Toggle, required = false),
                                        FormFieldSpec("show_role", "公开显示身份标签", FormFieldKind.Toggle, required = false),
                                    )
                                    val initial = mapOf(
                                        "default_page" to u.text("default_page", "index.html"),
                                        "recipe_default_view" to u.text("recipe_default_view", "daily"),
                                        "shop_default_sort" to normSort,
                                        "shop_default_order" to normOrder,
                                        "shop_default_type" to u["shop_default_type"].string,
                                        "shop_layout_mode" to u.text("shop_layout_mode", "auto"),
                                        "shop_layout" to u.text("shop_layout", "stacked"),
                                        "collection_default_public" to if (u["collection_default_public"].flag) "1" else "0",
                                        "show_role" to if (u["show_role"].isNull || u["show_role"].flag) "1" else "0",
                                    )
                                    formRequest = NativeFormRequest(
                                        title = "浏览偏好",
                                        path = "/api/user/settings",
                                        method = "PUT",
                                        fields = fields,
                                        initial = initial,
                                        explanation = "偏好保存在你的账号中。普通用户仅可使用私密收藏夹；已有收藏夹不随默认公开设置改变。",
                                    )
                                },
                            )
                            HorizontalDivider()
                            AccountNavItem(
                                icon = Icons.Rounded.Bookmark,
                                title = "管理默认收藏夹",
                                onClick = { onNavigate(AppRoute.Collections) },
                            )
                        }
                    }
                }

                item("security") {
                    OutlinedCard(shape = MaterialTheme.shapes.extraLarge) {
                        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("账号安全", style = MaterialTheme.typography.titleMedium)
                            if (app.user["auth_source"].string != "sso") {
                                FilledTonalButton(
                                    onClick = {
                                        formRequest = NativeFormRequest(
                                            title = "修改密码",
                                            path = "/api/user/password",
                                            method = "PUT",
                                            fields = listOf(
                                                FormFieldSpec("oldPassword", "旧密码", FormFieldKind.Password),
                                                FormFieldSpec("newPassword", "新密码", FormFieldKind.Password),
                                                FormFieldSpec("confirmPassword", "确认新密码", FormFieldKind.Password),
                                            ),
                                            explanation = PasswordRules.EXPLANATION,
                                            successMessage = "密码已修改，所有设备已退出，请重新登录",
                                            confirmation = "修改密码会结束所有设备上的登录。确认继续？",
                                        )
                                    },
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Icon(Icons.Rounded.Password, contentDescription = null)
                                    Spacer(Modifier.size(8.dp))
                                    Text("修改密码")
                                }
                                OutlinedButton(
                                    onClick = {
                                        formRequest = NativeFormRequest(
                                            title = "撤销全部设备会话",
                                            path = "/api/user/sessions/revoke",
                                            fields = listOf(FormFieldSpec("password", "当前密码", FormFieldKind.Password)),
                                            successMessage = "所有设备已退出登录",
                                            confirmation = "将结束包括当前设备在内的全部会话。确认继续？",
                                        )
                                    },
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Text("撤销所有设备会话", color = MaterialTheme.colorScheme.error)
                                }
                            } else {
                                Text(
                                    "姓名与账号密码由苏州中学社盟统一管理。",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                OutlinedButton(
                                    onClick = { app.startSsoFlow(context, SsoPurpose.REVOKE) },
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Text("重新验证并撤销所有设备会话", color = MaterialTheme.colorScheme.error)
                                }
                            }
                        }
                    }
                }
            }

            item("connection_and_privacy") {
                OutlinedCard(shape = MaterialTheme.shapes.extraLarge) {
                    Column {
                        AccountNavItem(
                            icon = Icons.Rounded.Language,
                            title = "服务器地址",
                            supporting = app.origin,
                            onClick = { app.showConnection = true },
                        )
                        HorizontalDivider()
                        AccountNavItem(
                            icon = Icons.Rounded.PrivacyTip,
                            title = "隐私说明",
                            onClick = { onNavigate(AppRoute.PrivacyInfo) },
                        )
                    }
                }
            }
        }
    }

    formRequest?.let { req ->
        NativeFormDialog(
            app = app,
            request = req,
            onDismiss = { formRequest = null },
            onSaved = {
                formRequest = null
                scope.launch { app.refreshAccount() }
            },
        )
    }
}

@Composable
fun PrivacyInfoScreen(
    app: AppState,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    val context = LocalContext.current
    Scaffold(topBar = { SytimeSubScreenTopBar(title = "隐私说明", onBack = onBack) }) { innerPadding ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(innerPadding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                OutlinedCard(shape = MaterialTheme.shapes.large) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("账号与内容", style = MaterialTheme.typography.titleMedium)
                        Text(
                            "登录凭证使用 Android Keystore 加密保存在本机并按站点地址隔离。社盟登录会将唯一身份标识、真实姓名以及新生号、班级同步至拾光酥糕。",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                }
            }
            item {
                OutlinedCard(shape = MaterialTheme.shapes.large) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("公开范围与设备权限", style = MaterialTheme.typography.titleMedium)
                        Text(
                            "地图、食谱、店铺和已审核内容对外公开。头像、评价图片和资料变更在审核通过后公开。图片上传使用系统照片选择器，仅访问你选择的单张照片。",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                }
            }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    FilledTonalButton(onClick = { app.openExternalUrl(context, "${app.origin}/terms.html") }) {
                        Text("用户协议")
                    }
                    FilledTonalButton(onClick = { app.openExternalUrl(context, "${app.origin}/privacy.html") }) {
                        Text("完整隐私政策")
                    }
                    if (app.isLoggedIn) {
                        OutlinedButton(onClick = { onNavigate(AppRoute.Tickets) }) { Text("联系团队") }
                    }
                }
            }
        }
    }
}

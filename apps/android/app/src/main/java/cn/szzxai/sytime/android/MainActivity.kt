package cn.szzxai.sytime.android

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.MenuBook
import androidx.compose.material.icons.automirrored.rounded.MenuBook
import androidx.compose.material.icons.outlined.Map
import androidx.compose.material.icons.outlined.Restaurant
import androidx.compose.material.icons.outlined.Storefront
import androidx.compose.material.icons.outlined.WbSunny
import androidx.compose.material.icons.rounded.AccountCircle
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.Restaurant
import androidx.compose.material.icons.rounded.Storefront
import androidx.compose.material.icons.rounded.WbSunny
import androidx.compose.material.icons.rounded.WifiOff
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteScaffold
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import cn.szzxai.sytime.android.core.AppRoute
import cn.szzxai.sytime.android.core.AppState
import cn.szzxai.sytime.android.features.account.AccountScreen
import cn.szzxai.sytime.android.features.account.ConnectionDialog
import cn.szzxai.sytime.android.features.account.LoginDialog
import cn.szzxai.sytime.android.features.account.PrivacyInfoScreen
import cn.szzxai.sytime.android.features.account.ProfileScreen
import cn.szzxai.sytime.android.features.account.SettingsScreen
import cn.szzxai.sytime.android.features.admin.AdminAuditScreen
import cn.szzxai.sytime.android.features.admin.AdminContentScreen
import cn.szzxai.sytime.android.features.admin.AdminDashboardScreen
import cn.szzxai.sytime.android.features.admin.AdminOverviewScreen
import cn.szzxai.sytime.android.features.admin.AdminReviewDetailScreen
import cn.szzxai.sytime.android.features.admin.AdminReviewsScreen
import cn.szzxai.sytime.android.features.admin.AdminTicketsScreen
import cn.szzxai.sytime.android.features.admin.AdminTitlesScreen
import cn.szzxai.sytime.android.features.admin.AdminUserDetailScreen
import cn.szzxai.sytime.android.features.admin.AdminUserTitlesScreen
import cn.szzxai.sytime.android.features.admin.AdminUsersScreen
import cn.szzxai.sytime.android.features.campus.CampusScreen
import cn.szzxai.sytime.android.features.community.CollectionDetailScreen
import cn.szzxai.sytime.android.features.community.CollectionsScreen
import cn.szzxai.sytime.android.features.community.InboxScreen
import cn.szzxai.sytime.android.features.community.SubmissionsScreen
import cn.szzxai.sytime.android.features.community.TicketDetailScreen
import cn.szzxai.sytime.android.features.community.TicketsScreen
import cn.szzxai.sytime.android.features.community.TitlesScreen
import cn.szzxai.sytime.android.features.food.DishDetailScreen
import cn.szzxai.sytime.android.features.food.FoodScreen
import cn.szzxai.sytime.android.features.home.AboutScreen
import cn.szzxai.sytime.android.features.home.AnnouncementsScreen
import cn.szzxai.sytime.android.features.home.HomeScreen
import cn.szzxai.sytime.android.features.shops.ShopDetailScreen
import cn.szzxai.sytime.android.features.shops.ShopRecommendScreen
import cn.szzxai.sytime.android.features.shops.ShopsScreen
import cn.szzxai.sytime.android.features.wiki.WikiEditorScreen
import cn.szzxai.sytime.android.features.wiki.WikiEntryManagementScreen
import cn.szzxai.sytime.android.features.wiki.WikiEntryScreen
import cn.szzxai.sytime.android.features.wiki.WikiFolderManagementScreen
import cn.szzxai.sytime.android.features.wiki.WikiHistoryScreen
import cn.szzxai.sytime.android.features.wiki.WikiRevisionScreen
import cn.szzxai.sytime.android.features.wiki.WikiScreen
import cn.szzxai.sytime.android.ui.components.SytimeEmptyState
import cn.szzxai.sytime.android.ui.components.SytimeSubScreenTopBar
import cn.szzxai.sytime.android.ui.theme.SytimeTheme
import kotlinx.coroutines.delay

enum class MainTab(
    val title: String,
    val icon: ImageVector,
    val selectedIcon: ImageVector,
) {
    HOME("拾光", Icons.Outlined.WbSunny, Icons.Rounded.WbSunny),
    CAMPUS("校园", Icons.Outlined.Map, Icons.Rounded.Map),
    FOOD("食谱", Icons.Outlined.Restaurant, Icons.Rounded.Restaurant),
    SHOPS("周边", Icons.Outlined.Storefront, Icons.Rounded.Storefront),
    WIKI("Wiki", Icons.AutoMirrored.Outlined.MenuBook, Icons.AutoMirrored.Rounded.MenuBook),
}

class MainActivity : ComponentActivity() {
    private lateinit var appState: AppState

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        appState = (application as SytimeApplication).appState
        handleIntent(intent)

        setContent {
            SytimeTheme(
                appearance = appState.appearance,
                useDynamicColor = appState.useDynamicColor,
            ) {
                SytimeRootApp(app = appState)
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIntent(intent)
    }

    private fun handleIntent(intent: Intent?) {
        if (intent == null) return
        val serverOverride = intent.getStringExtra("server_url")
        if (!serverOverride.isNullOrBlank()) {
            appState.applyDebugServerOverride(serverOverride)
        }
        intent.data?.let { uri ->
            appState.handleIncomingUri(uri)
        }
    }
}

@Composable
fun SytimeRootApp(app: AppState) {
    var selectedTab by rememberSaveable { mutableStateOf(MainTab.HOME) }
    var initialPrefApplied by rememberSaveable { mutableStateOf(false) }
    val backStack = remember { mutableStateListOf<AppRoute>() }
    val snackbarHostState = remember { SnackbarHostState() }

    fun pushRoute(route: AppRoute) {
        backStack.add(route)
    }

    fun popRoute() {
        if (backStack.isNotEmpty()) {
            backStack.removeAt(backStack.lastIndex)
        }
    }

    BackHandler(enabled = backStack.isNotEmpty()) {
        popRoute()
    }

    LaunchedEffect(Unit) {
        app.notices.collect { message ->
            snackbarHostState.showSnackbar(message)
        }
    }

    LaunchedEffect(Unit) {
        app.deepLinks.collect { route ->
            pushRoute(route)
        }
    }

    LaunchedEffect(app.sessionRevision) {
        app.refreshAccount()
        if (!initialPrefApplied && app.isLoggedIn && !app.user.isNull) {
            initialPrefApplied = true
            when (app.user["default_page"].string) {
                "/map", "map.html" -> selectedTab = MainTab.CAMPUS
                "/recipe", "recipe.html" -> selectedTab = MainTab.FOOD
                "/wiki", "wiki.html" -> selectedTab = MainTab.WIKI
            }
        }
    }

    // Periodic 60s unread count & account sync
    LaunchedEffect(Unit) {
        while (true) {
            delay(60_000L)
            app.refreshAccount()
        }
    }

    Surface(
        color = MaterialTheme.colorScheme.background,
        modifier = Modifier.fillMaxSize(),
    ) {
        Box(modifier = Modifier.fillMaxSize()) {
            Column(modifier = Modifier.fillMaxSize()) {
                AnimatedVisibility(visible = app.isOffline) {
                    Surface(
                        color = MaterialTheme.colorScheme.errorContainer,
                        contentColor = MaterialTheme.colorScheme.onErrorContainer,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier
                                .statusBarsPadding()
                                .padding(horizontal = 16.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Icon(Icons.Rounded.WifiOff, contentDescription = null, modifier = Modifier.size(16.dp))
                            Text("网络已断开，部分功能暂不可用", style = MaterialTheme.typography.labelMedium)
                        }
                    }
                }

                Box(modifier = Modifier.weight(1f)) {
                    val activeRoute = backStack.lastOrNull()
                    if (activeRoute != null) {
                        AppRouteHost(
                            app = app,
                            route = activeRoute,
                            onBack = ::popRoute,
                            onNavigate = ::pushRoute,
                        )
                    } else {
                        NavigationSuiteScaffold(
                            navigationSuiteItems = {
                                MainTab.entries.forEach { tab ->
                                    val selected = selectedTab == tab
                                    item(
                                        icon = {
                                            Icon(
                                                if (selected) tab.selectedIcon else tab.icon,
                                                contentDescription = tab.title,
                                            )
                                        },
                                        label = { Text(tab.title) },
                                        selected = selected,
                                        onClick = { selectedTab = tab },
                                    )
                                }
                            },
                        ) {
                            when (selectedTab) {
                                MainTab.HOME -> HomeScreen(
                                    app = app,
                                    onSelectTab = { selectedTab = it },
                                    onNavigate = ::pushRoute,
                                )
                                MainTab.CAMPUS -> CampusScreen(app = app, onNavigate = ::pushRoute)
                                MainTab.FOOD -> FoodScreen(app = app, onNavigate = ::pushRoute)
                                MainTab.SHOPS -> ShopsScreen(app = app, onNavigate = ::pushRoute)
                                MainTab.WIKI -> WikiScreen(app = app, onBack = null, onNavigate = ::pushRoute)
                            }
                        }
                    }
                }
            }

            SnackbarHost(
                hostState = snackbarHostState,
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = 84.dp, start = 16.dp, end = 16.dp),
            )
        }
    }

    if (app.showLogin) {
        LoginDialog(app = app, onDismiss = { app.showLogin = false })
    }
    if (app.showConnection) {
        ConnectionDialog(app = app, onDismiss = { app.showConnection = false })
    }
}

@Composable
private fun AppRouteHost(
    app: AppState,
    route: AppRoute,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    when (route) {
        is AppRoute.Wiki -> WikiScreen(app = app, initialQuery = route.query, onBack = onBack, onNavigate = onNavigate)
        is AppRoute.WikiEntry -> WikiEntryScreen(app = app, entryId = route.id, onBack = onBack, onNavigate = onNavigate)
        is AppRoute.WikiEditor -> ProtectedRoute(app, "编辑词条", onBack) {
            WikiEditorScreen(app = app, entryId = route.entryId, onBack = onBack, onNavigate = onNavigate)
        }
        is AppRoute.WikiHistory -> WikiHistoryScreen(
            app = app,
            entryId = route.entryId,
            currentRevisionId = route.currentRevisionId,
            onBack = onBack,
            onNavigate = onNavigate,
        )
        is AppRoute.WikiRevision -> WikiRevisionScreen(
            app = app,
            entryId = route.entryId,
            revisionId = route.revisionId,
            previousId = route.previousId,
            currentRevisionId = route.currentRevisionId,
            onBack = onBack,
            onNavigate = onNavigate,
        )
        is AppRoute.WikiEntryManage -> StaffRoute(app, "管理词条", onBack) {
            WikiEntryManagementScreen(app = app, entryId = route.entryId, onBack = onBack)
        }
        AppRoute.WikiFolderManage -> StaffRoute(app, "Wiki 目录管理", onBack) {
            WikiFolderManagementScreen(app = app, onBack = onBack)
        }

        is AppRoute.Dish -> DishDetailScreen(app = app, dishId = route.id, onBack = onBack, onNavigate = onNavigate)
        is AppRoute.Shop -> ShopDetailScreen(app = app, shopId = route.id, onBack = onBack, onNavigate = onNavigate)
        AppRoute.ShopRecommend -> ProtectedRoute(app, "推荐新店铺", onBack) {
            ShopRecommendScreen(app = app, onBack = onBack, onNavigate = onNavigate)
        }

        is AppRoute.Profile -> ProfileScreen(app = app, userId = route.userId, onBack = onBack, onNavigate = onNavigate)
        AppRoute.Account -> AccountScreen(app = app, onBack = onBack, onNavigate = onNavigate)
        AppRoute.Announcements -> AnnouncementsScreen(app = app, onBack = onBack)
        AppRoute.About -> AboutScreen(app = app, onBack = onBack, onNavigate = onNavigate)
        AppRoute.Settings -> SettingsScreen(app = app, onBack = onBack, onNavigate = onNavigate)
        AppRoute.PrivacyInfo -> PrivacyInfoScreen(app = app, onBack = onBack, onNavigate = onNavigate)

        AppRoute.Inbox -> ProtectedRoute(app, "消息箱", onBack) {
            InboxScreen(app = app, onBack = onBack, onNavigate = onNavigate)
        }
        AppRoute.Collections -> ProtectedRoute(app, "我的收藏", onBack) {
            CollectionsScreen(app = app, onBack = onBack, onNavigate = onNavigate)
        }
        is AppRoute.CollectionDetail -> CollectionDetailScreen(
            app = app,
            collectionId = route.id,
            own = route.own,
            onBack = onBack,
            onNavigate = onNavigate,
        )
        is AppRoute.Submissions -> ProtectedRoute(app, "我的申请", onBack) {
            SubmissionsScreen(app = app, focusedId = route.focusedId, onBack = onBack, onNavigate = onNavigate)
        }
        AppRoute.Titles -> ProtectedRoute(app, "头衔与成就", onBack) {
            TitlesScreen(app = app, onBack = onBack)
        }
        AppRoute.Tickets -> ProtectedRoute(app, "问题与建议", onBack) {
            TicketsScreen(app = app, onBack = onBack, onNavigate = onNavigate)
        }
        is AppRoute.TicketDetail -> ProtectedRoute(app, "工单详情", onBack) {
            TicketDetailScreen(app = app, ticketId = route.id, onBack = onBack, onNavigate = onNavigate)
        }

        AppRoute.Admin -> StaffRoute(app, "审核与运营", onBack) {
            AdminDashboardScreen(app = app, onBack = onBack, onNavigate = onNavigate)
        }
        AppRoute.AdminOverview -> StaffRoute(app, "工作概览", onBack) {
            AdminOverviewScreen(app = app, onBack = onBack, onNavigate = onNavigate)
        }
        is AppRoute.AdminReviews -> StaffRoute(app, "审核中心", onBack) {
            AdminReviewsScreen(app = app, initialKind = route.initialKind, onBack = onBack, onNavigate = onNavigate)
        }
        is AppRoute.AdminReviewDetail -> StaffRoute(app, "审核详情", onBack) {
            AdminReviewDetailScreen(
                app = app,
                requestId = route.id,
                siblingIds = route.siblingIds,
                onBack = onBack,
                onNavigate = onNavigate,
            )
        }
        AppRoute.AdminUsers -> StaffRoute(app, "用户管理", onBack) {
            AdminUsersScreen(app = app, onBack = onBack, onNavigate = onNavigate)
        }
        is AppRoute.AdminUserDetail -> StaffRoute(app, "账号详情", onBack) {
            AdminUserDetailScreen(app = app, userId = route.userId, onBack = onBack, onNavigate = onNavigate)
        }
        is AppRoute.AdminUserTitles -> StaffRoute(app, "账号头衔", onBack) {
            AdminUserTitlesScreen(app = app, userId = route.userId, onBack = onBack)
        }
        AppRoute.AdminTickets -> StaffRoute(app, "工单处理", onBack) {
            AdminTicketsScreen(app = app, onBack = onBack, onNavigate = onNavigate)
        }
        AppRoute.AdminContent -> StaffRoute(app, "站点内容", onBack) {
            AdminContentScreen(app = app, onBack = onBack)
        }
        AppRoute.AdminTitles -> StaffRoute(app, "头衔管理", onBack) {
            AdminTitlesScreen(app = app, onBack = onBack)
        }
        AppRoute.AdminAudit -> StaffRoute(app, "操作记录", onBack) {
            if (app.isOperator) {
                AdminAuditScreen(app = app, onBack = onBack)
            } else {
                Scaffold(topBar = { SytimeSubScreenTopBar(title = "操作记录", onBack = onBack) }) { p ->
                    SytimeEmptyState(
                        title = "无权访问",
                        description = "操作记录仅对运营者开放。",
                        icon = Icons.Rounded.Lock,
                        modifier = Modifier.fillMaxSize().padding(p),
                    )
                }
            }
        }
    }
}

@Composable
private fun ProtectedRoute(
    app: AppState,
    title: String,
    onBack: () -> Unit,
    content: @Composable () -> Unit,
) {
    if (app.isLoggedIn) {
        content()
    } else {
        Scaffold(topBar = { SytimeSubScreenTopBar(title = title, onBack = onBack) }) { innerPadding ->
            Box(
                modifier = Modifier.fillMaxSize().padding(innerPadding),
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    modifier = Modifier.padding(24.dp),
                ) {
                    SytimeEmptyState(
                        title = "登录后继续",
                        description = "登录以管理账号、收藏、申请、工单与消息。",
                        icon = Icons.Rounded.AccountCircle,
                    )
                    Button(onClick = { app.showLogin = true }) { Text("登录") }
                }
            }
        }
    }
}

@Composable
private fun StaffRoute(
    app: AppState,
    title: String,
    onBack: () -> Unit,
    content: @Composable () -> Unit,
) {
    ProtectedRoute(app, title, onBack) {
        if (app.isStaff) {
            content()
        } else {
            Scaffold(topBar = { SytimeSubScreenTopBar(title = title, onBack = onBack) }) { innerPadding ->
                SytimeEmptyState(
                    title = "无权访问",
                    description = "管理功能仅对管理员与运营者开放。",
                    icon = Icons.Rounded.Lock,
                    modifier = Modifier.fillMaxSize().padding(innerPadding),
                )
            }
        }
    }
}

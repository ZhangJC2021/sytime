package cn.szzxai.sytime.android.features.home

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.automirrored.rounded.MenuBook
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.automirrored.rounded.TrendingUp
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Campaign
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Code
import androidx.compose.material.icons.rounded.Eco
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Feedback
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.Lightbulb
import androidx.compose.material.icons.rounded.Restaurant
import androidx.compose.material.icons.rounded.Storefront
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material.icons.rounded.VolunteerActivism
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonGroupDefaults
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LargeTopAppBar
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedCard
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.ToggleButton
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import cn.szzxai.sytime.android.BuildConfig
import cn.szzxai.sytime.android.MainTab
import cn.szzxai.sytime.android.R
import cn.szzxai.sytime.android.core.AppRoute
import cn.szzxai.sytime.android.core.AppState
import cn.szzxai.sytime.android.core.JsonValue
import cn.szzxai.sytime.android.core.SytimeDate
import cn.szzxai.sytime.android.ui.components.ApiContent
import cn.szzxai.sytime.android.ui.components.InboxActionButton
import cn.szzxai.sytime.android.ui.components.SytimeEmptyState
import cn.szzxai.sytime.android.ui.components.SytimeSubScreenTopBar

@Composable
fun HomeScreen(
    app: AppState,
    onSelectTab: (MainTab) -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    val scrollBehavior = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()
    var expandedContributeIndex by remember { mutableStateOf(-1) }

    Scaffold(
        modifier = Modifier.nestedScroll(scrollBehavior.nestedScrollConnection),
        topBar = {
            LargeTopAppBar(
                title = { Text("拾光酥糕") },
                actions = { InboxActionButton(app = app, onNavigate = onNavigate) },
                scrollBehavior = scrollBehavior,
            )
        },
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
            contentAlignment = Alignment.TopCenter,
        ) {
            LazyColumn(
                modifier = Modifier
                    .widthIn(max = 960.dp)
                    .fillMaxSize(),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(18.dp),
            ) {
                item("banner") {
                    SiteBannerCard(app = app)
                }

                item("hero") {
                    HomeHeroCard(onExploreCampus = { onSelectTab(MainTab.CAMPUS) })
                }

                item("shortcuts") {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            HomeShortcutCard(
                                title = "下一餐吃什么",
                                subtitle = "今日与明日的食堂供应",
                                icon = Icons.Rounded.Restaurant,
                                containerColor = MaterialTheme.colorScheme.tertiaryContainer,
                                contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                                onClick = { onSelectTab(MainTab.FOOD) },
                                modifier = Modifier.weight(1f),
                            )
                            HomeShortcutCard(
                                title = "三元坊必吃榜",
                                subtitle = "同学们推荐的周边小店",
                                icon = Icons.Rounded.Storefront,
                                containerColor = MaterialTheme.colorScheme.primaryContainer,
                                contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                                onClick = { onSelectTab(MainTab.SHOPS) },
                                modifier = Modifier.weight(1f),
                            )
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            HomeShortcutCard(
                                title = "校园 Wiki",
                                subtitle = "由同学共写的校园百科",
                                icon = Icons.AutoMirrored.Rounded.MenuBook,
                                containerColor = MaterialTheme.colorScheme.secondaryContainer,
                                contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
                                onClick = { onSelectTab(MainTab.WIKI) },
                                modifier = Modifier.weight(1f),
                            )
                            HomeShortcutCard(
                                title = "更新公告",
                                subtitle = "平台变化与校园动态",
                                icon = Icons.Rounded.Campaign,
                                containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
                                contentColor = MaterialTheme.colorScheme.onSurface,
                                onClick = { onNavigate(AppRoute.Announcements) },
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }

                item("about") {
                    ElevatedCard(
                        shape = MaterialTheme.shapes.extraLarge,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(20.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Text("关于我们", style = MaterialTheme.typography.titleLarge)
                            Text(
                                text = "「拾光酥糕」是由苏中学子自主构建的校园数字指南。从每日三餐到校园角落，让每一份信息都触手可及。",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            FilledTonalButton(onClick = { onNavigate(AppRoute.About) }) {
                                Text("了解更多")
                                Spacer(Modifier.width(6.dp))
                                Icon(
                                    Icons.AutoMirrored.Rounded.ArrowForward,
                                    contentDescription = null,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                        }
                    }
                }

                item("dev_team") {
                    OutlinedCard(
                        shape = MaterialTheme.shapes.extraLarge,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(20.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Text("开发团队", style = MaterialTheme.typography.titleLarge)
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Surface(
                                    color = MaterialTheme.colorScheme.primaryContainer,
                                    shape = CircleShape,
                                    modifier = Modifier.size(38.dp),
                                ) {
                                    Box(contentAlignment = Alignment.Center) {
                                        Icon(
                                            Icons.Rounded.AutoAwesome,
                                            contentDescription = null,
                                            tint = MaterialTheme.colorScheme.onPrimaryContainer,
                                            modifier = Modifier.size(20.dp),
                                        )
                                    }
                                }
                                Text("苏州中学人工智能实验室", style = MaterialTheme.typography.titleMedium)
                            }
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Surface(
                                    color = MaterialTheme.colorScheme.secondaryContainer,
                                    shape = CircleShape,
                                    modifier = Modifier.size(38.dp),
                                ) {
                                    Box(contentAlignment = Alignment.Center) {
                                        Icon(
                                            Icons.Rounded.Code,
                                            contentDescription = null,
                                            tint = MaterialTheme.colorScheme.onSecondaryContainer,
                                            modifier = Modifier.size(20.dp),
                                        )
                                    }
                                }
                                Text("苏州中学软件开发社", style = MaterialTheme.typography.titleMedium)
                            }
                        }
                    }
                }

                item("contribute") {
                    val items = listOf(
                        Triple(
                            "发现周边美食",
                            "逛逛三元坊和十梓街周边，为喜欢的宝藏小店点赞、评分，或推荐新店给同学们。",
                            "前往必吃榜" to { onSelectTab(MainTab.SHOPS) },
                        ),
                        Triple(
                            "评价食堂菜品",
                            "看看今天和明天的食堂菜谱，记录真实口味和推荐指数，帮助大家少踩雷。",
                            "前往菜品与食谱" to { onSelectTab(MainTab.FOOD) },
                        ),
                        Triple(
                            "提交反馈",
                            "遇到错误、有新想法，或希望完善某些校园信息？通过工单直接联系维护团队。",
                            "提交反馈" to {
                                if (app.isLoggedIn) onNavigate(AppRoute.Tickets) else app.showLogin = true
                            },
                        ),
                    )
                    ElevatedCard(
                        shape = MaterialTheme.shapes.extraLarge,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(20.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text("一起完善", style = MaterialTheme.typography.titleLarge)
                            items.forEachIndexed { index, (title, desc, action) ->
                                val expanded = expandedContributeIndex == index
                                Surface(
                                    color = if (expanded) {
                                        MaterialTheme.colorScheme.surfaceContainerHigh
                                    } else {
                                        MaterialTheme.colorScheme.surfaceContainerLow
                                    },
                                    shape = MaterialTheme.shapes.large,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(MaterialTheme.shapes.large)
                                        .clickable {
                                            expandedContributeIndex = if (expanded) -1 else index
                                        },
                                ) {
                                    Column(modifier = Modifier.padding(14.dp)) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Text(title, style = MaterialTheme.typography.titleMedium)
                                            Icon(
                                                imageVector = if (expanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                                                contentDescription = if (expanded) "收起" else "展开",
                                            )
                                        }
                                        AnimatedVisibility(visible = expanded) {
                                            Column(
                                                modifier = Modifier.padding(top = 10.dp),
                                                verticalArrangement = Arrangement.spacedBy(10.dp),
                                            ) {
                                                Text(
                                                    text = desc,
                                                    style = MaterialTheme.typography.bodyMedium,
                                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                )
                                                FilledTonalButton(onClick = action.second) {
                                                    Text(action.first)
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                item("footer") {
                    Text(
                        text = "源于热爱，始于代码。\n愿你在这里，找到属于自己的校园时光。",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 12.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun HomeHeroCard(onExploreCampus: () -> Unit) {
    val primary = MaterialTheme.colorScheme.primary
    val primaryContainer = MaterialTheme.colorScheme.primaryContainer
    val tertiaryContainer = MaterialTheme.colorScheme.tertiaryContainer
    Surface(
        shape = MaterialTheme.shapes.extraLarge,
        tonalElevation = 2.dp,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .background(
                    Brush.linearGradient(
                        listOf(
                            primaryContainer.copy(alpha = 0.85f),
                            tertiaryContainer.copy(alpha = 0.45f),
                            primary.copy(alpha = 0.12f),
                        ),
                    ),
                )
                .padding(horizontal = 22.dp, vertical = 20.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.Bottom,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .padding(end = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Surface(
                        color = MaterialTheme.colorScheme.surface.copy(alpha = 0.82f),
                        shape = CircleShape,
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Icon(
                                Icons.Rounded.Eco,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(15.dp),
                            )
                            Text(
                                text = "由同学共建 · 为校园而生",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurface,
                            )
                        }
                    }
                    Text(
                        text = "拾起校园\n每一寸时光",
                        style = MaterialTheme.typography.displaySmall,
                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                    )
                    Text(
                        text = "苏州中学最大的校园信息平台",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Spacer(Modifier.height(4.dp))
                    Button(onClick = onExploreCampus) {
                        Text("走进苏中")
                        Spacer(Modifier.width(6.dp))
                        Icon(
                            Icons.AutoMirrored.Rounded.ArrowForward,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
                Image(
                    painter = painterResource(id = R.drawable.fan_zhongyan),
                    contentDescription = "范仲淹像",
                    contentScale = ContentScale.Fit,
                    modifier = Modifier
                        .width(126.dp)
                        .heightIn(max = 220.dp),
                )
            }
        }
    }
}

@Composable
private fun HomeShortcutCard(
    title: String,
    subtitle: String,
    icon: ImageVector,
    containerColor: Color,
    contentColor: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    ElevatedCard(
        onClick = onClick,
        shape = MaterialTheme.shapes.large,
        colors = CardDefaults.elevatedCardColors(
            containerColor = containerColor,
            contentColor = contentColor,
        ),
        modifier = modifier.heightIn(min = 128.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                modifier = Modifier.size(28.dp),
            )
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(title, style = MaterialTheme.typography.titleMedium)
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.bodySmall,
                    color = contentColor.copy(alpha = 0.8f),
                )
            }
        }
    }
}

@Composable
fun SiteBannerCard(app: AppState) {
    var bannerText by remember(app.origin, app.sessionRevision) { mutableStateOf("") }
    var bannerVersion by remember(app.origin, app.sessionRevision) { mutableStateOf("") }

    LaunchedEffect(app.origin, app.sessionRevision) {
        runCatching {
            val data = app.api.request("/api/settings/banner", authenticated = false)
            bannerText = data["banner"].string
            bannerVersion = data["version"].string
        }
    }

    val key = "${app.origin}|${app.user.id}|$bannerVersion"
    if (bannerText.isNotEmpty() && app.dismissedBannerKey != key) {
        Surface(
            color = MaterialTheme.colorScheme.secondaryContainer,
            contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
            shape = MaterialTheme.shapes.large,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                modifier = Modifier.padding(start = 16.dp, top = 12.dp, bottom = 12.dp, end = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Icon(Icons.Rounded.Campaign, contentDescription = "公告提示")
                Text(
                    text = bannerText,
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.weight(1f),
                )
                IconButton(onClick = { app.dismissBanner(key) }) {
                    Icon(Icons.Rounded.Close, contentDescription = "关闭横幅")
                }
            }
        }
    }
}

private data class AboutMember(
    val name: String,
    val role: String,
    val github: String? = null,
    val avatarRes: Int? = null,
)

private data class AboutPeriod(
    val year: String,
    val members: List<AboutMember>,
)

private val aboutPeriods = listOf(
    AboutPeriod(
        year = "2026–2027",
        members = listOf(
            AboutMember("周示麟", "Co-Founder", "Zhou-Shilin", R.drawable.team_zhou_shilin),
            AboutMember("李任飞", "Co-Founder", "lirenfei2021", R.drawable.team_lirenfei2021),
            AboutMember("许王熠宸", "Founding Engineer", "Blinstarr", R.drawable.team_blinstarr),
            AboutMember("杨晨逍", "Founding Engineer", "williamyang45", R.drawable.team_williamyang45),
            AboutMember("孙海博", "Geospatial Engineer", null, R.drawable.team_sun_haibo),
            AboutMember("郑智允", "Full Stack Engineer", null, R.drawable.team_zheng_zhiyun),
            AboutMember("李今希", "Full Stack Engineer", null, R.drawable.team_li_jinxi),
        ),
    ),
    AboutPeriod(
        year = "初创",
        members = listOf(
            AboutMember("王勇量", "Founder", "wyl-b", R.drawable.team_wyl_b),
            AboutMember("李任飞", "Founding Engineer", "lirenfei2021", R.drawable.team_lirenfei2021),
            AboutMember("周示麟", "Founding Engineer", "Zhou-Shilin", R.drawable.team_zhou_shilin),
            AboutMember("许王熠宸", "Founding Engineer", "Blinstarr", R.drawable.team_blinstarr),
            AboutMember("杨晨逍", "Founding Engineer", "williamyang45", R.drawable.team_williamyang45),
        ),
    ),
)

@Composable
fun AboutScreen(
    app: AppState,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    val context = LocalContext.current
    var selectedPeriodIdx by remember { mutableStateOf(0) }
    val currentPeriod = aboutPeriods[selectedPeriodIdx]

    Scaffold(
        topBar = { SytimeSubScreenTopBar(title = "关于拾光酥糕", onBack = onBack) },
    ) { innerPadding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            item {
                ElevatedCard(shape = MaterialTheme.shapes.extraLarge) {
                    Column(
                        modifier = Modifier.padding(20.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Text("由同学共建，为校园而生", style = MaterialTheme.typography.headlineSmall)
                        Text(
                            text = "我们是苏州中学人工智能实验室，隶属于软件开发社，由一群热爱探索的学生组成。拾光酥糕从校园地图和日常信息开始，由学生自主维护，希望减少同学寻找校园信息时的来回询问。",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }

            item {
                Text("我们的价值观", style = MaterialTheme.typography.titleLarge)
            }

            item {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    listOf(
                        Triple(Icons.AutoMirrored.Rounded.TrendingUp, "成长", "在真实的项目中探索人工智能，迎接设计与工程的挑战，让想法落地，让能力成长。"),
                        Triple(Icons.Rounded.Lightbulb, "好奇", "保持对未知的好奇，主动研究、独立思考。从一个好问题出发，找到自己的答案。"),
                        Triple(Icons.Rounded.VolunteerActivism, "热忱", "用热爱驱动创造，用持续的投入打磨产品。与志同道合的伙伴一起，让校园生活更好。"),
                    ).forEach { (icon, title, desc) ->
                        OutlinedCard(shape = MaterialTheme.shapes.large) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(16.dp),
                                horizontalArrangement = Arrangement.spacedBy(14.dp),
                                verticalAlignment = Alignment.Top,
                            ) {
                                Surface(
                                    color = MaterialTheme.colorScheme.primaryContainer,
                                    shape = CircleShape,
                                    modifier = Modifier.size(40.dp),
                                ) {
                                    Box(contentAlignment = Alignment.Center) {
                                        Icon(
                                            icon,
                                            contentDescription = null,
                                            tint = MaterialTheme.colorScheme.onPrimaryContainer,
                                        )
                                    }
                                }
                                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text(title, style = MaterialTheme.typography.titleMedium)
                                    Text(
                                        desc,
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                        }
                    }
                }
            }

            item {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("维护团队", style = MaterialTheme.typography.titleLarge)
                    Row(horizontalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween)) {
                        aboutPeriods.forEachIndexed { idx, period ->
                            ToggleButton(
                                checked = selectedPeriodIdx == idx,
                                onCheckedChange = { selectedPeriodIdx = idx },
                                shapes = when (idx) {
                                    0 -> ButtonGroupDefaults.connectedLeadingButtonShapes()
                                    aboutPeriods.lastIndex -> ButtonGroupDefaults.connectedTrailingButtonShapes()
                                    else -> ButtonGroupDefaults.connectedMiddleButtonShapes()
                                },
                                modifier = Modifier.semantics { role = Role.RadioButton },
                            ) {
                                Text(period.year)
                            }
                        }
                    }
                }
            }

            items(currentPeriod.members, key = { "${currentPeriod.year}_${it.name}" }) { member ->
                ElevatedCard(shape = MaterialTheme.shapes.large) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        if (member.avatarRes != null) {
                            Image(
                                painter = painterResource(id = member.avatarRes),
                                contentDescription = null,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier
                                    .size(44.dp)
                                    .clip(CircleShape),
                            )
                        }
                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Text(member.name, style = MaterialTheme.typography.titleMedium)
                            Text(
                                member.role,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        if (!member.github.isNullOrBlank()) {
                            IconButton(
                                onClick = {
                                    app.openExternalUrl(context, "https://github.com/${member.github}")
                                },
                            ) {
                                Icon(
                                    Icons.AutoMirrored.Rounded.OpenInNew,
                                    contentDescription = "${member.name} 的 GitHub 主页",
                                )
                            }
                        }
                    }
                }
            }

            item {
                OutlinedCard(shape = MaterialTheme.shapes.large, modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("平台原则与参与方式", style = MaterialTheme.typography.titleMedium)
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Rounded.VerifiedUser, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                            Text("信息清楚，来源可查；尊重隐私，认真审核", style = MaterialTheme.typography.bodyMedium)
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Rounded.Groups, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                            Text("学生共建，持续维护 · GNU AGPL v3.0", style = MaterialTheme.typography.bodyMedium)
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            FilledTonalButton(
                                onClick = { app.openExternalUrl(context, "https://github.com/szzxai/sytime") },
                            ) {
                                Text("项目源码")
                            }
                            FilledTonalButton(
                                onClick = {
                                    if (app.isLoggedIn) onNavigate(AppRoute.Tickets) else app.showLogin = true
                                },
                            ) {
                                Icon(Icons.Rounded.Feedback, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("提交建议")
                            }
                        }
                        Text(
                            text = "Android 原生客户端 · 版本 ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun AnnouncementsScreen(
    app: AppState,
    onBack: () -> Unit,
) {
    var selected by remember { mutableStateOf<JsonValue?>(null) }

    Scaffold(
        topBar = {
            SytimeSubScreenTopBar(
                title = if (selected != null) "公告详情" else "更新公告",
                onBack = {
                    if (selected != null) selected = null else onBack()
                },
            )
        },
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            val active = selected
            if (active != null) {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(20.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    item {
                        Text(active["title"].string, style = MaterialTheme.typography.headlineMedium)
                    }
                    item {
                        Text(
                            text = SytimeDate.display(active["publish_date"]),
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    item { HorizontalDivider() }
                    item {
                        SelectionContainer {
                            Text(
                                text = active["content"].string,
                                style = MaterialTheme.typography.bodyLarge,
                            )
                        }
                    }
                }
            } else {
                ApiContent(
                    app = app,
                    path = "/api/announcements",
                    authenticated = false,
                ) { data, _ ->
                    val rows = data["announcements"].array
                    if (rows.isEmpty()) {
                        SytimeEmptyState(
                            title = "暂无公告",
                            description = "有新动态时会第一时间发布。",
                            icon = Icons.Rounded.Campaign,
                        )
                    } else {
                        LazyColumn(
                            modifier = Modifier.fillMaxSize(),
                            contentPadding = PaddingValues(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            items(rows, key = { it.id }) { row ->
                                ElevatedCard(
                                    onClick = { selected = row },
                                    shape = MaterialTheme.shapes.large,
                                ) {
                                    ListItem(
                                        headlineContent = {
                                            Text(
                                                row["title"].string,
                                                fontWeight = FontWeight.SemiBold,
                                            )
                                        },
                                        supportingContent = {
                                            Text(SytimeDate.display(row["publish_date"]))
                                        },
                                        leadingContent = {
                                            Icon(
                                                Icons.Rounded.Campaign,
                                                contentDescription = null,
                                                tint = MaterialTheme.colorScheme.primary,
                                            )
                                        },
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

package cn.szzxai.sytime.android.features.shops

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.DirectionsWalk
import androidx.compose.material.icons.automirrored.rounded.List
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.FilterList
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Storefront
import androidx.compose.material.icons.rounded.Subway
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedCard
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.VerticalDivider
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import cn.szzxai.sytime.android.core.AppRoute
import cn.szzxai.sytime.android.core.AppState
import cn.szzxai.sytime.android.core.JsonValue
import cn.szzxai.sytime.android.core.MoneyFormatter
import cn.szzxai.sytime.android.core.ShopSorting
import cn.szzxai.sytime.android.core.SytimeApiClient
import cn.szzxai.sytime.android.core.SytimeLabels
import cn.szzxai.sytime.android.features.community.CollectionPickerSheet
import cn.szzxai.sytime.android.features.food.ReviewEditorDialog
import cn.szzxai.sytime.android.features.food.ReviewTarget
import cn.szzxai.sytime.android.features.food.SimpleDropdownField
import cn.szzxai.sytime.android.ui.components.ApiContent
import cn.szzxai.sytime.android.ui.components.ExpressiveLoadingBox
import cn.szzxai.sytime.android.ui.components.FormFieldKind
import cn.szzxai.sytime.android.ui.components.FormFieldSpec
import cn.szzxai.sytime.android.ui.components.InboxActionButton
import cn.szzxai.sytime.android.ui.components.NativeFormFields
import cn.szzxai.sytime.android.ui.components.PagedReviewsSection
import cn.szzxai.sytime.android.ui.components.RatingRow
import cn.szzxai.sytime.android.ui.components.SytimeEmptyState
import cn.szzxai.sytime.android.ui.components.SytimeFailureState
import cn.szzxai.sytime.android.ui.components.SytimeRetryBanner
import cn.szzxai.sytime.android.ui.components.SytimeSubScreenTopBar
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun ShopsScreen(
    app: AppState,
    onNavigate: (AppRoute) -> Unit,
) {
    var query by rememberSaveable { mutableStateOf("") }
    var effectiveQuery by rememberSaveable { mutableStateOf("") }
    var sortMethod by rememberSaveable { mutableStateOf("campus") }
    var sortOrder by rememberSaveable { mutableStateOf("asc") }
    var typeFilter by rememberSaveable { mutableStateOf("") }
    var distanceMin by rememberSaveable { mutableStateOf("") }
    var distanceMax by rememberSaveable { mutableStateOf("") }
    var walkMin by rememberSaveable { mutableStateOf("") }
    var walkMax by rememberSaveable { mutableStateOf("") }
    var likesMin by rememberSaveable { mutableStateOf("") }
    var likesMax by rememberSaveable { mutableStateOf("") }
    var reviewsMin by rememberSaveable { mutableStateOf("") }
    var reviewsMax by rememberSaveable { mutableStateOf("") }
    var ratingMin by rememberSaveable { mutableStateOf("") }
    var ratingMax by rememberSaveable { mutableStateOf("") }

    var showFilters by remember { mutableStateOf(false) }
    var showMap by rememberSaveable { mutableStateOf(false) }
    var limit by rememberSaveable { mutableIntStateOf(20) }
    var preferenceApplied by rememberSaveable { mutableStateOf(false) }
    var userInteracted by rememberSaveable { mutableStateOf(false) }

    var data by remember { mutableStateOf(JsonValue.NULL) }
    var loadedPath by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var generation by remember { mutableIntStateOf(0) }
    val shops = remember(data) { data["shops"].array }
    var mapIndex by remember { mutableStateOf(ShopMapIndex.EMPTY) }
    val scope = rememberCoroutineScope()

    LaunchedEffect(loadedPath, shops) {
        mapIndex = if (shops.size > 128) {
            withContext(Dispatchers.Default) {
                ShopMapIndex.build(shops, signature = "$loadedPath:${shops.size}:$generation")
            }
        } else {
            ShopMapIndex.build(shops, signature = "$loadedPath:${shops.size}:$generation")
        }
    }

    val currentPath = remember(
        effectiveQuery, sortMethod, sortOrder, typeFilter,
        distanceMin, distanceMax, walkMin, walkMax,
        likesMin, likesMax, reviewsMin, reviewsMax, ratingMin, ratingMax,
    ) {
        val params = linkedMapOf(
            "sort" to sortMethod,
            "q" to effectiveQuery,
            "type" to typeFilter,
            "distance_min_m" to distanceMin,
            "distance_max_m" to distanceMax,
            "walk_min" to walkMin,
            "walk_max" to walkMax,
            "likes_min" to likesMin,
            "likes_max" to likesMax,
            "reviews_min" to reviewsMin,
            "reviews_max" to reviewsMax,
            "rating_min" to ratingMin,
            "rating_max" to ratingMax,
        )
        if (ShopSorting.hasOrder(sortMethod)) {
            params["order"] = sortOrder
        }
        SytimeApiClient.path("/api/shops", params)
    }

    fun loadShops(targetPath: String = currentPath) {
        val cur = ++generation
        loading = true
        error = null
        scope.launch {
            try {
                val res = app.api.request(targetPath)
                if (cur == generation && targetPath == currentPath) {
                    data = res
                    loadedPath = targetPath
                    error = null
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (cur == generation && targetPath == currentPath) {
                    error = e.message ?: "无法加载店铺榜单"
                }
            } finally {
                if (cur == generation) loading = false
            }
        }
    }

    // Apply account default sorting/type once unless user already interacted
    LaunchedEffect(app.sessionRevision, app.user) {
        if (!preferenceApplied && !userInteracted && !app.user.isNull) {
            preferenceApplied = true
            val (s, o) = ShopSorting.normalized(
                app.user.text("shop_default_sort", "campus"),
                app.user["shop_default_order"].string,
            )
            sortMethod = s
            sortOrder = o
            typeFilter = app.user["shop_default_type"].string
        }
    }

    LaunchedEffect(query) {
        if (query == effectiveQuery) return@LaunchedEffect
        userInteracted = true
        delay(250L)
        effectiveQuery = query
        limit = 20
    }

    LaunchedEffect(app.sessionRevision, currentPath) {
        loadShops(currentPath)
    }

    fun clearAllFilters() {
        userInteracted = true
        sortMethod = "campus"
        sortOrder = "asc"
        typeFilter = ""
        distanceMin = ""
        distanceMax = ""
        walkMin = ""
        walkMax = ""
        likesMin = ""
        likesMax = ""
        reviewsMin = ""
        reviewsMax = ""
        ratingMin = ""
        ratingMax = ""
        query = ""
        effectiveQuery = ""
        limit = 20
    }

    BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
        val isWide = maxWidth >= 900.dp

        Scaffold(
            topBar = {
                TopAppBar(
                    title = { Text("三元坊必吃榜") },
                    actions = {
                        IconButton(onClick = { showFilters = true }) {
                            Icon(Icons.Rounded.FilterList, contentDescription = "筛选周边美食")
                        }
                        if (!isWide) {
                            IconButton(onClick = { showMap = !showMap }) {
                                Icon(
                                    imageVector = if (showMap) Icons.AutoMirrored.Rounded.List else Icons.Rounded.Map,
                                    contentDescription = if (showMap) "显示列表" else "显示地图",
                                )
                            }
                        }
                        IconButton(
                            onClick = {
                                if (app.requireAccount(student = true)) {
                                    onNavigate(AppRoute.ShopRecommend)
                                }
                            },
                        ) {
                            Icon(Icons.Rounded.Add, contentDescription = "推荐新店铺")
                        }
                        InboxActionButton(app = app, onNavigate = onNavigate)
                    },
                )
            },
        ) { innerPadding ->
            Row(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding),
            ) {
                if (!showMap || isWide) {
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight(),
                    ) {
                        OutlinedTextField(
                            value = query,
                            onValueChange = { query = it },
                            placeholder = { Text("搜索店名、道路、商场") },
                            leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                            trailingIcon = {
                                if (query.isNotEmpty()) {
                                    IconButton(onClick = { query = "" }) {
                                        Icon(Icons.Rounded.Close, contentDescription = "清除搜索")
                                    }
                                }
                            },
                            singleLine = true,
                            shape = CircleShape,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 6.dp),
                        )

                        PullToRefreshBox(
                            isRefreshing = loading && loadedPath == currentPath,
                            onRefresh = { loadShops(currentPath) },
                            modifier = Modifier.weight(1f),
                        ) {
                            LazyColumn(
                                modifier = Modifier.fillMaxSize(),
                                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                                verticalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                item("scope_and_sort") {
                                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                        val areaText = data["area"]["text"].string
                                        Surface(
                                            color = MaterialTheme.colorScheme.surfaceContainerLow,
                                            shape = MaterialTheme.shapes.medium,
                                            modifier = Modifier.fillMaxWidth(),
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(12.dp),
                                                verticalArrangement = Arrangement.spacedBy(4.dp),
                                            ) {
                                                if (areaText.isNotEmpty()) {
                                                    Text(
                                                        areaText,
                                                        style = MaterialTheme.typography.labelSmall,
                                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                    )
                                                }
                                                Text(
                                                    "校园与地铁距离均为步行路线距离，非地图直线距离。",
                                                    style = MaterialTheme.typography.labelSmall,
                                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                )
                                            }
                                        }

                                        // Sorting Controls following spec/eater.md
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                                        ) {
                                            SimpleDropdownField(
                                                label = "排序方式",
                                                value = sortMethod,
                                                options = ShopSorting.methods.map { it to (SytimeLabels.shopSorts[it] ?: it) },
                                                onValueChange = { nextSort ->
                                                    userInteracted = true
                                                    sortMethod = nextSort
                                                    sortOrder = ShopSorting.defaultOrder(nextSort)
                                                    limit = 20
                                                },
                                                modifier = Modifier.weight(1f),
                                            )
                                            if (ShopSorting.hasOrder(sortMethod)) {
                                                SimpleDropdownField(
                                                    label = "排序顺序",
                                                    value = sortOrder,
                                                    options = listOf("asc" to "从低到高", "desc" to "从高到低"),
                                                    onValueChange = { nextOrder ->
                                                        userInteracted = true
                                                        sortOrder = nextOrder
                                                        limit = 20
                                                    },
                                                    modifier = Modifier.weight(1f),
                                                )
                                            }
                                        }
                                    }
                                }

                                if (loadedPath != currentPath && error == null) {
                                    item("loading") {
                                        ExpressiveLoadingBox(
                                            label = "正在加载店铺…",
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .height(220.dp),
                                        )
                                    }
                                } else if (error != null) {
                                    item("failure") {
                                        SytimeFailureState(
                                            message = error ?: "加载失败",
                                            onRetry = { loadShops(currentPath) },
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .height(240.dp),
                                        )
                                    }
                                } else if (shops.isEmpty()) {
                                    item("empty") {
                                        SytimeEmptyState(
                                            title = "没有匹配的店铺",
                                            description = "试试其他关键词或清除筛选条件。",
                                            icon = Icons.Rounded.Storefront,
                                            actionLabel = "清除筛选",
                                            onAction = ::clearAllFilters,
                                        )
                                    }
                                } else {
                                    val visible = shops.take(limit)
                                    items(visible, key = { it.id }) { shop ->
                                        ShopCard(
                                            shop = shop,
                                            onClick = { onNavigate(AppRoute.Shop(shop["id"].int)) },
                                        )
                                    }
                                    if (shops.size > limit) {
                                        item("load_more") {
                                            Box(
                                                modifier = Modifier.fillMaxWidth(),
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                OutlinedButton(onClick = { limit += 20 }) {
                                                    Text("加载更多店铺（已显示 ${visible.size} / ${shops.size}）")
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                if (showMap || isWide) {
                    if (isWide) VerticalDivider()
                    ShopsMapView(
                        index = mapIndex,
                        onSelectShop = { id -> onNavigate(AppRoute.Shop(id)) },
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight(),
                    )
                }
            }
        }
    }

    if (showFilters) {
        val types = remember(data) { data["types"]["all"].array.map { it.string } }
        ModalBottomSheet(onDismissRequest = { showFilters = false }) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 20.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("筛选周边美食", style = MaterialTheme.typography.titleLarge)
                    TextButton(onClick = ::clearAllFilters) { Text("清除筛选") }
                }
                SimpleDropdownField(
                    label = "店铺类型",
                    value = typeFilter,
                    options = listOf("" to "全部类型") + types.map { it to it },
                    onValueChange = {
                        userInteracted = true
                        typeFilter = it
                        limit = 20
                    },
                )
                RangeFilterRow("校园步行距离（米）", distanceMin, distanceMax, { userInteracted = true; distanceMin = it; limit = 20 }, { userInteracted = true; distanceMax = it; limit = 20 })
                RangeFilterRow("校园步行时间（分钟）", walkMin, walkMax, { userInteracted = true; walkMin = it; limit = 20 }, { userInteracted = true; walkMax = it; limit = 20 })
                RangeFilterRow("点赞数", likesMin, likesMax, { userInteracted = true; likesMin = it; limit = 20 }, { userInteracted = true; likesMax = it; limit = 20 })
                RangeFilterRow("评价数", reviewsMin, reviewsMax, { userInteracted = true; reviewsMin = it; limit = 20 }, { userInteracted = true; reviewsMax = it; limit = 20 })
                RangeFilterRow("评分（1–5）", ratingMin, ratingMax, { userInteracted = true; ratingMin = it; limit = 20 }, { userInteracted = true; ratingMax = it; limit = 20 })
                Button(
                    onClick = { showFilters = false },
                    modifier = Modifier.fillMaxWidth(),
                ) { Text("完成") }
                Spacer(Modifier.height(20.dp))
            }
        }
    }
}

@Composable
private fun RangeFilterRow(
    title: String,
    minVal: String,
    maxVal: String,
    onMin: (String) -> Unit,
    onMax: (String) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(title, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            OutlinedTextField(
                value = minVal,
                onValueChange = onMin,
                label = { Text("最小值") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                singleLine = true,
                modifier = Modifier.weight(1f),
            )
            OutlinedTextField(
                value = maxVal,
                onValueChange = onMax,
                label = { Text("最大值") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                singleLine = true,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@Composable
fun ShopCard(
    shop: JsonValue,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    ElevatedCard(
        onClick = onClick,
        shape = MaterialTheme.shapes.large,
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    shop["name"].string,
                    style = MaterialTheme.typography.titleMedium,
                    modifier = Modifier.weight(1f),
                )
                Surface(
                    color = MaterialTheme.colorScheme.primaryContainer,
                    contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                    shape = CircleShape,
                ) {
                    Text(
                        shop["type"].string,
                        style = MaterialTheme.typography.labelSmall,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }
            }
            Text(
                shop["address"].string,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(
                    Icons.AutoMirrored.Rounded.DirectionsWalk,
                    contentDescription = null,
                    modifier = Modifier.size(16.dp),
                    tint = MaterialTheme.colorScheme.primary,
                )
                Text(
                    "从学校步行 ${shop["campus_walk_min"].string} 分钟 · ${shop["campus_distance_m"].string} 米",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            if (shop["metro_station"].string.isNotEmpty()) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(
                        Icons.Rounded.Subway,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp),
                        tint = MaterialTheme.colorScheme.secondary,
                    )
                    Text(
                        "${shop["metro_station"].string} ${shop["metro_exit"].string} · ${shop["metro_walk_min"].string} 分钟",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                RatingRow(value = shop["rating_avg"], count = shop["reviews_count"].int)
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Icon(
                        Icons.Rounded.FavoriteBorder,
                        contentDescription = null,
                        modifier = Modifier.size(15.dp),
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Text(
                        shop["likes_count"].string,
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}

@Composable
fun ShopDetailScreen(
    app: AppState,
    shopId: Int,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var detail by remember(shopId, app.sessionRevision) { mutableStateOf(JsonValue.NULL) }
    var myReview by remember(shopId, app.sessionRevision) { mutableStateOf(JsonValue.NULL) }
    var loading by remember(shopId, app.sessionRevision) { mutableStateOf(true) }
    var error by remember(shopId, app.sessionRevision) { mutableStateOf<String?>(null) }
    var reviewRevision by remember { mutableIntStateOf(0) }

    var showEditor by remember { mutableStateOf(false) }
    var showCollector by remember { mutableStateOf(false) }
    var showDeleteConfirm by remember { mutableStateOf(false) }
    var likeBusy by remember { mutableStateOf(false) }

    // Optimistic like state
    var optimisticLiked by remember { mutableStateOf<Boolean?>(null) }
    var optimisticLikesCount by remember { mutableStateOf<Int?>(null) }

    fun loadDetail() {
        loading = true
        error = null
        scope.launch {
            try {
                val res = app.api.request("/api/shops/$shopId")
                detail = res
                optimisticLiked = null
                optimisticLikesCount = null
                error = null
                runCatching {
                    myReview = app.api.request("/api/shops/$shopId/reviews?limit=1")["my_review"]
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.message ?: "店铺不存在或已被删除"
            } finally {
                loading = false
            }
        }
    }

    LaunchedEffect(shopId, app.sessionRevision) {
        loadDetail()
    }

    Scaffold(
        topBar = { SytimeSubScreenTopBar(title = "店铺详情", onBack = onBack) },
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            if (detail.isNull) {
                val err = error
                if (err != null) {
                    SytimeFailureState(message = err, onRetry = ::loadDetail)
                } else {
                    ExpressiveLoadingBox(label = "正在加载店铺详情…")
                }
            } else {
                val shop = detail["shop"]
                val liked = optimisticLiked ?: shop["user_liked"].flag
                val likesCount = optimisticLikesCount ?: shop["likes_count"].int

                fun toggleLike() {
                    if (!app.requireAccount(student = true) || likeBusy) return
                    likeBusy = true
                    val prevLiked = liked
                    val prevCount = likesCount
                    optimisticLiked = !prevLiked
                    optimisticLikesCount = if (prevLiked) maxOf(0, prevCount - 1) else prevCount + 1
                    scope.launch {
                        try {
                            app.api.request("/api/shops/$shopId/like", method = "POST")
                            loadDetail()
                        } catch (e: Exception) {
                            optimisticLiked = prevLiked
                            optimisticLikesCount = prevCount
                            app.postNotice(e.message ?: "点赞操作失败")
                        } finally {
                            likeBusy = false
                        }
                    }
                }

                BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
                    val split = maxWidth >= 760.dp &&
                        (app.user["shop_layout_mode"].string != "manual" || app.user["shop_layout"].string == "split")

                    PullToRefreshBox(
                        isRefreshing = loading,
                        onRefresh = ::loadDetail,
                        modifier = Modifier.fillMaxSize(),
                    ) {
                        if (split) {
                            Row(modifier = Modifier.fillMaxSize()) {
                                LazyColumn(
                                    modifier = Modifier.weight(1f),
                                    contentPadding = PaddingValues(16.dp),
                                    verticalArrangement = Arrangement.spacedBy(14.dp),
                                ) {
                                    item("info") {
                                        ShopInfoBlocks(
                                            app = app,
                                            shop = shop,
                                            liked = liked,
                                            likesCount = likesCount,
                                            likeBusy = likeBusy,
                                            onLike = ::toggleLike,
                                            onWriteReview = { if (app.requireAccount(student = true)) showEditor = true },
                                            onCollect = { if (app.requireAccount()) showCollector = true },
                                            onOpenAmap = {
                                                val url = "https://uri.amap.com/marker?position=${shop["lng"].string},${shop["lat"].string}&coordinate=gaode"
                                                app.openExternalUrl(context, url)
                                            },
                                            onOpenDianping = { url -> app.openExternalUrl(context, url) },
                                        )
                                    }
                                }
                                VerticalDivider()
                                LazyColumn(
                                    modifier = Modifier.weight(1f),
                                    contentPadding = PaddingValues(16.dp),
                                    verticalArrangement = Arrangement.spacedBy(14.dp),
                                ) {
                                    item("opinions") {
                                        ShopOpinionsBlocks(
                                            app = app,
                                            shopId = shopId,
                                            myReview = myReview,
                                            reviewRevision = reviewRevision,
                                            onEditMine = { showEditor = true },
                                            onDeleteMine = { showDeleteConfirm = true },
                                            onNavigate = onNavigate,
                                        )
                                    }
                                }
                            }
                        } else {
                            LazyColumn(
                                modifier = Modifier.fillMaxSize(),
                                contentPadding = PaddingValues(16.dp),
                                verticalArrangement = Arrangement.spacedBy(16.dp),
                            ) {
                                error?.let { err ->
                                    item("err") { SytimeRetryBanner(message = err, onRetry = ::loadDetail) }
                                }
                                item("info") {
                                    ShopInfoBlocks(
                                        app = app,
                                        shop = shop,
                                        liked = liked,
                                        likesCount = likesCount,
                                        likeBusy = likeBusy,
                                        onLike = ::toggleLike,
                                        onWriteReview = { if (app.requireAccount(student = true)) showEditor = true },
                                        onCollect = { if (app.requireAccount()) showCollector = true },
                                        onOpenAmap = {
                                            val url = "https://uri.amap.com/marker?position=${shop["lng"].string},${shop["lat"].string}&coordinate=gaode"
                                            app.openExternalUrl(context, url)
                                        },
                                        onOpenDianping = { url -> app.openExternalUrl(context, url) },
                                    )
                                }
                                item("opinions") {
                                    ShopOpinionsBlocks(
                                        app = app,
                                        shopId = shopId,
                                        myReview = myReview,
                                        reviewRevision = reviewRevision,
                                        onEditMine = { showEditor = true },
                                        onDeleteMine = { showDeleteConfirm = true },
                                        onNavigate = onNavigate,
                                    )
                                }
                            }
                        }
                    }
                }

                if (showEditor) {
                    ReviewEditorDialog(
                        app = app,
                        target = ReviewTarget.Shop(shopId, shop["name"].string, myReview),
                        onDismiss = { showEditor = false },
                        onSaved = {
                            showEditor = false
                            reviewRevision++
                            loadDetail()
                        },
                    )
                }

                if (showCollector) {
                    CollectionPickerSheet(
                        app = app,
                        shopId = shopId,
                        onDismiss = { showCollector = false },
                    )
                }

                if (showDeleteConfirm) {
                    AlertDialog(
                        onDismissRequest = { showDeleteConfirm = false },
                        title = { Text("删除自己的评价？") },
                        text = { Text("删除后无法恢复，并将撤回尚未处理的相关修改申请。") },
                        confirmButton = {
                            Button(
                                onClick = {
                                    showDeleteConfirm = false
                                    scope.launch {
                                        if (app.act("/api/shops/$shopId/reviews/me", method = "DELETE", success = "评价已删除")) {
                                            reviewRevision++
                                            loadDetail()
                                        }
                                    }
                                },
                            ) { Text("确认删除") }
                        },
                        dismissButton = {
                            TextButton(onClick = { showDeleteConfirm = false }) { Text("取消") }
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun ShopInfoBlocks(
    app: AppState,
    shop: JsonValue,
    liked: Boolean,
    likesCount: Int,
    likeBusy: Boolean,
    onLike: () -> Unit,
    onWriteReview: () -> Unit,
    onCollect: () -> Unit,
    onOpenAmap: () -> Unit,
    onOpenDianping: (String) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        ElevatedCard(shape = MaterialTheme.shapes.extraLarge) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(shop["name"].string, style = MaterialTheme.typography.headlineMedium)
                RatingRow(value = shop["rating_avg"], count = shop["reviews_count"].int)
                Text(
                    "${shop["type"].string} · ${shop["ratings_count"].string} 人参与评分",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilledTonalButton(onClick = onLike, enabled = !likeBusy) {
                        Icon(
                            if (liked) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder,
                            contentDescription = null,
                            tint = if (liked) Color(0xFFD81B60) else MaterialTheme.colorScheme.onSecondaryContainer,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(Modifier.width(6.dp))
                        Text("$likesCount")
                    }
                    Button(onClick = onWriteReview) {
                        Icon(Icons.Rounded.Edit, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("写评价")
                    }
                    OutlinedButton(onClick = onCollect) {
                        Icon(Icons.Rounded.BookmarkBorder, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("收藏")
                    }
                }
            }
        }

        OutlinedCard(shape = MaterialTheme.shapes.large) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text("找到这家店", style = MaterialTheme.typography.titleMedium)
                SelectionContainer {
                    Text(shop["address"].string, style = MaterialTheme.typography.bodyMedium)
                }
                if (shop["location_note"].string.isNotEmpty()) {
                    Text(
                        shop["location_note"].string,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Text(
                    "校园步行：${shop["campus_distance_m"].string} 米 · 约 ${shop["campus_walk_min"].string} 分钟",
                    style = MaterialTheme.typography.bodyMedium,
                )
                if (shop["metro_station"].string.isNotEmpty()) {
                    Text(
                        "地铁步行：${shop["metro_station"].string} ${shop["metro_exit"].string} · ${shop["metro_distance_m"].string} 米 · 约 ${shop["metro_walk_min"].string} 分钟",
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }
                if (shop["lat"].double != null && shop["lng"].double != null) {
                    ShopsMapView(
                        shops = listOf(shop),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(220.dp)
                            .clip(MaterialTheme.shapes.medium),
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilledTonalButton(onClick = onOpenAmap) {
                        Text("在高德地图打开")
                        Spacer(Modifier.width(4.dp))
                        Icon(Icons.AutoMirrored.Rounded.OpenInNew, contentDescription = null, modifier = Modifier.size(16.dp))
                    }
                    val dpUrl = shop["dianping_url"].string
                    if (dpUrl.startsWith("https://") && (dpUrl.contains("dianping.com"))) {
                        OutlinedButton(onClick = { onOpenDianping(dpUrl) }) {
                            Text("大众点评")
                        }
                    }
                }
            }
        }

        OutlinedCard(shape = MaterialTheme.shapes.large) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text("店铺菜品", style = MaterialTheme.typography.titleMedium)
                val dishes = shop["dishes"].array
                if (dishes.isEmpty()) {
                    Text(
                        "暂无菜品目录",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                } else {
                    dishes.forEachIndexed { idx, dish ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(dish["name"].string, style = MaterialTheme.typography.bodyMedium)
                            Text(
                                MoneyFormatter.format(dish["price"]),
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.primary,
                            )
                        }
                        if (idx < dishes.lastIndex) HorizontalDivider()
                    }
                }
            }
        }
    }
}

@Composable
private fun ShopOpinionsBlocks(
    app: AppState,
    shopId: Int,
    myReview: JsonValue,
    reviewRevision: Int,
    onEditMine: () -> Unit,
    onDeleteMine: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (!myReview.isNull) {
            ElevatedCard(shape = MaterialTheme.shapes.large) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text("我的评价", style = MaterialTheme.typography.titleMedium)
                    RatingRow(value = myReview["rating"])
                    val txt = myReview.text("content", myReview["comment"].string)
                    if (txt.isNotEmpty()) Text(txt, style = MaterialTheme.typography.bodyMedium)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilledTonalButton(onClick = onEditMine) {
                            Icon(Icons.Rounded.Edit, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("修改评价")
                        }
                        TextButton(onClick = onDeleteMine) {
                            Icon(Icons.Rounded.DeleteOutline, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("删除评价", color = MaterialTheme.colorScheme.error)
                        }
                    }
                }
            }
        }
        Text("同学们的评价", style = MaterialTheme.typography.titleLarge)
        PagedReviewsSection(
            app = app,
            path = "/api/shops/$shopId/reviews",
            revision = reviewRevision,
            onNavigate = onNavigate,
        )
    }
}

@Composable
fun ShopRecommendScreen(
    app: AppState,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    var values by remember { mutableStateOf(mapOf<String, String>()) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var duplicateShopId by remember { mutableStateOf<Int?>(null) }
    val scope = rememberCoroutineScope()

    Scaffold(
        topBar = { SytimeSubScreenTopBar(title = "推荐新店铺", onBack = onBack) },
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            ApiContent(app = app, path = "/api/shops/meta") { meta, _ ->
                val existingTypes = meta["types"]["all"].array.map { it.string }
                val areaText = meta["area"]["text"].string
                val fields = remember(existingTypes) {
                    listOf(
                        FormFieldSpec("name", "店铺名称", maxLength = 80),
                        FormFieldSpec("address", "道路、门牌号", maxLength = 200),
                        FormFieldSpec(
                            "type",
                            "类型（最多 8 字）",
                            maxLength = 8,
                            help = "已有类型：${existingTypes.joinToString("、")}",
                        ),
                        FormFieldSpec("lat", "高德纬度 GCJ-02", FormFieldKind.Decimal),
                        FormFieldSpec("lng", "高德经度 GCJ-02", FormFieldKind.Decimal),
                        FormFieldSpec("campus_distance_m", "校园步行距离（米）", FormFieldKind.Decimal),
                        FormFieldSpec("campus_walk_min", "校园步行时间（分钟）", FormFieldKind.Decimal),
                        FormFieldSpec("metro_station", "地铁站（可选）", required = false),
                        FormFieldSpec("metro_exit", "地铁出口（可选）", required = false),
                        FormFieldSpec("metro_distance_m", "地铁步行距离（米，可选）", FormFieldKind.Decimal, required = false),
                        FormFieldSpec("metro_walk_min", "地铁步行时间（分钟，可选）", FormFieldKind.Decimal, required = false),
                        FormFieldSpec("location_note", "位置补充（可选）", FormFieldKind.Multiline, required = false, maxLength = 500),
                        FormFieldSpec("dianping_url", "大众点评链接（可选）", required = false),
                    )
                }

                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .imePadding()
                        .verticalScroll(rememberScrollState())
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    Surface(
                        color = MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.6f),
                        shape = MaterialTheme.shapes.medium,
                    ) {
                        Text(
                            text = "收录范围：$areaText。请从高德地图核对坐标与步行路线，每位学生每天最多推荐 10 家。",
                            style = MaterialTheme.typography.bodySmall,
                            modifier = Modifier.padding(14.dp),
                        )
                    }

                    NativeFormFields(fields = fields, values = values, onValuesChange = { values = it })

                    val lat = values["lat"]?.toDoubleOrNull()
                    val lng = values["lng"]?.toDoubleOrNull()
                    if (lat != null && lng != null && lat in -90.0..90.0 && lng in -180.0..180.0) {
                        Text("位置预览", style = MaterialTheme.typography.titleSmall)
                        ShopsMapView(
                            shops = listOf(
                                JsonValue.ofObject(
                                    mapOf(
                                        "id" to JsonValue.ofNumber(0),
                                        "name" to JsonValue.ofString(values["name"].orEmpty().ifEmpty { "推荐位置" }),
                                        "lat" to JsonValue.ofNumber(lat),
                                        "lng" to JsonValue.ofNumber(lng),
                                    ),
                                ),
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(220.dp)
                                .clip(MaterialTheme.shapes.medium),
                        )
                    }

                    error?.let { err ->
                        Surface(color = MaterialTheme.colorScheme.errorContainer, shape = MaterialTheme.shapes.medium) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(err, color = MaterialTheme.colorScheme.onErrorContainer)
                                duplicateShopId?.let { dupId ->
                                    TextButton(onClick = { onNavigate(AppRoute.Shop(dupId)) }) {
                                        Text("查看已存在的店铺 #$dupId")
                                    }
                                }
                            }
                        }
                    }

                    Button(
                        onClick = {
                            val body = mutableMapOf<String, JsonValue>()
                            for (f in fields) {
                                val v = values[f.id].orEmpty().trim()
                                if (f.required && v.isEmpty()) {
                                    error = "请填写${f.title}"
                                    return@Button
                                }
                                if (f.maxLength != null && v.length > f.maxLength) {
                                    error = "${f.title}最多 ${f.maxLength} 字"
                                    return@Button
                                }
                                if (f.kind == FormFieldKind.Decimal) {
                                    if (v.isEmpty()) continue
                                    val n = v.toDoubleOrNull()
                                    if (n == null || !n.isFinite() || n < 0.0) {
                                        error = "${f.title}须为非负数字"
                                        return@Button
                                    }
                                    body[f.id] = JsonValue.ofNumber(n)
                                } else {
                                    body[f.id] = JsonValue.ofString(v)
                                }
                            }
                            saving = true
                            error = null
                            duplicateShopId = null
                            scope.launch {
                                try {
                                    app.api.request("/api/shops", method = "POST", body = JsonValue.ofObject(body))
                                    app.postNotice("店铺推荐已提交审核，通过后收录")
                                    onBack()
                                } catch (e: Exception) {
                                    error = e.message ?: "提交失败"
                                    val apiErr = e as? cn.szzxai.sytime.android.core.ApiError
                                    duplicateShopId = apiErr?.payload?.get("shop_id")?.int?.takeIf { it > 0 }
                                } finally {
                                    saving = false
                                }
                            }
                        },
                        enabled = !saving,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(if (saving) "提交中…" else "提交审核")
                    }
                    Spacer(Modifier.height(24.dp))
                }
            }
        }
    }
}

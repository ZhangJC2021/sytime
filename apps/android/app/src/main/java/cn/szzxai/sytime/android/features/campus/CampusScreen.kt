package cn.szzxai.sytime.android.features.campus

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.isSystemInDarkTheme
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
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.List
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Apartment
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Explore
import androidx.compose.material.icons.rounded.FilterCenterFocus
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.MyLocation
import androidx.compose.material.icons.rounded.Park
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SportsBasketball
import androidx.compose.material.icons.rounded.ViewInAr
import androidx.compose.material3.BottomSheetScaffold
import androidx.compose.material3.ButtonGroupDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FloatingToolbarDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.ToggleButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.VerticalFloatingToolbar
import androidx.compose.material3.rememberBottomSheetScaffoldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import cn.szzxai.sytime.android.core.AppRoute
import cn.szzxai.sytime.android.core.AppState
import cn.szzxai.sytime.android.core.AppearanceMode
import cn.szzxai.sytime.android.core.SytimeLabels
import cn.szzxai.sytime.android.ui.components.ExpressiveLoadingBox
import cn.szzxai.sytime.android.ui.components.InboxActionButton
import cn.szzxai.sytime.android.ui.components.SytimeEmptyState
import cn.szzxai.sytime.android.ui.components.SytimeFailureState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlin.math.roundToInt

@Composable
fun CampusScreen(
    app: AppState,
    onNavigate: (AppRoute) -> Unit,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val isDark = when (app.appearance) {
        AppearanceMode.SYSTEM -> isSystemInDarkTheme()
        AppearanceMode.LIGHT -> false
        AppearanceMode.DARK -> true
    }

    var catalog by remember { mutableStateOf<CampusCatalog?>(null) }
    var sceneData by remember { mutableStateOf<CampusSceneData?>(null) }
    var compiledScene by remember { mutableStateOf<CompiledCampusScene?>(null) }
    var loadFailed by remember { mutableStateOf(false) }
    var loadAttempt by remember { mutableIntStateOf(0) }

    var query by remember { mutableStateOf("") }
    var category by remember { mutableStateOf("") }
    var selectedPlace by remember { mutableStateOf<CampusPlace?>(null) }
    var showDirectorySheet by remember { mutableStateOf(false) }
    var showFloatingDirectory by remember { mutableStateOf(true) }
    var mode by remember { mutableStateOf(CampusMapMode.OVERVIEW) }
    var resetCmd by remember { mutableIntStateOf(0) }
    var zoomCmd by remember { mutableIntStateOf(0) }
    var northCmd by remember { mutableIntStateOf(0) }
    var pitchCmd by remember { mutableIntStateOf(0) }
    var projectedLabels by remember { mutableStateOf<List<ProjectedPlaceLabel>>(emptyList()) }
    var mapViewRef by remember { mutableStateOf<CampusGLMapView?>(null) }

    LaunchedEffect(loadAttempt) {
        loadFailed = false
        withContext(Dispatchers.Default) {
            val cat = CampusAssetRepository.loadCatalog(context)
            val rawScene = CampusAssetRepository.loadScene(context)
            val compiled = rawScene?.let { CompiledCampusScene.compile(it) }
            withContext(Dispatchers.Main) {
                catalog = cat
                sceneData = rawScene
                compiledScene = compiled
                loadFailed = cat == null || compiled == null
            }
        }
    }

    DisposableEffect(lifecycleOwner, mapViewRef) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_RESUME -> mapViewRef?.onResume()
                Lifecycle.Event.ON_PAUSE -> mapViewRef?.onPause()
                else -> {}
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            mapViewRef?.stopMotion()
        }
    }

    val filteredPlaces = remember(catalog, query, category) {
        catalog?.places?.filter { it.matches(query, category) } ?: emptyList()
    }

    LaunchedEffect(filteredPlaces) {
        val current = selectedPlace
        if (current != null && filteredPlaces.none { it.id == current.id }) {
            selectedPlace = null
        }
    }

    BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
        val isWide = maxWidth >= 760.dp

        Scaffold(
            topBar = {
                TopAppBar(
                    title = { Text("校园地图") },
                    actions = {
                        if (!isWide) {
                            IconButton(onClick = { showDirectorySheet = true }) {
                                Icon(Icons.AutoMirrored.Rounded.List, contentDescription = "地点目录")
                            }
                        }
                        InboxActionButton(app = app, onNavigate = onNavigate)
                    },
                )
            },
        ) { innerPadding ->
            if (loadFailed) {
                SytimeFailureState(
                    message = "校园场景资源加载失败，请重试。",
                    onRetry = { loadAttempt++ },
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(innerPadding),
                )
            } else if (compiledScene == null) {
                ExpressiveLoadingBox(
                    label = "正在构建校园场景…",
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(innerPadding),
                )
            } else {
                // Non-blocking bottom sheet so user can continue panning/zooming while viewing place detail
                val sheetState = rememberBottomSheetScaffoldState()
                val activePlace = selectedPlace
                BottomSheetScaffold(
                    scaffoldState = sheetState,
                    sheetPeekHeight = if (activePlace != null) 210.dp else 0.dp,
                    sheetSwipeEnabled = activePlace != null,
                    sheetShape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
                    sheetContent = {
                        if (activePlace != null) {
                            CampusPlaceDetailSheet(
                                app = app,
                                place = activePlace,
                                mode = mode,
                                sceneDetail = sceneData?.details?.get(activePlace.id),
                                sourcesCatalog = catalog?.sources.orEmpty(),
                                onLocate = { mapViewRef?.focusPlace(activePlace) },
                                onClose = { selectedPlace = null },
                            )
                        } else {
                            Spacer(Modifier.height(1.dp))
                        }
                    },
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(innerPadding),
                ) {
                    Box(modifier = Modifier.fillMaxSize()) {
                        AndroidView(
                            factory = { ctx ->
                                CampusGLMapView(ctx).also { view ->
                                    view.reduceMotion = app.isReduceMotionEnabled()
                                    view.setScene(compiledScene)
                                    view.onSelectPlace = { place ->
                                        selectedPlace = place
                                        showDirectorySheet = false
                                    }
                                    view.onLabelsUpdated = { labels ->
                                        projectedLabels = labels
                                    }
                                    mapViewRef = view
                                }
                            },
                            update = { view ->
                                view.reduceMotion = app.isReduceMotionEnabled()
                                view.setScene(compiledScene)
                                view.configure(
                                    places = filteredPlaces,
                                    selectedId = selectedPlace?.id,
                                    mode = mode,
                                    darkMode = isDark,
                                    resetCmd = resetCmd,
                                    zoomCmd = zoomCmd,
                                    northCmd = northCmd,
                                    pitchCmd = pitchCmd,
                                )
                            },
                            modifier = Modifier.fillMaxSize(),
                        )

                        // Projected upright collision-avoiding labels
                        val density = LocalDensity.current
                        Box(modifier = Modifier.fillMaxSize()) {
                            projectedLabels.forEach { label ->
                                key(label.place.id) {   // ← 新增：给每个标签稳定身份，保证动画状态复用
                                    val wPx = with(density) { (label.place.name.length * 11.5f + 22f).dp.toPx() }
                                    val hPx = with(density) { 26.dp.toPx() }

                                    // 新增：首次出现时淡入
                                    var appeared by remember { mutableStateOf(false) }
                                    LaunchedEffect(Unit) { appeared = true }
                                    val alpha by animateFloatAsState(
                                        targetValue = if (appeared) 1f else 0f,
                                        animationSpec = tween(durationMillis = 180),
                                        label = "labelAlpha",
                                    )

                                    // 新增：选中/未选中颜色平滑过渡
                                    val bgColor by animateColorAsState(
                                        targetValue = if (label.selected) {
                                            MaterialTheme.colorScheme.primary
                                        } else if (isDark) {
                                            Color(0xE61B231E)
                                        } else {
                                            Color(0xE8FFFDF4)
                                        },
                                        animationSpec = tween(150),
                                        label = "labelBg",
                                    )
                                    val fgColor by animateColorAsState(
                                        targetValue = if (label.selected) {
                                            MaterialTheme.colorScheme.onPrimary
                                        } else if (isDark) {
                                            Color(0xFFE4ECE6)
                                        } else {
                                            Color(0xFF3A493D)
                                        },
                                        animationSpec = tween(150),
                                        label = "labelFg",
                                    )
                                    val borderStroke by animateColorAsState(
                                        targetValue = if (label.selected) {
                                            MaterialTheme.colorScheme.onPrimary
                                        } else if (isDark) {
                                            Color(0x33E4ECE6)
                                        } else {
                                            Color(0x33465348)
                                        },
                                        animationSpec = tween(150),
                                        label = "labelBorder",
                                    )
                                    val elevation by animateDpAsState(
                                        targetValue = if (label.selected) 4.dp else 1.dp,
                                        animationSpec = tween(150),
                                        label = "labelElevation",
                                    )

                                    Surface(
                                        color = bgColor,
                                        contentColor = fgColor,
                                        shape = RoundedCornerShape(8.dp),
                                        border = BorderStroke(
                                            width = if (label.selected) 1.5.dp else 0.5.dp,
                                            color = borderStroke,
                                        ),
                                        shadowElevation = elevation,
                                        modifier = Modifier
                                            .offset {
                                                IntOffset(
                                                    (label.centerX - wPx * 0.5f).roundToInt(),
                                                    (label.centerY - hPx * 0.5f).roundToInt(),
                                                )
                                            }
                                            .graphicsLayer { this.alpha = alpha }   // ← 新增：淡入
                                            .clickable { selectedPlace = label.place }
                                            .semantics {
                                                contentDescription = "${label.place.name}，${label.place.categoryName}，${label.place.summary}"
                                            },
                                    ) {
                                        Text(
                                            text = label.place.name,
                                            style = MaterialTheme.typography.labelSmall,
                                            fontWeight = FontWeight.SemiBold,
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                        )
                                    }
                                }
                            }
                        }

                        // Floating left places card on wide/tablet screens (Apple Maps style, map visible behind)
                        if (isWide) {
                            if (showFloatingDirectory) {
                                Surface(
                                    color = MaterialTheme.colorScheme.surface.copy(alpha = 0.90f),
                                    shape = RoundedCornerShape(24.dp),
                                    shadowElevation = 6.dp,
                                    border = BorderStroke(0.5.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)),
                                    modifier = Modifier
                                        .align(Alignment.TopStart)
                                        .padding(16.dp)
                                        .width(320.dp)
                                        .fillMaxHeight(),
                                ) {
                                    Column(modifier = Modifier.fillMaxSize()) {
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(start = 16.dp, end = 6.dp, top = 8.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                        ) {
                                            Text("地点目录", style = MaterialTheme.typography.titleSmall)
                                            IconButton(onClick = { showFloatingDirectory = false }) {
                                                Icon(Icons.Rounded.Close, contentDescription = "收起地点目录")
                                            }
                                        }
                                        CampusDirectoryPanel(
                                            places = filteredPlaces,
                                            query = query,
                                            category = category,
                                            selectedId = selectedPlace?.id,
                                            onQueryChange = { query = it },
                                            onCategoryChange = { category = it },
                                            onSelect = { selectedPlace = it },
                                            onResetFilter = {
                                                query = ""
                                                category = ""
                                            },
                                            modifier = Modifier.weight(1f),
                                        )
                                    }
                                }
                            } else {
                                Surface(
                                    onClick = { showFloatingDirectory = true },
                                    color = MaterialTheme.colorScheme.surfaceContainerHigh.copy(alpha = 0.92f),
                                    shape = CircleShape,
                                    shadowElevation = 4.dp,
                                    modifier = Modifier
                                        .align(Alignment.TopStart)
                                        .padding(16.dp),
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        Icon(Icons.Rounded.Search, contentDescription = null, modifier = Modifier.size(18.dp))
                                        Text("地点目录", style = MaterialTheme.typography.labelLarge)
                                    }
                                }
                            }
                        }

                        // M3 Expressive Connected Mode Switcher (2.5D / 2D / 实验性)
                        Surface(
                            color = MaterialTheme.colorScheme.surfaceContainerHigh.copy(alpha = 0.92f),
                            shape = CircleShape,
                            shadowElevation = 4.dp,
                            modifier = Modifier
                                .align(if (isWide) Alignment.TopEnd else Alignment.TopStart)
                                .padding(14.dp),
                        ) {
                            Row(
                                modifier = Modifier.padding(4.dp),
                                horizontalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween),
                            ) {
                                CampusMapMode.entries.forEachIndexed { idx, item ->
                                    ToggleButton(
                                        checked = mode == item,
                                        onCheckedChange = { mode = item },
                                        shapes = when (idx) {
                                            0 -> ButtonGroupDefaults.connectedLeadingButtonShapes()
                                            CampusMapMode.entries.lastIndex -> ButtonGroupDefaults.connectedTrailingButtonShapes()
                                            else -> ButtonGroupDefaults.connectedMiddleButtonShapes()
                                        },
                                        modifier = Modifier.semantics { role = Role.RadioButton },
                                    ) {
                                        Text(item.label)
                                    }
                                }
                            }
                        }

                        // Right-edge M3 Expressive VerticalFloatingToolbar for map controls
                        VerticalFloatingToolbar(
                            expanded = true,
                            colors = FloatingToolbarDefaults.vibrantFloatingToolbarColors(),
                            modifier = Modifier
                                .align(Alignment.CenterEnd)
                                .padding(end = 14.dp),
                        ) {
                            IconButton(onClick = { zoomCmd++ }) {
                                Icon(Icons.Rounded.Add, contentDescription = "放大地图")
                            }
                            IconButton(onClick = { zoomCmd-- }) {
                                Icon(Icons.Rounded.Remove, contentDescription = "缩小地图")
                            }
                            IconButton(onClick = { northCmd++ }) {
                                Icon(Icons.Rounded.Explore, contentDescription = "朝北查看")
                            }
                            if (mode != CampusMapMode.FLAT) {
                                IconButton(onClick = { pitchCmd++ }) {
                                    Icon(Icons.Rounded.ViewInAr, contentDescription = "调整地图俯仰")
                                }
                            }
                            IconButton(
                                onClick = {
                                    selectedPlace = null
                                    resetCmd++
                                },
                            ) {
                                Icon(Icons.Rounded.FilterCenterFocus, contentDescription = "回到校园全景")
                            }
                        }

                        // Gesture hint pill when no detail sheet is open
                        if (activePlace == null) {
                            Surface(
                                color = MaterialTheme.colorScheme.surfaceContainerHigh.copy(alpha = 0.88f),
                                shape = CircleShape,
                                modifier = Modifier
                                    .align(if (isWide) Alignment.BottomEnd else Alignment.BottomStart)
                                    .padding(14.dp),
                            ) {
                                Text(
                                    text = if (mode == CampusMapMode.FLAT) {
                                        "单指拖动 · 双指缩放与旋转"
                                    } else {
                                        "单指拖动 · 双指缩放、旋转与上下调角度"
                                    },
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    if (showDirectorySheet) {
        ModalBottomSheet(
            onDismissRequest = { showDirectorySheet = false },
            shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
        ) {
            CampusDirectoryPanel(
                places = filteredPlaces,
                query = query,
                category = category,
                selectedId = selectedPlace?.id,
                onQueryChange = { query = it },
                onCategoryChange = { category = it },
                onSelect = { place ->
                    showDirectorySheet = false
                    selectedPlace = place
                },
                onResetFilter = {
                    query = ""
                    category = ""
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(540.dp),
            )
        }
    }
}

@Composable
private fun CampusDirectoryPanel(
    places: List<CampusPlace>,
    query: String,
    category: String,
    selectedId: String?,
    onQueryChange: (String) -> Unit,
    onCategoryChange: (String) -> Unit,
    onSelect: (CampusPlace) -> Unit,
    onResetFilter: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.padding(horizontal = 16.dp)) {
        Text("地点目录", style = MaterialTheme.typography.titleLarge)
        Spacer(Modifier.height(10.dp))
        OutlinedTextField(
            value = query,
            onValueChange = onQueryChange,
            placeholder = { Text("寻找校园里的一个地方（如：政道楼 / 量子馆）") },
            leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
            trailingIcon = {
                if (query.isNotEmpty()) {
                    IconButton(onClick = { onQueryChange("") }) {
                        Icon(Icons.Rounded.Close, contentDescription = "清除搜索")
                    }
                }
            },
            singleLine = true,
            shape = CircleShape,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            keyboardActions = KeyboardActions(
                onSearch = { places.firstOrNull()?.let(onSelect) },
            ),
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(Modifier.height(10.dp))
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            FilterChip(
                selected = category.isEmpty(),
                onClick = { onCategoryChange("") },
                label = { Text("全部") },
            )
            SytimeLabels.campusCategories.forEach { (key, label) ->
                FilterChip(
                    selected = category == key,
                    onClick = { onCategoryChange(if (category == key) "" else key) },
                    label = { Text(label) },
                )
            }
        }
        Text(
            text = "${places.size} 个地点 · 本部校园 · 苏州 · 人民路",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(vertical = 8.dp),
        )
        HorizontalDivider()
        if (places.isEmpty()) {
            SytimeEmptyState(
                title = "没有找到匹配地点",
                description = "尝试更换关键词或切换分类。",
                icon = Icons.Rounded.LocationOn,
                actionLabel = "查看全部地点",
                onAction = onResetFilter,
            )
        } else {
            LazyColumn(
                modifier = Modifier.weight(1f),
                contentPadding = PaddingValues(vertical = 6.dp),
            ) {
                items(places, key = { it.id }) { place ->
                    val isSelected = place.id == selectedId
                    val icon = when (place.category) {
                        "nature" -> Icons.Rounded.Park
                        "sport" -> Icons.Rounded.SportsBasketball
                        else -> Icons.Rounded.Apartment
                    }
                    ListItem(
                        headlineContent = {
                            Text(
                                place.name,
                                fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                            )
                        },
                        supportingContent = {
                            Text(
                                buildString {
                                    append(place.summary)
                                    if (!place.alias.isNullOrBlank()) append(" · 又名 ${place.alias}")
                                },
                                maxLines = 2,
                            )
                        },
                        leadingContent = {
                            Icon(
                                icon,
                                contentDescription = null,
                                tint = if (isSelected) {
                                    MaterialTheme.colorScheme.primary
                                } else {
                                    MaterialTheme.colorScheme.onSurfaceVariant
                                },
                            )
                        },
                        modifier = Modifier
                            .background(
                                if (isSelected) MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.35f)
                                else Color.Transparent,
                                MaterialTheme.shapes.medium,
                            )
                            .clickable { onSelect(place) },
                    )
                }
            }
        }
    }
}

@Composable
private fun CampusPlaceDetailSheet(
    app: AppState,
    place: CampusPlace,
    mode: CampusMapMode,
    sceneDetail: CampusSceneData.Detail?,
    sourcesCatalog: Map<String, CampusCatalog.Source>,
    onLocate: () -> Unit,
    onClose: () -> Unit,
) {
    val context = LocalContext.current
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
            Column(modifier = Modifier.weight(1f)) {
                Text(place.name, style = MaterialTheme.typography.headlineSmall)
                Text(
                    text = "${place.categoryName} · ${place.area}",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
            Row {
                FilledTonalButton(onClick = onLocate) {
                    Icon(Icons.Rounded.MyLocation, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("定位此处")
                }
                IconButton(onClick = onClose) {
                    Icon(Icons.Rounded.Close, contentDescription = "关闭地点详情")
                }
            }
        }
        if (!place.alias.isNullOrBlank()) {
            Text(
                text = "又名：${place.alias}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        if (place.summary.isNotEmpty()) {
            Text(place.summary, style = MaterialTheme.typography.titleSmall)
        }
        if (mode == CampusMapMode.EXPERIMENTAL && sceneDetail != null) {
            Surface(
                color = MaterialTheme.colorScheme.tertiaryContainer.copy(alpha = 0.5f),
                shape = MaterialTheme.shapes.medium,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("实验性建筑细节", style = MaterialTheme.typography.labelLarge)
                    if (sceneDetail.height > 0) {
                        Text("估算檐高约 ${sceneDetail.height.toInt()} m", style = MaterialTheme.typography.bodySmall)
                    }
                    Text(sceneDetail.text, style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        SelectionContainer {
            Text(place.description, style = MaterialTheme.typography.bodyMedium)
        }
        val sourceKeys = place.sources.orEmpty()
        if (sourceKeys.isNotEmpty()) {
            HorizontalDivider()
            Text("公开资料来源", style = MaterialTheme.typography.titleSmall)
            sourceKeys.forEach { key ->
                val src = sourcesCatalog[key] ?: return@forEach
                TextButton(onClick = { app.openExternalUrl(context, src.url) }) {
                    Text(src.label)
                    Spacer(Modifier.width(6.dp))
                    Icon(Icons.AutoMirrored.Rounded.OpenInNew, contentDescription = null, modifier = Modifier.size(16.dp))
                }
            }
        }
        Text(
            text = "校园位置示意，实际通行以校方安排为准。",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(16.dp))
    }
}

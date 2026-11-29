package cn.szzxai.sytime.android.features.food

import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.ArrowDropDown
import androidx.compose.material.icons.rounded.CalendarToday
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DateRange
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.FilterList
import androidx.compose.material.icons.rounded.LocalFireDepartment
import androidx.compose.material.icons.rounded.RateReview
import androidx.compose.material.icons.rounded.Restaurant
import androidx.compose.material.icons.rounded.RestaurantMenu
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.StarBorder
import androidx.compose.material.icons.rounded.SyncProblem
import androidx.compose.material.icons.rounded.Today
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonGroupDefaults
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.ExposedDropdownMenuAnchorType
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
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
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.ToggleButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberDatePickerState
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import cn.szzxai.sytime.android.core.AppRoute
import cn.szzxai.sytime.android.core.AppState
import cn.szzxai.sytime.android.core.JsonValue
import cn.szzxai.sytime.android.core.MoneyFormatter
import cn.szzxai.sytime.android.core.SupplySummary
import cn.szzxai.sytime.android.core.SytimeApiClient
import cn.szzxai.sytime.android.core.SytimeDate
import cn.szzxai.sytime.android.core.SytimeLabels
import cn.szzxai.sytime.android.ui.components.ApiContent
import cn.szzxai.sytime.android.ui.components.ExpressiveLoadingBox
import cn.szzxai.sytime.android.ui.components.InboxActionButton
import cn.szzxai.sytime.android.ui.components.PagedReviewsSection
import cn.szzxai.sytime.android.ui.components.PhotoPickerField
import cn.szzxai.sytime.android.ui.components.RatingRow
import cn.szzxai.sytime.android.ui.components.ReviewCard
import cn.szzxai.sytime.android.ui.components.SytimeEmptyState
import cn.szzxai.sytime.android.ui.components.SytimeFailureState
import cn.szzxai.sytime.android.ui.components.SytimeRetryBanner
import cn.szzxai.sytime.android.ui.components.SytimeSubScreenTopBar
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.LocalDate

enum class FoodMode(val key: String, val label: String, val icon: ImageVector) {
    DAILY("daily", "今日与明日", Icons.Rounded.Today),
    WEEKLY("weekly", "每周食谱", Icons.Rounded.DateRange),
    ALL("all", "全部菜品", Icons.Rounded.RestaurantMenu),
    REVIEWS("reviews", "大家的评价", Icons.Rounded.RateReview),
}

private enum class DailyDayTab(val label: String) {
    TODAY("今日"),
    TOMORROW("明日"),
}

@Composable
fun FoodScreen(
    app: AppState,
    onNavigate: (AppRoute) -> Unit,
) {
    var mode by rememberSaveable { mutableStateOf(FoodMode.DAILY) }
    var dailyTab by rememberSaveable { mutableStateOf(DailyDayTab.TODAY) }
    var query by rememberSaveable { mutableStateOf("") }
    var selectedDateIso by rememberSaveable { mutableStateOf(SytimeDate.day()) }
    var campus by rememberSaveable { mutableStateOf("main") }
    var firstMeal by rememberSaveable { mutableStateOf("noon") }
    var nextMeal by rememberSaveable { mutableStateOf("noon") }
    var sourceId by rememberSaveable { mutableStateOf("") }
    var selectedDay by rememberSaveable { mutableStateOf("") }
    var placeFilter by rememberSaveable { mutableStateOf("") }
    var mealFilter by rememberSaveable { mutableStateOf("") }
    var categoryFilter by rememberSaveable { mutableStateOf("") }
    var spicyFilter by rememberSaveable { mutableStateOf("") }
    var ratingFilter by rememberSaveable { mutableStateOf("") }
    var minPrice by rememberSaveable { mutableStateOf("") }
    var maxPrice by rememberSaveable { mutableStateOf("") }

    var showFilters by remember { mutableStateOf(false) }
    var showDatePicker by remember { mutableStateOf(false) }
    var datePickerForTomorrow by remember { mutableStateOf(false) }
    var showViewMenu by remember { mutableStateOf(false) }
    var appliedPreference by rememberSaveable { mutableStateOf(false) }
    var quickReviewDish by remember { mutableStateOf<Pair<Int, String>?>(null) }

    var data by remember { mutableStateOf(JsonValue.NULL) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    val menuPath = remember(mode, sourceId) {
        SytimeApiClient.path(
            "/api/menu",
            if (mode == FoodMode.DAILY || (mode == FoodMode.ALL && sourceId.isEmpty())) {
                mapOf("all" to "1")
            } else {
                mapOf("source_id" to sourceId)
            },
        )
    }

    fun loadMenu() {
        loading = true
        error = null
        scope.launch {
            try {
                val res = app.api.request(menuPath, authenticated = false)
                data = res
                error = null
                val availableDays = res["records"].array.map { it["date"].string }.filter { it.isNotEmpty() }.toSortedSet().toList()
                if (mode == FoodMode.WEEKLY && selectedDay !in availableDays) {
                    val todayStr = SytimeDate.day()
                    selectedDay = availableDays.firstOrNull { it >= todayStr } ?: availableDays.firstOrNull().orEmpty()
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.message ?: "无法加载食堂食谱"
            } finally {
                loading = false
            }
        }
    }

    LaunchedEffect(app.sessionRevision, menuPath) {
        if (!appliedPreference && !app.user.isNull) {
            appliedPreference = true
            val pref = app.user["recipe_default_view"].string
            mode = FoodMode.entries.firstOrNull { it.key == pref } ?: FoodMode.DAILY
        }
        if (mode != FoodMode.REVIEWS) {
            loadMenu()
        }
    }

    // Periodic 60s refresh without resetting filters
    LaunchedEffect(menuPath, mode) {
        while (true) {
            delay(60_000L)
            if (mode != FoodMode.REVIEWS) {
                loadMenu()
            }
        }
    }

    val records = remember(data) { data["records"].array }
    val weeks = remember(data) { data["weeks"].array }
    val days = remember(records) {
        records.map { it["date"].string }.filter { it.isNotEmpty() }.toSortedSet().toList()
    }

    fun matchesQuery(row: JsonValue): Boolean {
        val q = query.trim().lowercase().replace(" ", "")
        if (q.isEmpty()) return true
        return listOf("name", "pinyin", "pinyin_initials").any {
            row[it].string.lowercase().contains(q)
        }
    }

    val filtered = remember(
        records, selectedDay, placeFilter, mealFilter, categoryFilter,
        spicyFilter, ratingFilter, minPrice, maxPrice, query,
    ) {
        val minRatingVal = ratingFilter.toDoubleOrNull()
        val minP = minPrice.toDoubleOrNull()
        val maxP = maxPrice.toDoubleOrNull()
        records.filter { row ->
            (selectedDay.isEmpty() || row["date"].string == selectedDay) &&
                (placeFilter.isEmpty() || row["place"].string == placeFilter) &&
                (
                    mealFilter.isEmpty() ||
                        if (mealFilter == "break") {
                            row["time"].array.isEmpty()
                        } else {
                            row["time"].array.any { it.string == mealFilter }
                        }
                    ) &&
                (categoryFilter.isEmpty() || row["group"].string == categoryFilter) &&
                (
                    spicyFilter.isEmpty() ||
                        (spicyFilter == "yes" && row["spicy"].flag) ||
                        (spicyFilter == "no" && !row["spicy"].flag)
                    ) &&
                (minRatingVal == null || (row["rating_avg"].double ?: 0.0) >= minRatingVal) &&
                (minP == null || (row["price"].double?.let { it >= minP } ?: false)) &&
                (maxP == null || (row["price"].double?.let { it <= maxP } ?: false)) &&
                matchesQuery(row)
        }
    }

    fun clearFilters() {
        selectedDay = ""
        placeFilter = ""
        mealFilter = ""
        categoryFilter = ""
        spicyFilter = ""
        ratingFilter = ""
        minPrice = ""
        maxPrice = ""
        query = ""
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("菜品与食谱") },
                actions = {
                    if (mode == FoodMode.WEEKLY || mode == FoodMode.ALL) {
                        IconButton(onClick = { showFilters = true }) {
                            Icon(Icons.Rounded.FilterList, contentDescription = "筛选菜品")
                        }
                    }
                    InboxActionButton(app = app, onNavigate = onNavigate)
                },
            )
        },
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            // Top switcher: 今日 / 明日 on the left, View Switcher on the right (top-right)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    DailyDayTab.entries.forEachIndexed { idx, tab ->
                        ToggleButton(
                            checked = mode == FoodMode.DAILY && dailyTab == tab,
                            onCheckedChange = {
                                mode = FoodMode.DAILY
                                dailyTab = tab
                            },
                            shapes = if (idx == 0) {
                                ButtonGroupDefaults.connectedLeadingButtonShapes()
                            } else {
                                ButtonGroupDefaults.connectedTrailingButtonShapes()
                            },
                            contentPadding = PaddingValues(horizontal = 18.dp, vertical = 0.dp),
                            modifier = Modifier
                                .height(40.dp)
                                .semantics { role = Role.RadioButton },
                        ) {
                            Text(
                                text = tab.label,
                                maxLines = 1,
                                softWrap = false,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }

                Box {
                    FilledTonalButton(
                        onClick = { showViewMenu = true },
                        contentPadding = PaddingValues(start = 12.dp, end = 8.dp, top = 0.dp, bottom = 0.dp),
                        modifier = Modifier.height(40.dp),
                    ) {
                        Icon(
                            imageVector = mode.icon,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(Modifier.width(6.dp))
                        Text(
                            text = mode.label,
                            maxLines = 1,
                            softWrap = false,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Spacer(Modifier.width(2.dp))
                        Icon(
                            imageVector = Icons.Rounded.ArrowDropDown,
                            contentDescription = "切换视图",
                            modifier = Modifier.size(18.dp),
                        )
                    }
                    DropdownMenu(
                        expanded = showViewMenu,
                        onDismissRequest = { showViewMenu = false },
                    ) {
                        FoodMode.entries.forEach { item ->
                            DropdownMenuItem(
                                leadingIcon = {
                                    Icon(
                                        imageVector = item.icon,
                                        contentDescription = null,
                                        modifier = Modifier.size(18.dp),
                                    )
                                },
                                text = { Text(item.label) },
                                trailingIcon = {
                                    if (mode == item) {
                                        Icon(
                                            imageVector = Icons.Rounded.Check,
                                            contentDescription = "当前视图",
                                            tint = MaterialTheme.colorScheme.primary,
                                            modifier = Modifier.size(18.dp),
                                        )
                                    }
                                },
                                onClick = {
                                    mode = item
                                    selectedDay = ""
                                    showViewMenu = false
                                },
                            )
                        }
                    }
                }
            }

            if (mode != FoodMode.REVIEWS) {
                OutlinedTextField(
                    value = query,
                    onValueChange = { query = it },
                    placeholder = { Text("搜索菜名、拼音或首字母") },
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
            }

            if (mode == FoodMode.REVIEWS) {
                ApiContent(app = app, path = "/api/recipes", authenticated = false) { revData, _ ->
                    val rows = revData["recipes"].array
                    if (rows.isEmpty()) {
                        SytimeEmptyState(
                            title = "还没有评价",
                            description = "去菜品详情分享你的用餐感受吧。",
                            icon = Icons.Rounded.RateReview,
                        )
                    } else {
                        LazyColumn(
                            modifier = Modifier.fillMaxSize(),
                            contentPadding = PaddingValues(16.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            items(rows, key = { it.id }) { row ->
                                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    val dishId = row["dish_id"].int
                                    if (dishId > 0) {
                                        TextButton(
                                            onClick = { onNavigate(AppRoute.Dish(dishId)) },
                                            contentPadding = PaddingValues(horizontal = 4.dp),
                                        ) {
                                            Icon(Icons.Rounded.Restaurant, contentDescription = null, modifier = Modifier.size(16.dp))
                                            Spacer(Modifier.width(6.dp))
                                            Text(row.text("name", "菜品详情"), style = MaterialTheme.typography.titleMedium)
                                        }
                                    }
                                    ReviewCard(app = app, review = row, onNavigate = onNavigate)
                                }
                            }
                        }
                    }
                }
            } else if (data.isNull) {
                val err = error
                if (err != null) {
                    SytimeFailureState(message = err, onRetry = ::loadMenu)
                } else {
                    ExpressiveLoadingBox(label = "正在查看食谱…")
                }
            } else {
                PullToRefreshBox(
                    isRefreshing = loading,
                    onRefresh = ::loadMenu,
                    modifier = Modifier.weight(1f),
                ) {
                    BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
                        val isWide = maxWidth >= 720.dp
                        LazyColumn(
                            modifier = Modifier.fillMaxSize(),
                            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 10.dp),
                            verticalArrangement = Arrangement.spacedBy(16.dp),
                        ) {
                            error?.let { err ->
                                item("error") { SytimeRetryBanner(message = err, onRetry = ::loadMenu) }
                            }

                            if (mode == FoodMode.DAILY) {
                                val nextDayIso = SytimeDate.shifted(selectedDateIso, 1)
                                val displayDateIso = if (!isWide && dailyTab == DailyDayTab.TOMORROW) nextDayIso else selectedDateIso
                                val campusLabel = if (campus == "zhengyi") "正谊校区" else "本部校区"

                                item("daily_controls") {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        FilledTonalButton(
                                            onClick = {
                                                datePickerForTomorrow = !isWide && dailyTab == DailyDayTab.TOMORROW
                                                showDatePicker = true
                                            },
                                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp),
                                            modifier = Modifier.height(40.dp),
                                        ) {
                                            Icon(
                                                imageVector = Icons.Rounded.CalendarToday,
                                                contentDescription = null,
                                                modifier = Modifier.size(16.dp),
                                            )
                                            Spacer(Modifier.width(6.dp))
                                            Text(
                                                text = displayDateIso,
                                                maxLines = 1,
                                                softWrap = false,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                        Row(
                                            horizontalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween),
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            listOf("main" to "本部", "zhengyi" to "正谊").forEachIndexed { i, (k, l) ->
                                                ToggleButton(
                                                    checked = campus == k,
                                                    onCheckedChange = { campus = k },
                                                    shapes = if (i == 0) {
                                                        ButtonGroupDefaults.connectedLeadingButtonShapes()
                                                    } else {
                                                        ButtonGroupDefaults.connectedTrailingButtonShapes()
                                                    },
                                                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 0.dp),
                                                    modifier = Modifier
                                                        .height(40.dp)
                                                        .semantics { role = Role.RadioButton },
                                                ) {
                                                    Text(
                                                        text = l,
                                                        maxLines = 1,
                                                        softWrap = false,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }

                                val todayRows = SupplySummary.merge(
                                    records.filter {
                                        it["date"].string == selectedDateIso &&
                                            (if (it["place"].string.contains("正谊")) "zhengyi" else "main") == campus &&
                                            (if (firstMeal == "break") it["time"].array.isEmpty() else it["time"].array.any { t -> t.string == firstMeal }) &&
                                            matchesQuery(it)
                                    },
                                )
                                val tomorrowRows = SupplySummary.merge(
                                    records.filter {
                                        it["date"].string == nextDayIso &&
                                            (if (it["place"].string.contains("正谊")) "zhengyi" else "main") == campus &&
                                            (if (nextMeal == "break") it["time"].array.isEmpty() else it["time"].array.any { t -> t.string == nextMeal }) &&
                                            matchesQuery(it)
                                    },
                                )

                                if (isWide) {
                                    item("daily_split") {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.spacedBy(16.dp),
                                        ) {
                                            DailySupplyColumn(
                                                title = "今天我吃了…",
                                                day = selectedDateIso,
                                                campusLabel = campusLabel,
                                                selectedMeal = firstMeal,
                                                onMealChange = { firstMeal = it },
                                                rows = todayRows,
                                                onOpenDish = { onNavigate(AppRoute.Dish(it)) },
                                                onReviewDish = { id, name ->
                                                    if (app.requireAccount(student = true)) {
                                                        quickReviewDish = id to name
                                                    }
                                                },
                                                modifier = Modifier.weight(1f),
                                            )
                                            DailySupplyColumn(
                                                title = "明天吃什么？",
                                                day = nextDayIso,
                                                campusLabel = campusLabel,
                                                selectedMeal = nextMeal,
                                                onMealChange = { nextMeal = it },
                                                rows = tomorrowRows,
                                                onOpenDish = { onNavigate(AppRoute.Dish(it)) },
                                                onReviewDish = { id, name ->
                                                    if (app.requireAccount(student = true)) {
                                                        quickReviewDish = id to name
                                                    }
                                                },
                                                modifier = Modifier.weight(1f),
                                            )
                                        }
                                    }
                                } else if (dailyTab == DailyDayTab.TODAY) {
                                    item("today_col") {
                                        DailySupplyColumn(
                                            title = "今天我吃了…",
                                            day = selectedDateIso,
                                            campusLabel = campusLabel,
                                            selectedMeal = firstMeal,
                                            onMealChange = { firstMeal = it },
                                            rows = todayRows,
                                            onOpenDish = { onNavigate(AppRoute.Dish(it)) },
                                            onReviewDish = { id, name ->
                                                if (app.requireAccount(student = true)) {
                                                    quickReviewDish = id to name
                                                }
                                            },
                                        )
                                    }
                                } else {
                                    item("tomorrow_col") {
                                        DailySupplyColumn(
                                            title = "明天吃什么？",
                                            day = nextDayIso,
                                            campusLabel = campusLabel,
                                            selectedMeal = nextMeal,
                                            onMealChange = { nextMeal = it },
                                            rows = tomorrowRows,
                                            onOpenDish = { onNavigate(AppRoute.Dish(it)) },
                                            onReviewDish = { id, name ->
                                                if (app.requireAccount(student = true)) {
                                                    quickReviewDish = id to name
                                                }
                                            },
                                        )
                                    }
                                }
                            } else {
                                // Weekly & All Dishes
                                item("week_selector") {
                                    var weekMenuExpanded by remember { mutableStateOf(false) }
                                    val selectedWeekLabel = weeks.firstOrNull { it.id == sourceId }?.let {
                                        "${it["start_date"].string} — ${it["end_date"].string}"
                                    } ?: if (mode == FoodMode.ALL) "全部周次" else "最近一周"
                                    ExposedDropdownMenuBox(
                                        expanded = weekMenuExpanded,
                                        onExpandedChange = { weekMenuExpanded = !weekMenuExpanded },
                                    ) {
                                        OutlinedTextField(
                                            value = selectedWeekLabel,
                                            onValueChange = {},
                                            readOnly = true,
                                            label = { Text("食谱周次") },
                                            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(weekMenuExpanded) },
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable),
                                        )
                                        ExposedDropdownMenu(
                                            expanded = weekMenuExpanded,
                                            onDismissRequest = { weekMenuExpanded = false },
                                        ) {
                                            DropdownMenuItem(
                                                text = { Text(if (mode == FoodMode.ALL) "全部周次" else "最近一周") },
                                                onClick = {
                                                    sourceId = ""
                                                    weekMenuExpanded = false
                                                },
                                            )
                                            weeks.forEach { w ->
                                                DropdownMenuItem(
                                                    text = { Text("${w["start_date"].string} — ${w["end_date"].string}") },
                                                    onClick = {
                                                        sourceId = w.id
                                                        weekMenuExpanded = false
                                                    },
                                                )
                                            }
                                        }
                                    }
                                }

                                if (mode == FoodMode.WEEKLY && days.isNotEmpty()) {
                                    item("day_chips") {
                                        val todayStr = SytimeDate.day()
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .horizontalScroll(rememberScrollState()),
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        ) {
                                            days.forEach { d ->
                                                FilterChip(
                                                    selected = selectedDay == d,
                                                    onClick = { selectedDay = d },
                                                    label = {
                                                        Text(if (d == todayStr) "今天 · ${d.takeLast(5)}" else d.takeLast(5))
                                                    },
                                                )
                                            }
                                        }
                                    }
                                }

                                val syncStatus = data["sync"]["status"].string
                                if (syncStatus in setOf("failed", "partial", "interrupted")) {
                                    item("sync_warn") {
                                        Surface(
                                            color = MaterialTheme.colorScheme.tertiaryContainer,
                                            shape = MaterialTheme.shapes.medium,
                                        ) {
                                            Row(
                                                modifier = Modifier.padding(12.dp),
                                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                            ) {
                                                Icon(Icons.Rounded.SyncProblem, contentDescription = null)
                                                Text(
                                                    "最近一次更新未完成，正在展示上次成功整理的食谱，系统将在后续检查时重试。",
                                                    style = MaterialTheme.typography.bodySmall,
                                                )
                                            }
                                        }
                                    }
                                }

                                if (weeks.isEmpty()) {
                                    item("no_weeks") {
                                        SytimeEmptyState(
                                            title = "食谱正在等候更新",
                                            description = "学校发布食谱后会自动整理。",
                                            icon = Icons.Rounded.Restaurant,
                                        )
                                    }
                                } else if (filtered.isEmpty()) {
                                    item("no_match") {
                                        SytimeEmptyState(
                                            title = "没有匹配的菜品",
                                            description = "试试其他周次、日期、地点或筛选条件。",
                                            icon = Icons.Rounded.Restaurant,
                                            actionLabel = "清除筛选",
                                            onAction = ::clearFilters,
                                        )
                                    }
                                } else if (mode == FoodMode.WEEKLY) {
                                    val grouped = filtered.groupBy { row ->
                                        val meals = row["time"].array.joinToString(" / ") {
                                            SytimeLabels.mealNames[it.string] ?: it.string
                                        }
                                        val place = row.text("place", "地点未注明")
                                        val group = row["group"].string
                                        listOf(meals, place, group).filter { it.isNotEmpty() }.joinToString(" · ")
                                    }.toSortedMap()
                                    grouped.forEach { (header, groupRows) ->
                                        item("hdr_$header") {
                                            Text(
                                                text = header,
                                                style = MaterialTheme.typography.titleMedium,
                                                color = MaterialTheme.colorScheme.primary,
                                            )
                                        }
                                        items(groupRows, key = { "w_${header}_${it.id}_${it["dish_id"].int}" }) { row ->
                                            DishSupplyCard(
                                                row = row,
                                                onOpen = { onNavigate(AppRoute.Dish(row["dish_id"].int)) },
                                                onReview = {
                                                    if (app.requireAccount(student = true)) {
                                                        quickReviewDish = row["dish_id"].int to row["name"].string
                                                    }
                                                },
                                            )
                                        }
                                    }
                                } else {
                                    val merged = SupplySummary.merge(filtered)
                                    items(merged, key = { "all_${it["dish_id"].int}" }) { row ->
                                        DishSupplyCard(
                                            row = row,
                                            onOpen = { onNavigate(AppRoute.Dish(row["dish_id"].int)) },
                                            onReview = {
                                                if (app.requireAccount(student = true)) {
                                                    quickReviewDish = row["dish_id"].int to row["name"].string
                                                }
                                            },
                                        )
                                    }
                                }

                                item("count_footer") {
                                    Text(
                                        text = "${filtered.size} 条供应记录 · 供应以食堂实际安排为准",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showDatePicker) {
        val initialIso = if (datePickerForTomorrow) SytimeDate.shifted(selectedDateIso, 1) else selectedDateIso
        val currentMillis = remember(initialIso) {
            (SytimeDate.parseDay(initialIso) ?: LocalDate.now(SytimeDate.shanghaiZone))
                .atStartOfDay(SytimeDate.shanghaiZone)
                .toInstant()
                .toEpochMilli()
        }
        val pickerState = rememberDatePickerState(initialSelectedDateMillis = currentMillis)
        DatePickerDialog(
            onDismissRequest = { showDatePicker = false },
            confirmButton = {
                TextButton(
                    onClick = {
                        pickerState.selectedDateMillis?.let { millis ->
                            val picked = SytimeDate.day(
                                Instant.ofEpochMilli(millis).atZone(SytimeDate.shanghaiZone).toLocalDate(),
                            )
                            selectedDateIso = if (datePickerForTomorrow) {
                                SytimeDate.shifted(picked, -1)
                            } else {
                                picked
                            }
                        }
                        showDatePicker = false
                    },
                ) { Text("确定") }
            },
            dismissButton = {
                TextButton(onClick = { showDatePicker = false }) { Text("取消") }
            },
        ) {
            DatePicker(state = pickerState)
        }
    }

    if (showFilters) {
        val places = remember(records) { records.map { it["place"].string }.filter { it.isNotEmpty() }.toSortedSet().toList() }
        val categories = remember(records) { records.map { it["group"].string }.filter { it.isNotEmpty() }.toSortedSet().toList() }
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
                    Text("筛选菜品", style = MaterialTheme.typography.titleLarge)
                    TextButton(onClick = ::clearFilters) { Text("清除全部") }
                }
                SimpleDropdownField("供应日期", selectedDay, listOf("" to "全部日期") + days.map { it to it }) {
                    selectedDay = it
                }
                SimpleDropdownField("供应地点", placeFilter, listOf("" to "全部地点") + places.map { it to it }) {
                    placeFilter = it
                }
                SimpleDropdownField(
                    "餐次",
                    mealFilter,
                    listOf("" to "全部餐次") + SytimeLabels.mealOrder.map { it to (SytimeLabels.mealNames[it] ?: it) },
                ) { mealFilter = it }
                SimpleDropdownField("分类", categoryFilter, listOf("" to "全部分类") + categories.map { it to it }) {
                    categoryFilter = it
                }
                SimpleDropdownField(
                    "辣椒标记",
                    spicyFilter,
                    listOf("" to "不限", "yes" to "有辣椒", "no" to "无辣椒"),
                ) { spicyFilter = it }
                SimpleDropdownField(
                    "最低评分",
                    ratingFilter,
                    listOf("" to "不限") + (1..5).map { "$it" to "$it 星及以上" },
                ) { ratingFilter = it }
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    OutlinedTextField(
                        value = minPrice,
                        onValueChange = { minPrice = it },
                        label = { Text("最低价格（元）") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                    )
                    OutlinedTextField(
                        value = maxPrice,
                        onValueChange = { maxPrice = it },
                        label = { Text("最高价格（元）") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                    )
                }
                Button(
                    onClick = { showFilters = false },
                    modifier = Modifier.fillMaxWidth(),
                ) { Text("应用筛选") }
                Spacer(Modifier.height(20.dp))
            }
        }
    }

    quickReviewDish?.let { (dishId, dishName) ->
        ReviewEditorDialog(
            app = app,
            target = ReviewTarget.Dish(dishId, dishName),
            onDismiss = { quickReviewDish = null },
            onSaved = {
                quickReviewDish = null
                loadMenu()
            },
        )
    }
}

@Composable
private fun DailySupplyColumn(
    title: String,
    day: String,
    campusLabel: String,
    selectedMeal: String,
    onMealChange: (String) -> Unit,
    rows: List<JsonValue>,
    onOpenDish: (Int) -> Unit,
    onReviewDish: (Int, String) -> Unit,
    modifier: Modifier = Modifier,
) {
    var mealExpanded by remember { mutableStateOf(false) }
    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleLarge,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = "$day · $campusLabel",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Spacer(Modifier.width(12.dp))
            Box {
                FilledTonalButton(
                    onClick = { mealExpanded = true },
                    contentPadding = PaddingValues(start = 14.dp, end = 8.dp, top = 0.dp, bottom = 0.dp),
                    modifier = Modifier.height(40.dp),
                ) {
                    Text(
                        text = SytimeLabels.mealNames[selectedMeal] ?: selectedMeal,
                        maxLines = 1,
                        softWrap = false,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Spacer(Modifier.width(2.dp))
                    Icon(
                        imageVector = Icons.Rounded.ArrowDropDown,
                        contentDescription = "选择餐次",
                        modifier = Modifier.size(18.dp),
                    )
                }
                DropdownMenu(expanded = mealExpanded, onDismissRequest = { mealExpanded = false }) {
                    SytimeLabels.mealOrder.forEach { key ->
                        DropdownMenuItem(
                            text = { Text(SytimeLabels.mealNames[key] ?: key) },
                            trailingIcon = {
                                if (selectedMeal == key) {
                                    Icon(
                                        imageVector = Icons.Rounded.Check,
                                        contentDescription = "当前餐次",
                                        tint = MaterialTheme.colorScheme.primary,
                                        modifier = Modifier.size(18.dp),
                                    )
                                }
                            },
                            onClick = {
                                onMealChange(key)
                                mealExpanded = false
                            },
                        )
                    }
                }
            }
        }
        if (rows.isEmpty()) {
            OutlinedCard(shape = MaterialTheme.shapes.large, modifier = Modifier.fillMaxWidth()) {
                SytimeEmptyState(
                    title = "暂无已公布的供应",
                    description = "可切换日期、校区或餐次。供应以食堂实际安排为准。",
                    icon = Icons.Rounded.Restaurant,
                )
            }
        } else {
            rows.forEach { row ->
                DishSupplyCard(
                    row = row,
                    onOpen = { onOpenDish(row["dish_id"].int) },
                    onReview = { onReviewDish(row["dish_id"].int, row["name"].string) },
                )
            }
        }
    }
}

@Composable
private fun DishSupplyCard(
    row: JsonValue,
    onOpen: () -> Unit,
    onReview: () -> Unit,
) {
    val priceLabel = row.text("price_label", MoneyFormatter.format(row["price"]))
    val meta = listOf(row.text("place", "地点未注明"), row["group"].string)
        .filter { it.isNotEmpty() }
        .joinToString(" · ")

    ElevatedCard(
        onClick = onOpen,
        shape = MaterialTheme.shapes.large,
        modifier = Modifier.fillMaxWidth(),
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
                Row(
                    modifier = Modifier.weight(1f),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        text = row["name"].string,
                        style = MaterialTheme.typography.titleMedium,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (row["spicy"].flag) {
                        Icon(
                            Icons.Rounded.LocalFireDepartment,
                            contentDescription = "原食谱标记辣椒",
                            tint = Color(0xFFD84315),
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
                Spacer(Modifier.width(12.dp))
                Text(
                    text = priceLabel,
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.primary,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    softWrap = false,
                )
            }
            Text(meta, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(modifier = Modifier.weight(1f)) {
                    RatingRow(value = row["rating_avg"], count = row["reviews_count"].int)
                }
                TextButton(
                    onClick = onReview,
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                ) {
                    Icon(Icons.Rounded.Edit, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("评价", maxLines = 1, softWrap = false)
                }
            }
        }
    }
}

@Composable
fun DishDetailScreen(
    app: AppState,
    dishId: Int,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    val context = LocalContext.current
    var showEditor by remember { mutableStateOf(false) }
    var reviewRevision by remember { mutableIntStateOf(0) }
    var dishName by remember { mutableStateOf("") }

    Scaffold(
        topBar = { SytimeSubScreenTopBar(title = "菜品详情", onBack = onBack) },
        floatingActionButton = {
            if (dishName.isNotEmpty()) {
                ExtendedFloatingActionButton(
                    onClick = { if (app.requireAccount(student = true)) showEditor = true },
                    icon = { Icon(Icons.Rounded.Edit, contentDescription = null) },
                    text = { Text("写评价") },
                )
            }
        },
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            ApiContent(
                app = app,
                path = "/api/dishes/$dishId",
                authenticated = false,
                refreshKey = reviewRevision,
            ) { data, _ ->
                val dish = data["dish"]
                dishName = dish["name"].string
                val supplies = data["supplies"].array

                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 92.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    item("header") {
                        ElevatedCard(shape = MaterialTheme.shapes.extraLarge) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(20.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Text(dishName, style = MaterialTheme.typography.headlineMedium)
                                RatingRow(value = dish["rating_avg"], count = dish["reviews_count"].int)
                            }
                        }
                    }

                    item("supplies_hdr") {
                        Text("近期供应", style = MaterialTheme.typography.titleLarge)
                    }

                    if (supplies.isEmpty()) {
                        item("no_supplies") {
                            Text(
                                "近期食谱暂未安排这道菜，仍可查看和发表评价。",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    } else {
                        items(supplies.indices.toList()) { idx ->
                            val row = supplies[idx]
                            val meals = row["time"].array.joinToString(" / ") {
                                SytimeLabels.mealNames[it.string] ?: it.string
                            }
                            OutlinedCard(shape = MaterialTheme.shapes.large) {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(14.dp),
                                    verticalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Text("${row["date"].string} · $meals", style = MaterialTheme.typography.titleSmall)
                                        if (row["spicy"].flag) {
                                            Icon(
                                                Icons.Rounded.LocalFireDepartment,
                                                contentDescription = "标记辣椒",
                                                tint = Color(0xFFD84315),
                                                modifier = Modifier.size(18.dp),
                                            )
                                        }
                                    }
                                    Text(
                                        "${row.text("place", "地点未注明")} · ${MoneyFormatter.format(row["price"])}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                    val srcUrl = row["url"].string
                                    if (srcUrl.startsWith("https://")) {
                                        TextButton(
                                            onClick = { app.openExternalUrl(context, srcUrl) },
                                            contentPadding = PaddingValues(0.dp),
                                        ) {
                                            Text("查看学校原文")
                                            Spacer(Modifier.width(4.dp))
                                            Icon(Icons.AutoMirrored.Rounded.OpenInNew, contentDescription = null, modifier = Modifier.size(14.dp))
                                        }
                                    }
                                }
                            }
                        }
                    }

                    item("reviews_hdr") {
                        HorizontalDivider()
                        Spacer(Modifier.height(4.dp))
                        Text("同学们的评价", style = MaterialTheme.typography.titleLarge)
                    }

                    item("reviews_list") {
                        PagedReviewsSection(
                            app = app,
                            path = "/api/dishes/$dishId/reviews",
                            revision = reviewRevision,
                            onNavigate = onNavigate,
                        )
                    }
                }
            }
        }
    }

    if (showEditor && dishName.isNotEmpty()) {
        ReviewEditorDialog(
            app = app,
            target = ReviewTarget.Dish(dishId, dishName),
            onDismiss = { showEditor = false },
            onSaved = {
                showEditor = false
                reviewRevision++
            },
        )
    }
}

sealed interface ReviewTarget {
    data class Dish(val id: Int, val name: String) : ReviewTarget
    data class Shop(val id: Int, val name: String, val existing: JsonValue = JsonValue.NULL) : ReviewTarget
}

@Composable
fun ReviewEditorDialog(
    app: AppState,
    target: ReviewTarget,
    onDismiss: () -> Unit,
    onSaved: () -> Unit,
) {
    val existing = (target as? ReviewTarget.Shop)?.existing ?: JsonValue.NULL
    val isEdit = !existing.isNull
    var rating by remember(target) { mutableIntStateOf(if (isEdit) existing["rating"].int else 0) }
    var comment by remember(target) { mutableStateOf(if (isEdit) existing.text("content", existing["comment"].string) else "") }
    var guests by remember(target) { mutableStateOf(if (isEdit) existing["guests"].string else "") }
    var total by remember(target) { mutableStateOf(if (isEdit) existing["total_price"].string else "") }
    var photoBytes by remember(target) { mutableStateOf<ByteArray?>(null) }
    var removeImage by remember(target) { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var showDiscard by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    val targetName = when (target) {
        is ReviewTarget.Dish -> target.name
        is ReviewTarget.Shop -> target.name
    }
    val hasDraft = rating != 0 || comment.isNotEmpty() || photoBytes != null

    fun submit() {
        if (rating !in 1..5) {
            error = "请选择 1 至 5 星评分"
            return
        }
        if (comment.length > 500) {
            error = "评论最多 500 字"
            return
        }
        if (target is ReviewTarget.Shop) {
            if (guests.isNotEmpty() && (guests.toIntOrNull() == null || guests.toInt() <= 0)) {
                error = "用餐人数必须为正整数"
                return
            }
            if (total.isNotEmpty() && (total.toDoubleOrNull() == null || total.toDouble() < 0.0)) {
                error = "总价不能为负数"
                return
            }
        }
        saving = true
        error = null
        scope.launch {
            try {
                when (target) {
                    is ReviewTarget.Dish -> {
                        app.api.upload(
                            path = "/api/recipes",
                            fields = mapOf(
                                "dish_id" to target.id.toString(),
                                "name" to target.name,
                                "rating" to rating.toString(),
                                "comment" to comment,
                            ),
                            image = photoBytes,
                        )
                    }
                    is ReviewTarget.Shop -> {
                        val fields = mutableMapOf(
                            "rating" to rating.toString(),
                            "content" to comment,
                            "guests" to guests,
                            "total_price" to total,
                        )
                        if (removeImage) fields["remove_image"] = "1"
                        app.api.upload(
                            path = "/api/shops/${target.id}/reviews",
                            fields = fields,
                            image = photoBytes,
                        )
                    }
                }
                app.postNotice(
                    if (isEdit) "评价修改已提交审核，审核期间原评价保持不变" else "评价已提交审核，通过后公开",
                )
                onSaved()
            } catch (e: Exception) {
                error = e.message ?: "提交失败，请重试"
            } finally {
                saving = false
            }
        }
    }

    Dialog(
        onDismissRequest = { if (!saving) { if (hasDraft) showDiscard = true else onDismiss() } },
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Scaffold(
            topBar = {
                TopAppBar(
                    title = { Text(if (isEdit) "修改评价" else "写评价") },
                    navigationIcon = {
                        IconButton(
                            onClick = { if (hasDraft) showDiscard = true else onDismiss() },
                            enabled = !saving,
                        ) {
                            Icon(Icons.Rounded.Close, contentDescription = "关闭")
                        }
                    },
                    actions = {
                        Button(
                            onClick = ::submit,
                            enabled = !saving && rating in 1..5 && comment.length <= 500,
                            modifier = Modifier.padding(end = 8.dp),
                        ) {
                            Text(if (saving) "提交中…" else "提交审核")
                        }
                    },
                )
            },
        ) { innerPadding ->
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
                    .imePadding()
                    .verticalScroll(rememberScrollState())
                    .padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Text(targetName, style = MaterialTheme.typography.titleLarge)

                Surface(
                    color = MaterialTheme.colorScheme.surfaceContainerLow,
                    shape = MaterialTheme.shapes.large,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text("评分（必选）", style = MaterialTheme.typography.titleSmall)
                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            (1..5).forEach { star ->
                                IconButton(onClick = { rating = star }) {
                                    Icon(
                                        imageVector = if (star <= rating) Icons.Rounded.Star else Icons.Rounded.StarBorder,
                                        contentDescription = "$star 星",
                                        tint = if (star <= rating) Color(0xFFE69500) else MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.size(34.dp),
                                    )
                                }
                            }
                        }
                    }
                }

                OutlinedTextField(
                    value = comment,
                    onValueChange = { comment = it },
                    label = { Text("分享你的感受（可选，最多 500 字）") },
                    minLines = 4,
                    maxLines = 10,
                    isError = comment.length > 500,
                    supportingText = { Text("${comment.length} / 500") },
                    modifier = Modifier.fillMaxWidth(),
                )

                if (target is ReviewTarget.Shop) {
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        OutlinedTextField(
                            value = guests,
                            onValueChange = { guests = it },
                            label = { Text("用餐人数（可选）") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = total,
                            onValueChange = { total = it },
                            label = { Text("总价（元，可选）") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }

                PhotoPickerField(
                    imageBytes = photoBytes,
                    onImageChanged = { photoBytes = it },
                    label = "添加评价配图（最大 2 MB）",
                )

                if (isEdit && existing["image_url"].string.isNotEmpty()) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("移除原评价的图片", style = MaterialTheme.typography.bodyLarge)
                        Switch(checked = removeImage, onCheckedChange = { removeImage = it })
                    }
                }

                Text(
                    text = "图片在审核通过后公开；提交失败会保留本次输入。",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )

                error?.let {
                    Surface(color = MaterialTheme.colorScheme.errorContainer, shape = MaterialTheme.shapes.medium) {
                        Text(
                            it,
                            color = MaterialTheme.colorScheme.onErrorContainer,
                            modifier = Modifier.padding(14.dp),
                        )
                    }
                }
            }
        }
    }

    if (showDiscard) {
        AlertDialog(
            onDismissRequest = { showDiscard = false },
            title = { Text("放弃本次评价草稿？") },
            confirmButton = {
                Button(onClick = { showDiscard = false; onDismiss() }) { Text("放弃草稿") }
            },
            dismissButton = {
                TextButton(onClick = { showDiscard = false }) { Text("继续编辑") }
            },
        )
    }
}

@Composable
internal fun SimpleDropdownField(
    label: String,
    value: String,
    options: List<Pair<String, String>>,
    modifier: Modifier = Modifier,
    onValueChange: (String) -> Unit,
) {
    var expanded by remember { mutableStateOf(false) }
    val selectedText = options.firstOrNull { it.first == value }?.second ?: value
    ExposedDropdownMenuBox(
        expanded = expanded,
        onExpandedChange = { expanded = !expanded },
        modifier = modifier,
    ) {
        OutlinedTextField(
            value = selectedText,
            onValueChange = {},
            readOnly = true,
            label = { Text(label) },
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded) },
            modifier = Modifier
                .fillMaxWidth()
                .menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable),
        )
        ExposedDropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            options.forEach { (k, l) ->
                DropdownMenuItem(
                    text = { Text(l) },
                    onClick = {
                        onValueChange(k)
                        expanded = false
                    },
                )
            }
        }
    }
}

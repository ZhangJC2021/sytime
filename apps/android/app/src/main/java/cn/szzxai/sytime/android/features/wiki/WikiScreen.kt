package cn.szzxai.sytime.android.features.wiki

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.rounded.MenuBook
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.automirrored.rounded.Toc
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AddPhotoAlternate
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.CreateNewFolder
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Shuffle
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonGroupDefaults
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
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
import androidx.compose.material3.VerticalDivider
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import cn.szzxai.sytime.android.core.ApiError
import cn.szzxai.sytime.android.core.AppRoute
import cn.szzxai.sytime.android.core.AppState
import cn.szzxai.sytime.android.core.JsonValue
import cn.szzxai.sytime.android.core.SytimeApiClient
import cn.szzxai.sytime.android.core.SytimeDate
import cn.szzxai.sytime.android.features.food.SimpleDropdownField
import cn.szzxai.sytime.android.ui.components.ApiContent
import cn.szzxai.sytime.android.ui.components.FormFieldKind
import cn.szzxai.sytime.android.ui.components.FormFieldSpec
import cn.szzxai.sytime.android.ui.components.InboxActionButton
import cn.szzxai.sytime.android.ui.components.MarkdownBlockItem
import cn.szzxai.sytime.android.ui.components.MarkdownBlockKind
import cn.szzxai.sytime.android.ui.components.NativeFormDialog
import cn.szzxai.sytime.android.ui.components.NativeFormRequest
import cn.szzxai.sytime.android.ui.components.NativeMarkdownParser
import cn.szzxai.sytime.android.ui.components.NativeMarkdownView
import cn.szzxai.sytime.android.ui.components.NativeTextDiff
import cn.szzxai.sytime.android.ui.components.PersonRow
import cn.szzxai.sytime.android.ui.components.SytimeEmptyState
import cn.szzxai.sytime.android.ui.components.SytimeSubScreenTopBar
import cn.szzxai.sytime.android.ui.components.WikiMaintenancePreset
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.net.URI

private const val WIKI_NEW_ENTRY_TEMPLATE =
    "## 正文\n\n在这里介绍词条的背景、内容或使用指南。\n\n## 参考资料\n\n<!-- 在这里添加参考资料，例如：- [资料名称](https://example.com)。此模板可自由修改或删除。 -->\n"

private fun resolveWikiHomeEntryId(data: JsonValue): Int? {
    val homeId = data["home_entry_id"].int
    if (!data["home_entry_id"].isNull && homeId > 0) return homeId
    val entries = data["entries"].array
    entries.firstOrNull { it["title"].string == "欢迎来到苏州中学" && it["folder_id"].isNull }
        ?.let { return it["id"].int }
    entries.firstOrNull { it["title"].string == "欢迎来到苏州中学" }
        ?.let { return it["id"].int }
    entries.firstOrNull { it["folder_id"].isNull }
        ?.let { return it["id"].int }
    return null
}

private fun wikiFolderDisplayName(folders: List<JsonValue>, folderId: String): String {
    if (folderId.isEmpty()) return "根目录（顶层词条）"
    val target = folders.firstOrNull { it.id == folderId } ?: return "根目录（顶层词条）"
    val parent = if (!target["parent_id"].isNull) {
        folders.firstOrNull { it.id == target["parent_id"].string }
    } else {
        null
    }
    return if (parent != null) "${parent["name"].string} / ${target["name"].string}" else target["name"].string
}

@Composable
private fun WikiTopBar(
    app: AppState,
    title: String,
    onBack: (() -> Unit)?,
    onNavigate: (AppRoute) -> Unit,
    leadingAction: (@Composable () -> Unit)? = null,
    actions: @Composable () -> Unit = {},
) {
    if (onBack != null) {
        SytimeSubScreenTopBar(
            title = title,
            onBack = onBack,
            actions = { actions() },
        )
    } else {
        TopAppBar(
            title = { Text(title) },
            navigationIcon = { leadingAction?.invoke() },
            actions = {
                actions()
                InboxActionButton(app = app, onNavigate = onNavigate)
            },
        )
    }
}

@Composable
fun WikiScreen(
    app: AppState,
    initialQuery: String = "",
    onBack: (() -> Unit)? = null,
    onNavigate: (AppRoute) -> Unit,
) {
    var selectedEntryId by rememberSaveable { mutableStateOf<Int?>(null) }

    if (initialQuery.isNotBlank() && selectedEntryId == null) {
        WikiSearchFallbackScreen(
            app = app,
            initialQuery = initialQuery,
            onBack = onBack,
            onNavigate = onNavigate,
        )
        return
    }

    var resolvedHomeChecked by remember { mutableStateOf(false) }
    var homeEntryId by rememberSaveable { mutableStateOf<Int?>(null) }
    var loadError by remember { mutableStateOf<String?>(null) }
    var reloadKey by remember { mutableIntStateOf(0) }

    LaunchedEffect(reloadKey, app.sessionRevision) {
        loadError = null
        try {
            val data = app.api.request("/api/wiki", authenticated = false)
            homeEntryId = resolveWikiHomeEntryId(data)
            resolvedHomeChecked = true
        } catch (e: Exception) {
            loadError = e.message ?: "无法加载校园百科"
            resolvedHomeChecked = true
        }
    }

    val activeId = selectedEntryId ?: homeEntryId
    when {
        activeId != null -> {
            WikiArticleScaffold(
                app = app,
                entryId = activeId,
                onBack = onBack,
                onSelectEntry = { selectedEntryId = it },
                onNavigate = onNavigate,
            )
        }
        !resolvedHomeChecked -> {
            Scaffold(topBar = { WikiTopBar(app = app, title = "校园 Wiki", onBack = onBack, onNavigate = onNavigate) }) { innerPadding ->
                Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
                    ApiContent(app = app, path = "/api/wiki", authenticated = false) { _, _ -> }
                }
            }
        }
        loadError != null -> {
            Scaffold(topBar = { WikiTopBar(app = app, title = "校园 Wiki", onBack = onBack, onNavigate = onNavigate) }) { innerPadding ->
                Box(
                    modifier = Modifier.fillMaxSize().padding(innerPadding),
                    contentAlignment = Alignment.Center,
                ) {
                    SytimeEmptyState(
                        title = "暂时无法加载",
                        description = loadError ?: "",
                        icon = Icons.AutoMirrored.Rounded.MenuBook,
                        actionLabel = "重试",
                        onAction = {
                            resolvedHomeChecked = false
                            reloadKey++
                        },
                    )
                }
            }
        }
        else -> {
            WikiSearchFallbackScreen(
                app = app,
                initialQuery = "",
                onBack = onBack,
                onNavigate = onNavigate,
            )
        }
    }
}

@Composable
private fun WikiSearchFallbackScreen(
    app: AppState,
    initialQuery: String,
    onBack: (() -> Unit)?,
    onNavigate: (AppRoute) -> Unit,
) {
    var query by rememberSaveable(initialQuery) { mutableStateOf(initialQuery) }
    var search by rememberSaveable(initialQuery) { mutableStateOf(initialQuery) }
    var folderId by rememberSaveable { mutableStateOf("") }
    val scope = rememberCoroutineScope()

    LaunchedEffect(query) {
        delay(250L)
        search = query.trim()
    }

    val path = remember(search, folderId) {
        SytimeApiClient.path("/api/wiki", mapOf("q" to search, "folder" to folderId))
    }

    Scaffold(
        topBar = {
            WikiTopBar(
                app = app,
                title = "校园 Wiki",
                onBack = onBack,
                onNavigate = onNavigate,
                actions = {
                    IconButton(
                        onClick = {
                            scope.launch {
                                try {
                                    val res = app.api.request("/api/wiki/random", authenticated = false)
                                    val rid = res["id"].int
                                    if (rid > 0) onNavigate(AppRoute.WikiEntry(rid))
                                } catch (e: Exception) {
                                    app.postNotice(e.message ?: "暂无随机词条")
                                }
                            }
                        },
                    ) {
                        Icon(Icons.Rounded.Shuffle, contentDescription = "随便看看")
                    }
                },
            )
        },
        floatingActionButton = {
            if (app.isStudent) {
                ExtendedFloatingActionButton(
                    onClick = { onNavigate(AppRoute.WikiEditor(null)) },
                    icon = { Icon(Icons.Rounded.Edit, contentDescription = null) },
                    text = { Text("新建词条") },
                )
            }
        },
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                placeholder = { Text("搜索标题、别名、内容或拼音") },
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
                    .padding(horizontal = 16.dp, vertical = 8.dp),
            )

            Box(modifier = Modifier.weight(1f)) {
                ApiContent(app = app, path = path, authenticated = false) { data, _ ->
                    val folders = data["folders"].array
                    val entries = data["entries"].array

                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 92.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        item("folder_picker") {
                            val folderOptions = listOf("" to "全部分区（${data["total"].int}）") +
                                folders.map { item ->
                                    val prefix = if (item["parent_id"].isNull) "" else "　└ "
                                    item.id to "$prefix${item["name"].string}（${item["count"].int}）"
                                }
                            SimpleDropdownField(
                                label = "百科目录",
                                value = folderId,
                                options = folderOptions,
                                onValueChange = { folderId = it },
                            )
                        }

                        item("entries_hdr") {
                            Text(
                                text = if (search.isEmpty()) "公开词条" else "“$search”的搜索结果",
                                style = MaterialTheme.typography.titleMedium,
                                color = MaterialTheme.colorScheme.primary,
                            )
                        }

                        if (entries.isEmpty()) {
                            item("empty") {
                                SytimeEmptyState(
                                    title = if (search.isEmpty()) "此处暂无公开词条" else "未找到相关词条",
                                    description = "可清除搜索关键词或返回全部分区浏览。",
                                    icon = Icons.AutoMirrored.Rounded.MenuBook,
                                    actionLabel = if (search.isNotEmpty() || folderId.isNotEmpty()) "返回全部分区" else null,
                                    onAction = if (search.isNotEmpty() || folderId.isNotEmpty()) {
                                        {
                                            query = ""
                                            search = ""
                                            folderId = ""
                                        }
                                    } else {
                                        null
                                    },
                                )
                            }
                        } else {
                            items(entries, key = { "ent_${it.id}" }) { entry ->
                                WikiEntryCard(entry = entry, onClick = { onNavigate(AppRoute.WikiEntry(entry["id"].int)) })
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun WikiEntryCard(entry: JsonValue, onClick: () -> Unit) {
    val breadcrumb = entry["path"].array.joinToString(" › ") { it["name"].string }
    ElevatedCard(
        onClick = onClick,
        shape = MaterialTheme.shapes.large,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(entry["title"].string, style = MaterialTheme.typography.titleMedium)
            if (breadcrumb.isNotEmpty()) {
                Text(
                    breadcrumb,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
            val snippet = entry["snippet"].string
            if (snippet.isNotEmpty()) {
                Text(
                    snippet,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 3,
                )
            }
        }
    }
}

@Composable
fun WikiEntryScreen(
    app: AppState,
    entryId: Int,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    var activeId by rememberSaveable(entryId) { mutableIntStateOf(entryId) }
    WikiArticleScaffold(
        app = app,
        entryId = activeId,
        onBack = onBack,
        onSelectEntry = { activeId = it },
        onNavigate = onNavigate,
    )
}

@Composable
private fun WikiArticleScaffold(
    app: AppState,
    entryId: Int,
    onBack: (() -> Unit)?,
    onSelectEntry: (Int) -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    var showDirectory by remember { mutableStateOf(false) }
    var showDesktopSidebar by rememberSaveable { mutableStateOf(true) }
    var directoryInitialSearch by remember { mutableStateOf(false) }
    var showToc by remember { mutableStateOf(false) }
    var currentEntry by remember(entryId) { mutableStateOf(JsonValue.NULL) }
    var headings by remember(entryId) { mutableStateOf<List<Triple<Int, String, Int>>>(emptyList()) }
    var footnoteListIndex by remember(entryId) { mutableIntStateOf(-1) }

    val linkColor = MaterialTheme.colorScheme.primary
    val codeBg = MaterialTheme.colorScheme.surfaceContainerHighest
    fun handleMarkdownLink(url: String) {
        if (url.startsWith("sytime-fn://def/")) {
            val targetIdx = footnoteListIndex
            if (targetIdx >= 0) {
                scope.launch { listState.animateScrollToItem(targetIdx) }
            }
            return
        }
        val parsedHost = runCatching { URI(url).host }.getOrNull()
        val apiHost = runCatching { URI(app.origin).host }.getOrNull()
        if (parsedHost == null || parsedHost == apiHost || url.startsWith("sytime://")) {
            val route = AppRoute.parse(url)
            if (route is AppRoute.WikiEntry) {
                onSelectEntry(route.id)
                return
            }
            if (route != null) {
                onNavigate(route)
                return
            }
        }
        if (url.startsWith("https://") || url.startsWith("http://")) {
            app.openExternalUrl(context, url)
        }
    }

    BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
        val isWide = maxWidth >= 768.dp
        val showInlineOutline = maxWidth >= 960.dp

        Scaffold(
            topBar = {
                WikiTopBar(
                    app = app,
                    title = "校园 Wiki",
                    onBack = onBack,
                    onNavigate = onNavigate,
                    leadingAction = if (isWide && onBack == null) {
                        {
                            IconButton(onClick = { showDesktopSidebar = !showDesktopSidebar }) {
                                Icon(
                                    Icons.AutoMirrored.Rounded.MenuBook,
                                    contentDescription = if (showDesktopSidebar) "收起百科目录" else "展开百科目录",
                                )
                            }
                        }
                    } else {
                        null
                    },
                    actions = {
                        if (isWide && onBack != null) {
                            IconButton(onClick = { showDesktopSidebar = !showDesktopSidebar }) {
                                Icon(
                                    Icons.AutoMirrored.Rounded.MenuBook,
                                    contentDescription = if (showDesktopSidebar) "收起百科目录" else "展开百科目录",
                                )
                            }
                        }
                        if (isWide && !showInlineOutline && headings.isNotEmpty()) {
                            IconButton(onClick = { showToc = true }) {
                                Icon(Icons.AutoMirrored.Rounded.Toc, contentDescription = "本页大纲")
                            }
                        }
                        if (app.isStudent && !currentEntry.isNull) {
                            val autoLocked = currentEntry["auto_locked"].flag
                            val manualLocked = currentEntry["manual_locked"].flag
                            val canEdit = !autoLocked && (!manualLocked || app.isOperator)
                            IconButton(
                                onClick = {
                                    if (canEdit) {
                                        onNavigate(AppRoute.WikiEditor(entryId))
                                    } else {
                                        val reason = when {
                                            manualLocked && autoLocked ->
                                                "暂时无法编辑：词条已手动锁定（${currentEntry["lock_reason"].string}），且同时有一条修改正在等待审核"
                                            manualLocked ->
                                                "暂时无法编辑：词条已手动锁定（${currentEntry["lock_reason"].string}）"
                                            else ->
                                                "暂时无法编辑：该词条的修改正在审核中，审核完成后即可重新编辑"
                                        }
                                        app.postNotice(reason)
                                    }
                                },
                            ) {
                                Icon(Icons.Rounded.Edit, contentDescription = "编辑此页")
                            }
                        }
                        if (app.isStaff && !currentEntry.isNull) {
                            IconButton(onClick = { onNavigate(AppRoute.WikiEntryManage(entryId)) }) {
                                Icon(Icons.Rounded.Settings, contentDescription = "管理词条")
                            }
                        }
                    },
                )
            },
        ) { innerPadding ->
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding),
            ) {
                if (!isWide) {
                    Surface(
                        color = MaterialTheme.colorScheme.surface,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 8.dp, vertical = 2.dp),
                                horizontalArrangement = Arrangement.spacedBy(2.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                TextButton(
                                    onClick = {
                                        directoryInitialSearch = false
                                        showDirectory = true
                                    },
                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                                ) {
                                    Icon(
                                        Icons.AutoMirrored.Rounded.MenuBook,
                                        contentDescription = null,
                                        modifier = Modifier.size(18.dp),
                                    )
                                    Spacer(Modifier.width(6.dp))
                                    Text("百科目录", color = MaterialTheme.colorScheme.onSurface)
                                }
                                Spacer(Modifier.weight(1f))
                                TextButton(
                                    onClick = {
                                        directoryInitialSearch = true
                                        showDirectory = true
                                    },
                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                                ) {
                                    Icon(
                                        Icons.Rounded.Search,
                                        contentDescription = null,
                                        modifier = Modifier.size(18.dp),
                                    )
                                    Spacer(Modifier.width(6.dp))
                                    Text("搜索", color = MaterialTheme.colorScheme.onSurface)
                                }
                                if (headings.isNotEmpty()) {
                                    TextButton(
                                        onClick = { showToc = true },
                                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                                    ) {
                                        Icon(
                                            Icons.AutoMirrored.Rounded.Toc,
                                            contentDescription = null,
                                            modifier = Modifier.size(18.dp),
                                        )
                                        Spacer(Modifier.width(6.dp))
                                        Text("本页大纲", color = MaterialTheme.colorScheme.onSurface)
                                    }
                                }
                            }
                            HorizontalDivider()
                        }
                    }
                }

                Row(modifier = Modifier.weight(1f).fillMaxWidth()) {
                    if (isWide && showDesktopSidebar) {
                        WikiDirectoryInlineSidebar(
                            app = app,
                            currentEntryId = entryId,
                            onSelectEntry = { targetId ->
                                onSelectEntry(targetId)
                                scope.launch { listState.scrollToItem(0) }
                            },
                            onCreateNew = { onNavigate(AppRoute.WikiEditor(null)) },
                            modifier = Modifier
                                .width(256.dp)
                                .fillMaxHeight(),
                        )
                        VerticalDivider()
                    }

                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight(),
                        contentAlignment = Alignment.TopCenter,
                    ) {
                        ApiContent(app = app, path = "/api/wiki/entries/$entryId", authenticated = false) { data, _ ->
                            val entry = data["entry"]
                            currentEntry = entry
                            val doc = remember(entry["markdown"].string) {
                                NativeMarkdownParser.parseDocument(entry["markdown"].string)
                            }
                            footnoteListIndex = if (doc.footnotes.isNotEmpty()) 1 + doc.blocks.size else -1
                            headings = remember(doc) {
                                doc.blocks.mapIndexedNotNull { idx, b ->
                                    val k = b.kind
                                    if (k is MarkdownBlockKind.Heading) Triple(idx, b.text, k.level) else null
                                }
                            }

                            val breadcrumb = entry["path"].array.joinToString(" › ") { it["name"].string }
                            val aliases = entry["aliases"].array.map { it.string }
                            val sources = entry["sources"].array.map { it.string }
                            val contributors = entry["contributors"].array
                            val prev = data["previous"]
                            val next = data["next"]

                            LazyColumn(
                                state = listState,
                                modifier = Modifier
                                    .widthIn(max = 840.dp)
                                    .fillMaxSize(),
                                contentPadding = PaddingValues(if (isWide) 28.dp else 20.dp),
                                verticalArrangement = Arrangement.spacedBy(14.dp),
                            ) {
                        item("header") {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                if (breadcrumb.isNotEmpty()) {
                                    Text(
                                        breadcrumb,
                                        style = MaterialTheme.typography.labelMedium,
                                        color = MaterialTheme.colorScheme.primary,
                                    )
                                }
                                Text(entry["title"].string, style = MaterialTheme.typography.headlineLarge)
                                if (aliases.isNotEmpty()) {
                                    Text(
                                        "别名：${aliases.joinToString("、")}",
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                Text(
                                    "最近审核通过：${SytimeDate.display(entry["updated_at"])}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                if (entry["manual_locked"].flag || entry["auto_locked"].flag) {
                                    Surface(
                                        color = MaterialTheme.colorScheme.tertiaryContainer,
                                        shape = MaterialTheme.shapes.medium,
                                        modifier = Modifier.fillMaxWidth(),
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(12.dp),
                                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Icon(Icons.Rounded.Lock, contentDescription = null)
                                            Text(
                                                text = if (entry["auto_locked"].flag) {
                                                    "该词条的修改正在审核中，暂不可发起新的编辑申请"
                                                } else {
                                                    entry.text("lock_reason", "词条已被管理员手动锁定")
                                                },
                                                style = MaterialTheme.typography.bodySmall,
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        items(doc.blocks.indices.toList(), key = { "blk_${entryId}_$it" }) { idx ->
                            MarkdownBlockItem(
                                app = app,
                                block = doc.blocks[idx],
                                linkColor = linkColor,
                                codeBg = codeBg,
                                onOpenUrl = ::handleMarkdownLink,
                                onNavigate = onNavigate,
                            )
                        }

                        if (doc.footnotes.isNotEmpty()) {
                            item("footnotes") {
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    HorizontalDivider()
                                    Text("注释", style = MaterialTheme.typography.titleMedium)
                                    doc.footnotes.forEach { fn ->
                                        val refBlockIdx = doc.blocks.indexOfLast { it.id <= fn.refLineIndex }.coerceAtLeast(0)
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                            verticalAlignment = Alignment.Top,
                                        ) {
                                            Text(
                                                "[${fn.number}]",
                                                style = MaterialTheme.typography.bodySmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            )
                                            Text(
                                                fn.text,
                                                style = MaterialTheme.typography.bodySmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                modifier = Modifier.weight(1f),
                                            )
                                            TextButton(
                                                onClick = {
                                                    scope.launch { listState.animateScrollToItem(refBlockIdx + 1) }
                                                },
                                                contentPadding = PaddingValues(horizontal = 6.dp, vertical = 0.dp),
                                            ) {
                                                Text("↩ 返回", style = MaterialTheme.typography.labelSmall)
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        if (sources.isNotEmpty()) {
                            item("sources") {
                                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    HorizontalDivider()
                                    Text("参考来源", style = MaterialTheme.typography.titleMedium)
                                    sources.forEach { src ->
                                        if (src.startsWith("http://") || src.startsWith("https://")) {
                                            TextButton(
                                                onClick = { app.openExternalUrl(context, src) },
                                                contentPadding = PaddingValues(0.dp),
                                            ) {
                                                Text(src, style = MaterialTheme.typography.bodySmall)
                                                Spacer(Modifier.width(4.dp))
                                                Icon(Icons.AutoMirrored.Rounded.OpenInNew, contentDescription = null, modifier = Modifier.size(14.dp))
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        if (contributors.isNotEmpty()) {
                            item("contributors") {
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    HorizontalDivider()
                                    Text("共同贡献", style = MaterialTheme.typography.titleMedium)
                                    contributors.forEach { person ->
                                        PersonRow(
                                            app = app,
                                            user = person,
                                            onClick = {
                                                val uid = person["user_id"].int
                                                if (uid > 0) onNavigate(AppRoute.Profile(uid))
                                            },
                                        )
                                    }
                                }
                            }
                        }

                        item("footer_nav") {
                            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                HorizontalDivider()
                                FilledTonalButton(
                                    onClick = {
                                        onNavigate(AppRoute.WikiHistory(entryId, entry["current_revision_id"].int))
                                    },
                                ) {
                                    Icon(Icons.Rounded.History, contentDescription = null, modifier = Modifier.size(18.dp))
                                    Spacer(Modifier.width(8.dp))
                                    Text("查看修订历史")
                                }
                                if (!prev.isNull) {
                                    OutlinedCard(
                                        onClick = { onSelectEntry(prev["id"].int) },
                                        modifier = Modifier.fillMaxWidth(),
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth().padding(14.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                                        ) {
                                            Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = null, modifier = Modifier.size(18.dp))
                                            Column {
                                                Text("上一篇", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                                Text(prev["title"].string, style = MaterialTheme.typography.titleSmall)
                                            }
                                        }
                                    }
                                }
                                if (!next.isNull) {
                                    OutlinedCard(
                                        onClick = { onSelectEntry(next["id"].int) },
                                        modifier = Modifier.fillMaxWidth(),
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth().padding(14.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                        ) {
                                            Column {
                                                Text("下一篇", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                                Text(next["title"].string, style = MaterialTheme.typography.titleSmall)
                                            }
                                            Icon(Icons.AutoMirrored.Rounded.ArrowForward, contentDescription = null, modifier = Modifier.size(18.dp))
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

                    if (isWide && showInlineOutline && headings.isNotEmpty()) {
                        VerticalDivider()
                        LazyColumn(
                            modifier = Modifier
                                .width(204.dp)
                                .fillMaxHeight(),
                            contentPadding = PaddingValues(16.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            item("toc_title") {
                                Text(
                                    "本页大纲",
                                    style = MaterialTheme.typography.labelLarge,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(bottom = 6.dp),
                                )
                            }
                            items(headings, key = { "toc_${it.first}" }) { (blockIndex, headingText, level) ->
                                Text(
                                    text = headingText,
                                    style = if (level <= 2) MaterialTheme.typography.bodyMedium else MaterialTheme.typography.bodySmall,
                                    fontWeight = if (level <= 2) FontWeight.Medium else FontWeight.Normal,
                                    color = MaterialTheme.colorScheme.onSurface,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable {
                                            scope.launch { listState.animateScrollToItem(blockIndex + 1) }
                                        }
                                        .padding(
                                            start = ((level - 2).coerceAtLeast(0) * 12).dp,
                                            top = 4.dp,
                                            bottom = 4.dp,
                                        ),
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    if (showDirectory) {
        WikiDirectoryBottomSheet(
            app = app,
            currentEntryId = entryId,
            initialSearchOpen = directoryInitialSearch,
            onDismiss = { showDirectory = false },
            onSelectEntry = { targetId ->
                showDirectory = false
                onSelectEntry(targetId)
                scope.launch { listState.scrollToItem(0) }
            },
            onCreateNew = {
                showDirectory = false
                onNavigate(AppRoute.WikiEditor(null))
            },
        )
    }

    if (showToc) {
        ModalBottomSheet(onDismissRequest = { showToc = false }) {
            Column(modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp)) {
                Text("本页大纲", style = MaterialTheme.typography.titleLarge)
                Spacer(Modifier.height(10.dp))
                headings.forEach { (blockIndex, headingText, level) ->
                    ListItem(
                        headlineContent = {
                            Text(
                                text = headingText,
                                fontWeight = if (level <= 2) FontWeight.Medium else FontWeight.Normal,
                                modifier = Modifier.padding(start = ((level - 2).coerceAtLeast(0) * 14).dp),
                            )
                        },
                        modifier = Modifier.clickable {
                            showToc = false
                            scope.launch { listState.animateScrollToItem(blockIndex + 1) }
                        },
                    )
                }
                Spacer(Modifier.height(20.dp))
            }
        }
    }
}

@Composable
private fun WikiDirectoryInlineSidebar(
    app: AppState,
    currentEntryId: Int,
    onSelectEntry: (Int) -> Unit,
    onCreateNew: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val scope = rememberCoroutineScope()
    var query by remember { mutableStateOf("") }
    var debounced by remember { mutableStateOf("") }
    var expandedFolders by remember { mutableStateOf<Set<Int>>(emptySet()) }
    var initializedExpanded by remember { mutableStateOf(false) }

    LaunchedEffect(query) {
        delay(220L)
        debounced = query.trim()
    }

    val apiPath = remember(debounced) {
        if (debounced.isEmpty()) "/api/wiki" else SytimeApiClient.path("/api/wiki", mapOf("q" to debounced))
    }

    Surface(
        color = MaterialTheme.colorScheme.surfaceContainerLowest,
        modifier = modifier,
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                placeholder = { Text("搜索百科（支持拼音）", style = MaterialTheme.typography.bodySmall) },
                leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null, modifier = Modifier.size(18.dp)) },
                trailingIcon = {
                    if (query.isNotEmpty()) {
                        IconButton(onClick = { query = "" }) {
                            Icon(Icons.Rounded.Close, contentDescription = "清除搜索", modifier = Modifier.size(18.dp))
                        }
                    }
                },
                singleLine = true,
                shape = MaterialTheme.shapes.medium,
                modifier = Modifier.fillMaxWidth(),
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (app.isStudent) {
                    TextButton(
                        onClick = onCreateNew,
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                    ) {
                        Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("新建词条")
                    }
                }
                Spacer(Modifier.weight(1f))
                IconButton(
                    onClick = {
                        scope.launch {
                            try {
                                val res = app.api.request("/api/wiki/random", authenticated = false)
                                val rid = res["id"].int
                                if (rid > 0) onSelectEntry(rid)
                            } catch (e: Exception) {
                                app.postNotice(e.message ?: "暂无随机词条")
                            }
                        }
                    },
                ) {
                    Icon(Icons.Rounded.Shuffle, contentDescription = "随便看看", modifier = Modifier.size(18.dp))
                }
            }
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                ApiContent(app = app, path = apiPath, authenticated = false, enablePullToRefresh = false) { data, _ ->
                    val folders = data["folders"].array
                    val entries = data["entries"].array

                    LaunchedEffect(entries, currentEntryId) {
                        if (debounced.isEmpty()) {
                            val active = entries.firstOrNull { it["id"].int == currentEntryId }
                            if (active != null) {
                                val activePath = active["path"].array.map { it["id"].int }.toSet()
                                expandedFolders = if (!initializedExpanded) activePath else expandedFolders + activePath
                                initializedExpanded = true
                            }
                        }
                    }

                    if (debounced.isNotEmpty()) {
                        if (entries.isEmpty()) {
                            SytimeEmptyState(
                                title = "未找到相关词条",
                                description = "试试其他关键词、别名或拼音。",
                                icon = Icons.Rounded.Search,
                            )
                        } else {
                            LazyColumn(
                                modifier = Modifier.fillMaxSize(),
                                contentPadding = PaddingValues(bottom = 16.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                items(entries, key = { "side_srch_${it.id}" }) { entry ->
                                    DirectoryEntryRow(
                                        title = entry["title"].string,
                                        active = entry["id"].int == currentEntryId,
                                        indentDp = 0,
                                        onClick = { onSelectEntry(entry["id"].int) },
                                    )
                                }
                            }
                        }
                    } else {
                        val rootEntries = entries.filter { it["folder_id"].isNull }
                        val topFolders = folders.filter { it["parent_id"].isNull }
                        LazyColumn(
                            modifier = Modifier.fillMaxSize(),
                            contentPadding = PaddingValues(bottom = 16.dp),
                        ) {
                            items(rootEntries, key = { "side_root_${it.id}" }) { entry ->
                                DirectoryEntryRow(
                                    title = entry["title"].string,
                                    active = entry["id"].int == currentEntryId,
                                    indentDp = 0,
                                    onClick = { onSelectEntry(entry["id"].int) },
                                )
                            }
                            items(topFolders, key = { "side_fld_${it.id}" }) { top ->
                                DirectoryFolderTree(
                                    folder = top,
                                    allFolders = folders,
                                    allEntries = entries,
                                    currentEntryId = currentEntryId,
                                    expandedFolders = expandedFolders,
                                    indentDp = 0,
                                    onToggleFolder = { fid ->
                                        expandedFolders = if (fid in expandedFolders) expandedFolders - fid else expandedFolders + fid
                                    },
                                    onSelectEntry = onSelectEntry,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun WikiDirectoryBottomSheet(
    app: AppState,
    currentEntryId: Int,
    initialSearchOpen: Boolean,
    onDismiss: () -> Unit,
    onSelectEntry: (Int) -> Unit,
    onCreateNew: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var query by remember { mutableStateOf("") }
    var debounced by remember { mutableStateOf("") }
    var expandedFolders by remember { mutableStateOf<Set<Int>>(emptySet()) }
    var initializedExpanded by remember { mutableStateOf(false) }

    LaunchedEffect(query) {
        delay(220L)
        debounced = query.trim()
    }

    val apiPath = remember(debounced) {
        if (debounced.isEmpty()) "/api/wiki" else SytimeApiClient.path("/api/wiki", mapOf("q" to debounced))
    }

    ModalBottomSheet(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    if (initialSearchOpen && debounced.isEmpty()) "搜索与百科目录" else "百科目录",
                    style = MaterialTheme.typography.titleLarge,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    if (app.isStudent) {
                        FilledTonalButton(onClick = onCreateNew) {
                            Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("新建词条")
                        }
                    }
                    IconButton(
                        onClick = {
                            scope.launch {
                                try {
                                    val res = app.api.request("/api/wiki/random", authenticated = false)
                                    val rid = res["id"].int
                                    if (rid > 0) onSelectEntry(rid)
                                } catch (e: Exception) {
                                    app.postNotice(e.message ?: "暂无随机词条")
                                }
                            }
                        },
                    ) {
                        Icon(Icons.Rounded.Shuffle, contentDescription = "随便看看")
                    }
                }
            }

            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                placeholder = { Text("搜索标题、别名、正文或拼音") },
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
                modifier = Modifier.fillMaxWidth(),
            )

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(440.dp),
            ) {
                ApiContent(app = app, path = apiPath, authenticated = false, enablePullToRefresh = false) { data, _ ->
                    val folders = data["folders"].array
                    val entries = data["entries"].array

                    LaunchedEffect(entries, currentEntryId) {
                        if (!initializedExpanded && debounced.isEmpty()) {
                            initializedExpanded = true
                            val active = entries.firstOrNull { it["id"].int == currentEntryId }
                            if (active != null) {
                                expandedFolders = active["path"].array.map { it["id"].int }.toSet()
                            }
                        }
                    }

                    if (debounced.isNotEmpty()) {
                        if (entries.isEmpty()) {
                            SytimeEmptyState(
                                title = "未找到相关词条",
                                description = "试试其他关键词、别名或拼音首字母。",
                                icon = Icons.Rounded.Search,
                            )
                        } else {
                            LazyColumn(
                                modifier = Modifier.fillMaxSize(),
                                contentPadding = PaddingValues(bottom = 24.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                items(entries, key = { "srch_${it.id}" }) { entry ->
                                    WikiEntryCard(entry = entry, onClick = { onSelectEntry(entry["id"].int) })
                                }
                            }
                        }
                    } else {
                        val rootEntries = entries.filter { it["folder_id"].isNull }
                        val topFolders = folders.filter { it["parent_id"].isNull }
                        LazyColumn(
                            modifier = Modifier.fillMaxSize(),
                            contentPadding = PaddingValues(bottom = 24.dp),
                        ) {
                            items(rootEntries, key = { "root_${it.id}" }) { entry ->
                                DirectoryEntryRow(
                                    title = entry["title"].string,
                                    active = entry["id"].int == currentEntryId,
                                    indentDp = 0,
                                    onClick = { onSelectEntry(entry["id"].int) },
                                )
                            }
                            if (rootEntries.isNotEmpty() && topFolders.isNotEmpty()) {
                                item("sep") { HorizontalDivider(modifier = Modifier.padding(vertical = 6.dp)) }
                            }
                            items(topFolders, key = { "fld_${it.id}" }) { top ->
                                DirectoryFolderTree(
                                    folder = top,
                                    allFolders = folders,
                                    allEntries = entries,
                                    currentEntryId = currentEntryId,
                                    expandedFolders = expandedFolders,
                                    indentDp = 0,
                                    onToggleFolder = { fid ->
                                        expandedFolders = if (fid in expandedFolders) expandedFolders - fid else expandedFolders + fid
                                    },
                                    onSelectEntry = onSelectEntry,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DirectoryEntryRow(
    title: String,
    active: Boolean,
    indentDp: Int,
    onClick: () -> Unit,
) {
    Surface(
        color = if (active) MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f) else androidx.compose.ui.graphics.Color.Transparent,
        shape = MaterialTheme.shapes.medium,
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = indentDp.dp, top = 2.dp, bottom = 2.dp)
            .clickable(onClick = onClick),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                text = title,
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            if (active) {
                Icon(
                    Icons.Rounded.Check,
                    contentDescription = "当前词条",
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(16.dp),
                )
            }
        }
    }
}

@Composable
private fun DirectoryFolderTree(
    folder: JsonValue,
    allFolders: List<JsonValue>,
    allEntries: List<JsonValue>,
    currentEntryId: Int,
    expandedFolders: Set<Int>,
    indentDp: Int,
    onToggleFolder: (Int) -> Unit,
    onSelectEntry: (Int) -> Unit,
) {
    val fid = folder["id"].int
    val expanded = fid in expandedFolders
    val childEntries = allEntries.filter { it["folder_id"].int == fid }
    val subFolders = allFolders.filter { it["parent_id"].int == fid }

    Column(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = indentDp.dp)
                .clickable { onToggleFolder(fid) }
                .padding(horizontal = 10.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(
                imageVector = if (expanded) Icons.Rounded.ExpandMore else Icons.AutoMirrored.Rounded.KeyboardArrowRight,
                contentDescription = if (expanded) "收起" else "展开",
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(18.dp),
            )
            Text(
                text = folder["name"].string,
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.Medium,
                modifier = Modifier.weight(1f),
            )
            Text(
                text = "${folder["count"].int}",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        AnimatedVisibility(visible = expanded) {
            Column(modifier = Modifier.fillMaxWidth()) {
                if (childEntries.isEmpty() && subFolders.isEmpty()) {
                    Text(
                        text = "暂无公开词条",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(start = (indentDp + 36).dp, top = 4.dp, bottom = 6.dp),
                    )
                } else {
                    childEntries.forEach { entry ->
                        DirectoryEntryRow(
                            title = entry["title"].string,
                            active = entry["id"].int == currentEntryId,
                            indentDp = indentDp + 24,
                            onClick = { onSelectEntry(entry["id"].int) },
                        )
                    }
                    subFolders.forEach { sub ->
                        DirectoryFolderTree(
                            folder = sub,
                            allFolders = allFolders,
                            allEntries = allEntries,
                            currentEntryId = currentEntryId,
                            expandedFolders = expandedFolders,
                            indentDp = indentDp + 16,
                            onToggleFolder = onToggleFolder,
                            onSelectEntry = onSelectEntry,
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun WikiEditorScreen(
    app: AppState,
    entryId: Int?,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val isNew = entryId == null
    val draftKey = "wiki_${app.origin}_${app.user.id}_${entryId ?: "new"}"

    var title by remember { mutableStateOf("") }
    var folderId by remember { mutableStateOf("") }
    var markdownField by remember { mutableStateOf(TextFieldValue("")) }
    var aliases by remember { mutableStateOf("") }
    var summary by remember { mutableStateOf("") }
    var uploadedImages by remember { mutableStateOf<List<String>>(emptyList()) }
    var previewMode by remember { mutableStateOf(false) }
    var wideMode by remember { mutableIntStateOf(0) } // 0 = split, 1 = edit, 2 = preview
    var showSettings by remember { mutableStateOf(false) }
    var showTemplateSheet by remember { mutableStateOf(false) }
    var showSubmitDialog by remember { mutableStateOf(false) }
    var initialized by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var uploadingImage by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var conflictId by remember { mutableStateOf<Int?>(null) }
    var baseRevision by remember { mutableStateOf(JsonValue.NULL) }
    var currentRevision by remember { mutableStateOf(JsonValue.NULL) }
    var folders by remember { mutableStateOf<List<JsonValue>>(emptyList()) }
    var showLeaveDialog by remember { mutableStateOf(false) }

    fun persistDraft() {
        val draftObj = JsonValue.ofObject(
            mapOf(
                "title" to JsonValue.ofString(title),
                "folder_id" to JsonValue.ofString(folderId),
                "markdown" to JsonValue.ofString(markdownField.text),
                "aliases" to JsonValue.ofString(aliases),
                "summary" to JsonValue.ofString(summary),
                "images" to JsonValue.ofArray(uploadedImages.map { JsonValue.ofString(it) }),
                "base_revision_id" to baseRevision,
            ),
        )
        app.saveDraft(draftKey, draftObj.toJsonString())
    }

    fun insertAtSelection(prefix: String, placeholder: String = "", suffix: String = "") {
        val text = markdownField.text
        val start = markdownField.selection.min.coerceIn(0, text.length)
        val end = markdownField.selection.max.coerceIn(start, text.length)
        val selected = text.substring(start, end)
        val inner = selected.ifEmpty { placeholder }
        val replacement = "$prefix$inner$suffix"
        val updated = text.substring(0, start) + replacement + text.substring(end)
        val cursorPos = start + replacement.length
        markdownField = TextFieldValue(updated, TextRange(cursorPos))
    }

    fun insertAtTop(snippet: String) {
        val trimmed = markdownField.text.trimStart('\n')
        val updated = if (trimmed.isBlank()) "$snippet\n" else "$snippet\n\n$trimmed"
        markdownField = TextFieldValue(updated, TextRange(snippet.length))
    }

    val imagePicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia(),
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        uploadingImage = true
        error = null
        scope.launch {
            try {
                val jpegBytes = withContext(Dispatchers.IO) {
                    val stream = context.contentResolver.openInputStream(uri)
                        ?: throw IllegalStateException("无法读取所选图片")
                    val bmp = stream.use { BitmapFactory.decodeStream(it) }
                        ?: throw IllegalStateException("图片格式不支持或已损坏")
                    val maxDim = maxOf(bmp.width, bmp.height).coerceAtLeast(1)
                    val ratio = minOf(1f, 1600f / maxDim)
                    val target = if (ratio < 1f) {
                        Bitmap.createScaledBitmap(
                            bmp,
                            (bmp.width * ratio).toInt().coerceAtLeast(1),
                            (bmp.height * ratio).toInt().coerceAtLeast(1),
                            true,
                        )
                    } else {
                        bmp
                    }
                    val out = ByteArrayOutputStream()
                    target.compress(Bitmap.CompressFormat.JPEG, 80, out)
                    val bytes = out.toByteArray()
                    if (bytes.size > 2 * 1024 * 1024) {
                        throw IllegalStateException("图片超过 2 MB 限制")
                    }
                    bytes
                }
                val res = app.api.upload("/api/wiki/images", emptyMap(), image = jpegBytes)
                val id = res["id"].string
                val url = res["url"].string
                if (id.isNotEmpty()) uploadedImages = uploadedImages + id
                insertAtSelection("\n![配图]($url)\n")
                app.postNotice("配图已上传并插入正文")
            } catch (e: Exception) {
                error = e.message ?: "上传失败"
            } finally {
                uploadingImage = false
            }
        }
    }

    LaunchedEffect(entryId) {
        if (initialized) return@LaunchedEffect
        runCatching {
            folders = app.api.request("/api/wiki", authenticated = false)["folders"].array
        }
        var entry = JsonValue.NULL
        if (entryId != null) {
            runCatching {
                entry = app.api.request("/api/wiki/entries/$entryId")["entry"]
                currentRevision = entry["current_revision_id"]
            }
        }
        val savedRaw = app.readDraft(draftKey)
        val saved = savedRaw?.let { JsonValue.parse(it) } ?: JsonValue.NULL
        if (!saved.isNull) {
            title = saved["title"].string
            folderId = saved["folder_id"].string
            markdownField = TextFieldValue(saved["markdown"].string)
            aliases = saved["aliases"].string
            summary = saved["summary"].string
            uploadedImages = saved["images"].array.map { it.string }
            baseRevision = saved["base_revision_id"]
            if (entryId != null && baseRevision != currentRevision) {
                error = "草稿基于旧版本，请对照当前词条确认后提交。"
            }
        } else if (!entry.isNull) {
            title = entry["title"].string
            folderId = if (entry["folder_id"].isNull) "" else entry["folder_id"].string
            val sourcesBlock = entry["sources"].array.map { it.string }.filter { it.isNotBlank() }
            val merged = if (sourcesBlock.isNotEmpty() && !entry["markdown"].string.contains("## 参考资料")) {
                entry["markdown"].string + "\n\n## 参考资料\n\n" + sourcesBlock.joinToString("\n") { "- <$it>" }
            } else {
                entry["markdown"].string
            }
            markdownField = TextFieldValue(merged)
            aliases = entry["aliases"].array.joinToString("\n") { it.string }
            uploadedImages = entry["images"].array.map { it.string }
            baseRevision = entry["current_revision_id"]
        } else {
            markdownField = TextFieldValue(WIKI_NEW_ENTRY_TEMPLATE)
        }
        initialized = true
    }

    LaunchedEffect(title, folderId, markdownField.text, aliases, summary, uploadedImages) {
        if (initialized) persistDraft()
    }

    Scaffold(
        topBar = {
            SytimeSubScreenTopBar(
                title = if (isNew) "新建词条" else "编辑词条",
                onBack = { if (!saving && !uploadingImage) showLeaveDialog = true },
                actions = {
                    Button(
                        onClick = { showSubmitDialog = true },
                        enabled = !saving && !uploadingImage && initialized,
                        modifier = Modifier.padding(end = 8.dp),
                    ) {
                        Text(if (app.isOperator) "直接发布" else "提交审核")
                    }
                },
            )
        },
    ) { innerPadding ->
        BoxWithConstraints(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .imePadding(),
        ) {
            val isWideEditor = maxWidth >= 768.dp
            val showEditorPane = if (isWideEditor) wideMode != 2 else !previewMode
            val showPreviewPane = if (isWideEditor) wideMode != 1 else previewMode

            Column(modifier = Modifier.fillMaxSize()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedTextField(
                        value = title,
                        onValueChange = { title = it },
                        placeholder = { Text("输入词条标题…") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        AssistChip(
                            onClick = { showSettings = !showSettings },
                            label = {
                                Text(
                                    "归属：${wikiFolderDisplayName(folders, folderId)}",
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            },
                            leadingIcon = {
                                Icon(Icons.Rounded.Tune, contentDescription = null, modifier = Modifier.size(16.dp))
                            },
                            trailingIcon = {
                                Icon(
                                    if (showSettings) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                                    contentDescription = null,
                                    modifier = Modifier.size(16.dp),
                                )
                            },
                            modifier = Modifier.weight(1f, fill = false),
                        )
                        Spacer(Modifier.weight(1f))
                        AssistChip(
                            onClick = { showTemplateSheet = true },
                            label = { Text("插入模板") },
                            leadingIcon = {
                                Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                            },
                        )
                    }

                    AnimatedVisibility(visible = showSettings) {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            val folderOptions = buildList {
                                add("" to "根目录（顶层词条）")
                                folders.filter { it["parent_id"].isNull }.forEach { top ->
                                    add(top.id to top["name"].string)
                                    folders.filter { it["parent_id"].int == top["id"].int }.forEach { sub ->
                                        add(sub.id to "${top["name"].string} / ${sub["name"].string}")
                                    }
                                }
                            }
                            SimpleDropdownField(
                                label = "归属位置",
                                value = folderId,
                                options = folderOptions,
                                onValueChange = { folderId = it },
                            )
                            OutlinedTextField(
                                value = aliases,
                                onValueChange = { aliases = it },
                                label = { Text("别名（选填，每行一个或逗号分隔）") },
                                minLines = 1,
                                maxLines = 3,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }

                    if (isWideEditor) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween),
                        ) {
                            ToggleButton(
                                checked = wideMode == 0,
                                onCheckedChange = { wideMode = 0 },
                                shapes = ButtonGroupDefaults.connectedLeadingButtonShapes(),
                                modifier = Modifier.weight(1f).semantics { role = Role.RadioButton },
                            ) { Text("分栏") }
                            ToggleButton(
                                checked = wideMode == 1,
                                onCheckedChange = { wideMode = 1 },
                                shapes = ButtonGroupDefaults.connectedMiddleButtonShapes(),
                                modifier = Modifier.weight(1f).semantics { role = Role.RadioButton },
                            ) { Text("编辑正文") }
                            ToggleButton(
                                checked = wideMode == 2,
                                onCheckedChange = { wideMode = 2 },
                                shapes = ButtonGroupDefaults.connectedTrailingButtonShapes(),
                                modifier = Modifier.weight(1f).semantics { role = Role.RadioButton },
                            ) { Text("实时预览") }
                        }
                    } else {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween),
                        ) {
                            ToggleButton(
                                checked = !previewMode,
                                onCheckedChange = { previewMode = false },
                                shapes = ButtonGroupDefaults.connectedLeadingButtonShapes(),
                                modifier = Modifier
                                    .weight(1f)
                                    .semantics { role = Role.RadioButton },
                            ) { Text("编辑正文") }
                            ToggleButton(
                                checked = previewMode,
                                onCheckedChange = { previewMode = true },
                                shapes = ButtonGroupDefaults.connectedTrailingButtonShapes(),
                                modifier = Modifier
                                    .weight(1f)
                                    .semantics { role = Role.RadioButton },
                            ) { Text("实时预览") }
                        }
                    }
                }

                error?.let { err ->
                    Surface(
                        color = MaterialTheme.colorScheme.errorContainer,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 4.dp),
                        shape = MaterialTheme.shapes.medium,
                    ) {
                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(err, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onErrorContainer)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                if (entryId != null && baseRevision != currentRevision) {
                                    TextButton(
                                        onClick = {
                                            baseRevision = currentRevision
                                            error = null
                                        },
                                    ) { Text("已对照当前版本完成合并") }
                                }
                                conflictId?.let { cid ->
                                    TextButton(onClick = { onNavigate(AppRoute.WikiEntry(cid)) }) {
                                        Text("查看已有词条")
                                    }
                                }
                            }
                        }
                    }
                }

                HorizontalDivider()

                if (showEditorPane) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState())
                            .padding(horizontal = 12.dp, vertical = 6.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        AssistChip(onClick = { insertAtSelection("\n## ", "小节标题") }, label = { Text("标题") })
                        AssistChip(onClick = { insertAtSelection("**", "加粗", "**") }, label = { Text("加粗") })
                        AssistChip(onClick = { insertAtSelection("*", "斜体", "*") }, label = { Text("斜体") })
                        AssistChip(onClick = { insertAtSelection("~~", "删除线", "~~") }, label = { Text("删除线") })
                        AssistChip(onClick = { insertAtSelection("||", "你知道的太多了", "||") }, label = { Text("黑幕") })
                        AssistChip(onClick = { insertAtSelection("^[", "注释内容", "]") }, label = { Text("角标") })
                        AssistChip(
                            onClick = {
                                imagePicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                            },
                            enabled = !uploadingImage && !saving,
                            leadingIcon = {
                                Icon(Icons.Rounded.AddPhotoAlternate, contentDescription = null, modifier = Modifier.size(16.dp))
                            },
                            label = { Text(if (uploadingImage) "上传中…" else "插图") },
                        )
                        AssistChip(onClick = { insertAtSelection("\n> ", "引用内容") }, label = { Text("引用") })
                        AssistChip(onClick = { insertAtSelection("\n- ", "列表项") }, label = { Text("列表") })
                        AssistChip(onClick = { insertAtSelection("\n```\n", "", "\n```\n") }, label = { Text("代码") })
                        AssistChip(onClick = { insertAtSelection("[[", "词条名", "]]") }, label = { Text("站内链") })
                        AssistChip(
                            onClick = { insertAtSelection("\n| 列1 | 列2 |\n| --- | --- |\n| 内容 | 内容 |\n") },
                            label = { Text("表格") },
                        )
                        AssistChip(
                            onClick = { insertAtSelection("\n:::note{title=\"提示\"}\n", "提示内容", "\n:::\n") },
                            label = { Text("提示块") },
                        )
                        AssistChip(
                            onClick = { insertAtSelection("\n:::details{title=\"展开阅读\"}\n", "折叠内容", "\n:::\n") },
                            label = { Text("折叠块") },
                        )
                    }
                    HorizontalDivider()
                }

                Row(modifier = Modifier.weight(1f).fillMaxWidth()) {
                    if (showEditorPane) {
                        OutlinedTextField(
                            value = markdownField,
                            onValueChange = { markdownField = it },
                            placeholder = { Text("## 小节标题\n\n从这里开始书写…") },
                            textStyle = MaterialTheme.typography.bodyMedium.copy(fontFamily = FontFamily.Monospace),
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxHeight()
                                .padding(12.dp),
                        )
                    }
                    if (showEditorPane && showPreviewPane) {
                        VerticalDivider()
                    }
                    if (showPreviewPane) {
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxHeight()
                                .verticalScroll(rememberScrollState())
                                .padding(20.dp),
                            verticalArrangement = Arrangement.spacedBy(14.dp),
                        ) {
                            if (title.isNotBlank()) {
                                Text(title, style = MaterialTheme.typography.headlineLarge)
                            }
                            NativeMarkdownView(app = app, source = markdownField.text, onNavigate = onNavigate)
                        }
                    }
                }
            }
        }
    }

    if (showTemplateSheet) {
        ModalBottomSheet(onDismissRequest = { showTemplateSheet = false }) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text("插入模板", style = MaterialTheme.typography.titleLarge)
                Text(
                    "页面质量维护标记（插入页首）",
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.padding(top = 8.dp),
                )
                WikiMaintenancePreset.all.forEach { preset ->
                    ListItem(
                        headlineContent = { Text(preset.label) },
                        supportingContent = { Text(preset.title) },
                        leadingContent = { Icon(preset.icon, contentDescription = null) },
                        modifier = Modifier.clickable {
                            insertAtTop("::maintenance{type=\"${preset.type}\"}")
                            showTemplateSheet = false
                        },
                    )
                }
                ListItem(
                    headlineContent = { Text("自定义维护标记块") },
                    supportingContent = { Text("在页首插入带自定义说明的维护横幅") },
                    modifier = Modifier.clickable {
                        insertAtTop(":::maintenance{type=\"stub\" title=\"自定义维护说明\"}\n这里填写需要协助补充的具体内容。\n:::")
                        showTemplateSheet = false
                    },
                )
                HorizontalDivider(modifier = Modifier.padding(vertical = 6.dp))
                Text(
                    "常用排版与吐槽（插入光标处）",
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.primary,
                )
                listOf(
                    Triple("黑幕吐槽", "默认遮盖，点击后显露（||内容||）") { insertAtSelection("||", "这里填写吐槽内容", "||") },
                    Triple("角标注释（行内）", "就地编写，自动编号（^[内容]）") { insertAtSelection("^[", "这里填写角标注释内容", "]") },
                    Triple("角标注释（文末引用）", "标准 Markdown 脚注") { insertAtSelection("[^1]\n\n[^1]: ", "这里填写角标注释内容。") },
                    Triple("信息提示块", "强调注意事项或小贴士") { insertAtSelection("\n:::note{title=\"提示\"}\n", "这里填写提示内容。", "\n:::\n") },
                    Triple("折叠展开块", "默认折叠，点击展开") { insertAtSelection("\n:::details{title=\"展开阅读\"}\n", "这里填写折叠内容。", "\n:::\n") },
                ).forEach { (name, desc, action) ->
                    ListItem(
                        headlineContent = { Text(name) },
                        supportingContent = { Text(desc) },
                        modifier = Modifier.clickable {
                            action()
                            showTemplateSheet = false
                        },
                    )
                }
                Spacer(Modifier.height(20.dp))
            }
        }
    }

    if (showSubmitDialog) {
        AlertDialog(
            onDismissRequest = { if (!saving) showSubmitDialog = false },
            title = { Text(if (app.isOperator) "直接发布更改" else "提交审核") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        "词条：${title.trim().ifEmpty { "（未填写）" }}\n归属：${wikiFolderDisplayName(folders, folderId)}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    OutlinedTextField(
                        value = summary,
                        onValueChange = { summary = it },
                        label = { Text(if (isNew) "编辑摘要（选填）" else "编辑摘要（必填）") },
                        minLines = 2,
                        maxLines = 4,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Text(
                        if (app.isOperator) {
                            "你是运营者，提交后更改将立即对外公开并记入修订历史。"
                        } else {
                            "审核通过后对外公开，当前设备的草稿会在提交前自动保留。"
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            },
            confirmButton = {
                Button(
                    enabled = !saving,
                    onClick = {
                        val trimmedTitle = title.trim()
                        val trimmedBody = markdownField.text.trim()
                        val trimmedSummary = summary.trim()
                        if (trimmedTitle.isEmpty() || trimmedBody.isEmpty() || (!isNew && trimmedSummary.isEmpty())) {
                            error = if (isNew) "请填写词条标题与正文。" else "请填写词条标题、正文与编辑摘要。"
                            showSubmitDialog = false
                            return@Button
                        }
                        saving = true
                        error = null
                        conflictId = null
                        scope.launch {
                            try {
                                val aliasList = aliases
                                    .split('\n', ',', '，')
                                    .map { it.trim() }
                                    .filter { it.isNotEmpty() }
                                val fid = folderId.toIntOrNull()
                                val referencedImages = uploadedImages.filter {
                                    markdownField.text.contains("/api/wiki/images/$it")
                                }
                                val body = JsonValue.ofObject(
                                    mapOf(
                                        "title" to JsonValue.ofString(trimmedTitle),
                                        "folder_id" to if (fid != null) JsonValue.ofNumber(fid) else JsonValue.NULL,
                                        "markdown" to JsonValue.ofString(markdownField.text),
                                        "aliases" to JsonValue.ofArray(aliasList.map { JsonValue.ofString(it) }),
                                        "sources" to JsonValue.ofArray(emptyList()),
                                        "summary" to JsonValue.ofString(trimmedSummary),
                                        "images" to JsonValue.ofArray(referencedImages.map { JsonValue.ofString(it) }),
                                        "base_revision_id" to baseRevision,
                                    ),
                                )
                                val endpoint = if (isNew) "/api/wiki/entries" else "/api/wiki/entries/$entryId/submissions"
                                val res = app.api.request(endpoint, method = "POST", body = body)
                                app.clearDraft(draftKey)
                                app.postNotice(res.text("message", if (isNew) "词条已提交审核" else "词条修改已提交审核"))
                                showSubmitDialog = false
                                onBack()
                            } catch (e: Exception) {
                                error = e.message ?: "提交失败"
                                conflictId = (e as? ApiError)?.payload?.get("entry_id")?.int?.takeIf { it > 0 }
                                persistDraft()
                                showSubmitDialog = false
                            } finally {
                                saving = false
                            }
                        }
                    },
                ) {
                    Text(if (saving) "提交中…" else if (app.isOperator) "确认发布" else "确认提交")
                }
            },
            dismissButton = {
                TextButton(enabled = !saving, onClick = { showSubmitDialog = false }) { Text("取消") }
            },
        )
    }

    if (showLeaveDialog) {
        AlertDialog(
            onDismissRequest = { showLeaveDialog = false },
            title = { Text("离开编辑？") },
            text = { Text("您可以保留当前草稿在本地，或删除草稿并离开。") },
            confirmButton = {
                Button(
                    onClick = {
                        persistDraft()
                        showLeaveDialog = false
                        onBack()
                    },
                ) { Text("保留草稿并离开") }
            },
            dismissButton = {
                TextButton(
                    onClick = {
                        app.clearDraft(draftKey)
                        showLeaveDialog = false
                        onBack()
                    },
                ) { Text("删除草稿并离开", color = MaterialTheme.colorScheme.error) }
            },
        )
    }
}

@Composable
fun WikiHistoryScreen(
    app: AppState,
    entryId: Int,
    currentRevisionId: Int,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    Scaffold(topBar = { SytimeSubScreenTopBar(title = "修订历史", onBack = onBack) }) { innerPadding ->
        Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
            ApiContent(app = app, path = "/api/wiki/entries/$entryId/history", authenticated = false) { data, _ ->
                val revisions = data["revisions"].array
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    items(revisions.indices.toList()) { idx ->
                        val row = revisions[idx]
                        val prevId = revisions.getOrNull(idx + 1)?.get("id")?.int
                        ElevatedCard(
                            onClick = {
                                onNavigate(AppRoute.WikiRevision(entryId, row["id"].int, prevId, currentRevisionId))
                            },
                            shape = MaterialTheme.shapes.large,
                        ) {
                            Column(
                                modifier = Modifier.fillMaxWidth().padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Text(row.text("summary", "版本 #${row["id"].int}"), style = MaterialTheme.typography.titleMedium)
                                PersonRow(app = app, user = row)
                                Text(
                                    SytimeDate.display(row["created_at"]),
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

@Composable
fun WikiRevisionScreen(
    app: AppState,
    entryId: Int,
    revisionId: Int,
    previousId: Int?,
    currentRevisionId: Int,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    var showDiff by remember { mutableStateOf(false) }
    var formRequest by remember { mutableStateOf<NativeFormRequest?>(null) }

    Scaffold(topBar = { SytimeSubScreenTopBar(title = "版本 #$revisionId", onBack = onBack) }) { innerPadding ->
        Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
            ApiContent(app = app, path = "/api/wiki/entries/$entryId/revisions/$revisionId", authenticated = false) { data, _ ->
                val rev = data["revision"]
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    Text(rev["title"].string, style = MaterialTheme.typography.headlineSmall)
                    Text(rev["summary"].string, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)

                    if (previousId != null) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("与上一版文字差异对比", style = MaterialTheme.typography.titleSmall)
                            Switch(checked = showDiff, onCheckedChange = { showDiff = it })
                        }
                    }

                    if (showDiff && previousId != null) {
                        ApiContent(
                            app = app,
                            path = "/api/wiki/entries/$entryId/revisions/$previousId",
                            authenticated = false,
                            enablePullToRefresh = false,
                        ) { oldData, _ ->
                            NativeTextDiff(
                                before = oldData["revision"]["markdown"].string,
                                after = rev["markdown"].string,
                            )
                        }
                    } else {
                        NativeMarkdownView(app = app, source = rev["markdown"].string, onNavigate = onNavigate)
                    }

                    if (app.isStaff) {
                        HorizontalDivider()
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            FilledTonalButton(
                                onClick = {
                                    formRequest = NativeFormRequest(
                                        title = "回滚词条",
                                        path = "/api/admin/wiki/entries/$entryId/rollback",
                                        fixed = mapOf("revision_id" to JsonValue.ofNumber(revisionId)),
                                        confirmation = "确认使用此历史版本作为新的公开版本？",
                                        successMessage = "词条已回滚",
                                    )
                                },
                            ) { Text("回滚至此版本") }
                            if (currentRevisionId != revisionId) {
                                OutlinedButton(
                                    onClick = {
                                        formRequest = NativeFormRequest(
                                            title = "隐藏历史版本",
                                            path = "/api/admin/wiki/entries/$entryId/revisions/$revisionId/hide",
                                            confirmation = "确认隐藏这份历史快照？",
                                            successMessage = "已隐藏历史快照",
                                        )
                                    },
                                ) { Text("隐藏此快照", color = MaterialTheme.colorScheme.error) }
                            }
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
                onBack()
            },
        )
    }
}

@Composable
fun WikiEntryManagementScreen(
    app: AppState,
    entryId: Int,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var folderId by remember { mutableStateOf("") }
    var position by remember { mutableStateOf("0") }
    var locked by remember { mutableStateOf(false) }
    var reason by remember { mutableStateOf("") }
    var folders by remember { mutableStateOf<List<JsonValue>>(emptyList()) }
    var loaded by remember { mutableStateOf(false) }
    var showDeleteConfirm by remember { mutableStateOf(false) }

    LaunchedEffect(entryId) {
        runCatching {
            folders = app.api.request("/api/wiki", authenticated = false)["folders"].array
            val entry = app.api.request("/api/wiki/entries/$entryId")["entry"]
            folderId = if (entry["folder_id"].isNull) "" else entry["folder_id"].string
            position = entry.text("position", "0")
            locked = entry["manual_locked"].flag
            reason = entry["lock_reason"].string
            loaded = true
        }
    }

    Scaffold(topBar = { SytimeSubScreenTopBar(title = "管理词条", onBack = onBack) }) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            SimpleDropdownField(
                label = "归属目录",
                value = folderId,
                options = listOf("" to "根目录（顶层词条）") + folders.map { it.id to it["name"].string },
                onValueChange = { folderId = it },
            )
            OutlinedTextField(
                value = position,
                onValueChange = { position = it },
                label = { Text("目录内排序") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("手动锁定词条", style = MaterialTheme.typography.bodyLarge)
                Switch(checked = locked, onCheckedChange = { locked = it })
            }
            OutlinedTextField(
                value = reason,
                onValueChange = { reason = it },
                label = { Text("锁定说明") },
                modifier = Modifier.fillMaxWidth(),
            )
            Button(
                onClick = {
                    val f = folderId.toDoubleOrNull()
                    val p = position.toDoubleOrNull() ?: 0.0
                    scope.launch {
                        if (app.act(
                                "/api/admin/wiki/entries/$entryId",
                                method = "PUT",
                                body = JsonValue.ofObject(
                                    mapOf(
                                        "folder_id" to if (f != null) JsonValue.ofNumber(f) else JsonValue.NULL,
                                        "position" to JsonValue.ofNumber(p),
                                        "manual_locked" to JsonValue.ofBool(locked),
                                        "lock_reason" to JsonValue.ofString(reason),
                                    ),
                                ),
                            )
                        ) {
                            onBack()
                        }
                    }
                },
                enabled = loaded,
                modifier = Modifier.fillMaxWidth(),
            ) { Text("保存管理设置") }

            OutlinedButton(
                onClick = { showDeleteConfirm = true },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Icon(Icons.Rounded.DeleteOutline, contentDescription = null, tint = MaterialTheme.colorScheme.error)
                Spacer(Modifier.width(6.dp))
                Text("删除词条", color = MaterialTheme.colorScheme.error)
            }
        }
    }

    if (showDeleteConfirm) {
        AlertDialog(
            onDismissRequest = { showDeleteConfirm = false },
            title = { Text("删除词条？") },
            text = { Text("删除词条后，关联的待审核修改申请将一并失效并通知申请人。") },
            confirmButton = {
                Button(
                    onClick = {
                        showDeleteConfirm = false
                        scope.launch {
                            if (app.act("/api/admin/wiki/entries/$entryId", method = "DELETE", success = "词条已删除")) {
                                onBack()
                            }
                        }
                    },
                ) { Text("确认删除") }
            },
            dismissButton = { TextButton(onClick = { showDeleteConfirm = false }) { Text("取消") } },
        )
    }
}

@Composable
fun WikiFolderManagementScreen(
    app: AppState,
    onBack: () -> Unit,
) {
    var formRequest by remember { mutableStateOf<NativeFormRequest?>(null) }
    var revision by remember { mutableIntStateOf(0) }

    fun folderForm(folder: JsonValue, allFolders: List<JsonValue>): NativeFormRequest {
        val topOptions = listOf("0" to "一级目录") + allFolders
            .filter { it["parent_id"].isNull && it.id != folder.id }
            .map { it.id to it["name"].string }
        return NativeFormRequest(
            title = if (folder.isNull) "新建目录" else "编辑目录",
            path = if (folder.isNull) "/api/admin/wiki/folders" else "/api/admin/wiki/folders/${folder.id}",
            method = if (folder.isNull) "POST" else "PUT",
            fields = listOf(
                FormFieldSpec("name", "目录名称", maxLength = 80),
                FormFieldSpec("parent_id", "上级目录", FormFieldKind.Choice(topOptions)),
                FormFieldSpec("position", "排列顺序", FormFieldKind.Integer),
            ),
            initial = mapOf(
                "name" to folder["name"].string,
                "parent_id" to if (folder["parent_id"].isNull) "0" else folder["parent_id"].string,
                "position" to folder.text("position", "0"),
            ),
        )
    }

    Scaffold(topBar = { SytimeSubScreenTopBar(title = "Wiki 目录管理", onBack = onBack) }) { innerPadding ->
        Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
            ApiContent(app = app, path = "/api/wiki", authenticated = false, refreshKey = revision) { data, _ ->
                val folders = data["folders"].array
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    item("new_btn") {
                        FilledTonalButton(
                            onClick = { formRequest = folderForm(JsonValue.NULL, folders) },
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Icon(Icons.Rounded.CreateNewFolder, contentDescription = null)
                            Spacer(Modifier.width(8.dp))
                            Text("新建目录")
                        }
                    }
                    items(folders, key = { it.id }) { folder ->
                        ElevatedCard(
                            onClick = { formRequest = folderForm(folder, folders) },
                            shape = MaterialTheme.shapes.large,
                        ) {
                            ListItem(
                                headlineContent = {
                                    Text(
                                        "${if (folder["parent_id"].isNull) "" else "　└ "}${folder["name"].string}",
                                        fontWeight = FontWeight.Medium,
                                    )
                                },
                                supportingContent = { Text("词条数：${folder["count"].int} · 排序：${folder["position"].int}") },
                                leadingContent = { Icon(Icons.Rounded.Folder, contentDescription = null) },
                                trailingContent = {
                                    IconButton(
                                        onClick = {
                                            formRequest = NativeFormRequest(
                                                title = "删除目录",
                                                path = "/api/admin/wiki/folders/${folder.id}",
                                                method = "DELETE",
                                                confirmation = "确认删除空目录？含有词条或待审核内容的目录无法删除。",
                                                successMessage = "目录已删除",
                                            )
                                        },
                                    ) {
                                        Icon(Icons.Rounded.DeleteOutline, contentDescription = "删除目录")
                                    }
                                },
                            )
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
            },
        )
    }
}

package cn.szzxai.sytime.android.features.community

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Assignment
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.CreateNewFolder
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.DoneAll
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Feedback
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.PriorityHigh
import androidx.compose.material.icons.rounded.Public
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.Storefront
import androidx.compose.material.icons.rounded.WorkspacePremium
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonGroupDefaults
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ListItem
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedCard
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.ToggleButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import cn.szzxai.sytime.android.core.AppRoute
import cn.szzxai.sytime.android.core.AppState
import cn.szzxai.sytime.android.core.JsonValue
import cn.szzxai.sytime.android.core.SytimeApiClient
import cn.szzxai.sytime.android.core.SytimeDate
import cn.szzxai.sytime.android.core.SytimeLabels
import cn.szzxai.sytime.android.features.shops.ShopCard
import cn.szzxai.sytime.android.ui.components.ApiContent
import cn.szzxai.sytime.android.ui.components.FormFieldKind
import cn.szzxai.sytime.android.ui.components.FormFieldSpec
import cn.szzxai.sytime.android.ui.components.NativeFormDialog
import cn.szzxai.sytime.android.ui.components.NativeFormRequest
import cn.szzxai.sytime.android.ui.components.PaginationBar
import cn.szzxai.sytime.android.ui.components.PersonRow
import cn.szzxai.sytime.android.ui.components.SytimeEmptyState
import cn.szzxai.sytime.android.ui.components.SytimeRetryBanner
import cn.szzxai.sytime.android.ui.components.SytimeSubScreenTopBar
import cn.szzxai.sytime.android.ui.components.TitleBadge
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

@Composable
fun InboxScreen(
    app: AppState,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    var filter by remember { mutableStateOf("all") }
    var rows by remember { mutableStateOf<List<JsonValue>>(emptyList()) }
    var hasMore by remember { mutableStateOf(true) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var generation by remember { mutableIntStateOf(0) }
    val scope = rememberCoroutineScope()

    fun load(reset: Boolean) {
        if (loading && !reset) return
        val current = ++generation
        loading = true
        error = null
        val query = mutableMapOf("page_size" to "20")
        if (filter == "system") query["type"] = "system"
        if (filter == "unread") query["unread"] = "1"
        if (!reset && rows.isNotEmpty()) query["before"] = rows.last().id
        scope.launch {
            try {
                val res = app.api.request(SytimeApiClient.path("/api/messages", query))
                if (current != generation) return@launch
                val next = res["messages"].array
                rows = if (reset) next else rows + next.filter { n -> rows.none { it.id == n.id } }
                hasMore = res["has_more"].flag
                app.unreadCount = res["counts"]["all"].int
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (current == generation) error = e.message ?: "无法加载消息"
            } finally {
                if (current == generation) loading = false
            }
        }
    }

    fun markRead(id: Int?) {
        scope.launch {
            try {
                app.api.request(if (id != null) "/api/messages/$id/read" else "/api/messages/read-all", method = "PUT")
                load(reset = true)
                app.refreshAccount()
            } catch (e: Exception) {
                app.postNotice(e.message ?: "标记已读失败")
            }
        }
    }

    LaunchedEffect(app.sessionRevision, filter) { load(reset = true) }

    Scaffold(
        topBar = {
            SytimeSubScreenTopBar(
                title = "消息箱",
                onBack = onBack,
                actions = {
                    IconButton(onClick = { markRead(null) }, enabled = rows.isNotEmpty()) {
                        Icon(Icons.Rounded.DoneAll, contentDescription = "全部标为已读")
                    }
                },
            )
        },
    ) { innerPadding ->
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween),
            ) {
                listOf("all" to "全部", "system" to "系统", "unread" to "仅未读").forEachIndexed { idx, (k, l) ->
                    ToggleButton(
                        checked = filter == k,
                        onCheckedChange = { filter = k },
                        shapes = when (idx) {
                            0 -> ButtonGroupDefaults.connectedLeadingButtonShapes()
                            2 -> ButtonGroupDefaults.connectedTrailingButtonShapes()
                            else -> ButtonGroupDefaults.connectedMiddleButtonShapes()
                        },
                        modifier = Modifier.weight(1f).semantics { role = Role.RadioButton },
                    ) { Text(l) }
                }
            }

            PullToRefreshBox(
                isRefreshing = loading && rows.isNotEmpty(),
                onRefresh = { load(reset = true) },
                modifier = Modifier.weight(1f),
            ) {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    error?.let { err ->
                        item("err") { SytimeRetryBanner(message = err, onRetry = { load(reset = rows.isEmpty()) }) }
                    }
                    if (!loading && error == null && rows.isEmpty()) {
                        item("empty") {
                            SytimeEmptyState(title = "暂时没有消息", icon = Icons.Rounded.Notifications)
                        }
                    }
                    items(rows, key = { it.id }) { row ->
                        val isRead = row["read"].flag
                        ElevatedCard(shape = MaterialTheme.shapes.large) {
                            Column(
                                modifier = Modifier.fillMaxWidth().padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    if (!isRead) {
                                        Box(
                                            modifier = Modifier
                                                .size(8.dp)
                                                .background(MaterialTheme.colorScheme.primary, CircleShape),
                                        )
                                    }
                                    Text(
                                        row.text("title", "系统消息"),
                                        style = MaterialTheme.typography.titleMedium,
                                        modifier = Modifier.weight(1f),
                                    )
                                    if (row["important"].flag) {
                                        Icon(
                                            Icons.Rounded.PriorityHigh,
                                            contentDescription = "重要消息",
                                            tint = Color(0xFFE65100),
                                            modifier = Modifier.size(18.dp),
                                        )
                                    }
                                }
                                SelectionContainer {
                                    Text(row["body"].string, style = MaterialTheme.typography.bodyMedium)
                                }
                                Text(
                                    SytimeDate.display(row["created_at"]),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    val targetUrl = row["target"]["url"].string
                                    val parsedRoute = remember(targetUrl) { AppRoute.parse(targetUrl) }
                                    if (parsedRoute != null) {
                                        TextButton(onClick = { onNavigate(parsedRoute) }) { Text("查看相关内容") }
                                    } else if (!row["target"].isNull) {
                                        Text(
                                            "相关内容暂不可用",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    } else {
                                        Spacer(Modifier.width(1.dp))
                                    }
                                    if (!isRead) {
                                        FilledTonalButton(onClick = { markRead(row["id"].int) }) { Text("标为已读") }
                                    }
                                }
                            }
                        }
                    }
                    if (hasMore) {
                        item("more") {
                            Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                                if (loading) {
                                    LoadingIndicator(modifier = Modifier.size(32.dp))
                                } else {
                                    OutlinedButton(onClick = { load(reset = false) }) { Text("加载更早消息") }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun SubmissionsScreen(
    app: AppState,
    focusedId: Int? = null,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    var page by remember { mutableIntStateOf(0) }
    var showAll by remember { mutableStateOf(focusedId == null) }
    var revision by remember { mutableIntStateOf(0) }
    var formRequest by remember { mutableStateOf<NativeFormRequest?>(null) }

    val path = remember(page, showAll, focusedId) {
        SytimeApiClient.path(
            "/api/user/submissions",
            mapOf(
                "offset" to (page * 20).toString(),
                "id" to if (showAll) "" else (focusedId?.toString().orEmpty()),
            ),
        )
    }

    Scaffold(topBar = { SytimeSubScreenTopBar(title = "我的申请", onBack = onBack) }) { innerPadding ->
        Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
            ApiContent(app = app, path = path, refreshKey = revision) { data, _ ->
                val requests = data["requests"].array
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    item("hint") {
                        Text(
                            "资料、评价、店铺推荐与 Wiki 词条均在审核通过后生效。处理结果也会同步送达消息箱。",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    if (requests.isEmpty()) {
                        item("empty") { SytimeEmptyState(title = "暂无申请记录", icon = Icons.AutoMirrored.Rounded.Assignment) }
                    }
                    items(requests, key = { it.id }) { row ->
                        val status = row["status"].string
                        val isFocused = focusedId != null && row["id"].int == focusedId
                        ElevatedCard(
                            shape = MaterialTheme.shapes.large,
                            colors = if (isFocused) {
                                CardDefaults.elevatedCardColors(
                                    containerColor = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f),
                                )
                            } else {
                                CardDefaults.elevatedCardColors()
                            },
                        ) {
                            Column(
                                modifier = Modifier.fillMaxWidth().padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text(
                                        SytimeLabels.kindNames[row["kind"].string] ?: row["kind"].string,
                                        style = MaterialTheme.typography.titleMedium,
                                    )
                                    Text(
                                        SytimeLabels.statusNames[status] ?: status,
                                        style = MaterialTheme.typography.labelLarge,
                                        color = if (status == "rejected") MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
                                    )
                                }
                                Text(
                                    "#${row.id} · ${SytimeDate.display(row["created_at"])}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                SelectionContainer {
                                    Text(row["summary"].string, style = MaterialTheme.typography.bodyMedium)
                                }
                                if (row["reason"].string.isNotEmpty()) {
                                    Text("处理说明：${row["reason"].string}", style = MaterialTheme.typography.bodySmall)
                                }
                                if (!row["reviewed_at"].isNull) {
                                    Text(
                                        "处理于 ${SytimeDate.display(row["reviewed_at"])}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    if (status == "pending") {
                                        OutlinedButton(
                                            onClick = {
                                                formRequest = NativeFormRequest(
                                                    title = "撤回申请",
                                                    path = "/api/user/submissions/${row.id}/withdraw",
                                                    successMessage = "申请已撤回",
                                                    confirmation = "确认撤回此申请？若是 Wiki 修改申请，对应词条的自动锁定也会同步解除。",
                                                )
                                            },
                                        ) { Text("撤回申请", color = MaterialTheme.colorScheme.error) }
                                    }
                                    if (status == "approved") {
                                        val route = AppRoute.parse(row["target_url"].string)
                                        if (route != null) {
                                            FilledTonalButton(onClick = { onNavigate(route) }) { Text("查看已发布内容") }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    item("paging") {
                        if (focusedId != null && !showAll) {
                            OutlinedButton(
                                onClick = { showAll = true },
                                modifier = Modifier.fillMaxWidth(),
                            ) { Text("查看全部申请") }
                        } else {
                            PaginationBar(page = page, total = data["total"].int, onPageChange = { page = it })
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

@Composable
fun TicketsScreen(
    app: AppState,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    var statusFilter by remember { mutableStateOf("all") }
    var formRequest by remember { mutableStateOf<NativeFormRequest?>(null) }
    var revision by remember { mutableIntStateOf(0) }

    val path = remember(statusFilter) {
        SytimeApiClient.path("/api/tickets/mine", mapOf("status" to statusFilter))
    }

    Scaffold(
        topBar = { SytimeSubScreenTopBar(title = "问题与建议", onBack = onBack) },
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = {
                    formRequest = NativeFormRequest(
                        title = "新建工单",
                        path = "/api/tickets",
                        fields = listOf(
                            FormFieldSpec("title", "标题", maxLength = 100),
                            FormFieldSpec(
                                "category",
                                "分类",
                                FormFieldKind.Choice(SytimeLabels.ticketCategories.entries.map { it.key to it.value }),
                            ),
                            FormFieldSpec("content", "详细内容", FormFieldKind.Multiline, maxLength = 2000),
                            FormFieldSpec(
                                "visibility",
                                "可见范围",
                                FormFieldKind.Choice(listOf("admin" to "管理员及以上", "operator" to "仅运营者")),
                            ),
                        ),
                        initial = mapOf("category" to "other", "visibility" to "admin"),
                        successMessage = "工单已提交，请等待工作人员回复",
                    )
                },
                icon = { Icon(Icons.Rounded.Add, contentDescription = null) },
                text = { Text("新建工单") },
            )
        },
    ) { innerPadding ->
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                listOf(
                    "all" to "全部",
                    "pending" to "待处理",
                    "in_progress" to "处理中",
                    "resolved" to "已解决",
                    "closed" to "已关闭",
                ).forEach { (k, l) ->
                    FilterChip(
                        selected = statusFilter == k,
                        onClick = { statusFilter = k },
                        label = { Text(l) },
                    )
                }
            }

            Box(modifier = Modifier.weight(1f)) {
                ApiContent(app = app, path = path, refreshKey = revision) { data, _ ->
                    val tickets = data["tickets"].array
                    if (tickets.isEmpty()) {
                        SytimeEmptyState(
                            title = "还没有工单",
                            description = "遇到问题或有新想法？点击右下角提交给维护团队。",
                            icon = Icons.Rounded.Feedback,
                        )
                    } else {
                        LazyColumn(
                            modifier = Modifier.fillMaxSize(),
                            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 6.dp, bottom = 92.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            items(tickets, key = { it.id }) { ticket ->
                                val st = ticket["status"].string
                                val cat = ticket.text("category", "other")
                                ElevatedCard(
                                    onClick = { onNavigate(AppRoute.TicketDetail(ticket["id"].int)) },
                                    shape = MaterialTheme.shapes.large,
                                ) {
                                    Column(
                                        modifier = Modifier.fillMaxWidth().padding(16.dp),
                                        verticalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Text(
                                                ticket["title"].string,
                                                style = MaterialTheme.typography.titleMedium,
                                                modifier = Modifier.weight(1f),
                                            )
                                            Surface(
                                                color = MaterialTheme.colorScheme.secondaryContainer,
                                                shape = CircleShape,
                                            ) {
                                                Text(
                                                    SytimeLabels.ticketStatusNames[st] ?: st,
                                                    style = MaterialTheme.typography.labelSmall,
                                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                                )
                                            }
                                        }
                                        Text(
                                            "#${ticket.id} · ${SytimeLabels.ticketCategories[cat] ?: cat} · ${if (ticket["visibility"].string == "operator") "仅运营者" else "管理员及以上"} · ${ticket["reply_count"].int} 条回复",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                        Text(
                                            ticket["content"].string,
                                            style = MaterialTheme.typography.bodySmall,
                                            maxLines = 2,
                                        )
                                        Text(
                                            "最近更新：${SytimeDate.display(ticket["updated_at"])}",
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

@Composable
fun TicketDetailScreen(
    app: AppState,
    ticketId: Int,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var revision by remember { mutableIntStateOf(0) }
    var replyText by remember { mutableStateOf("") }
    var isInternalNote by remember { mutableStateOf(false) }
    var sending by remember { mutableStateOf(false) }

    Scaffold(topBar = { SytimeSubScreenTopBar(title = "工单 #$ticketId", onBack = onBack) }) { innerPadding ->
        Box(modifier = Modifier.fillMaxSize().padding(innerPadding).imePadding()) {
            ApiContent(app = app, path = "/api/tickets/$ticketId", refreshKey = revision) { data, reload ->
                val ticket = data["ticket"]
                val timeline = data["timeline"].array
                val perms = data["permissions"]
                val status = ticket["status"].string
                val canStaff = perms["can_staff"].flag
                val isEnded = status == "resolved" || status == "closed"

                fun changeStatus(next: String) {
                    scope.launch {
                        if (app.act(
                                "/api/tickets/$ticketId/status",
                                method = "PATCH",
                                body = JsonValue.ofStrings(mapOf("status" to next)),
                                success = "工单状态已更新",
                            )
                        ) {
                            revision++
                            reload()
                        }
                    }
                }

                Column(modifier = Modifier.fillMaxSize()) {
                    LazyColumn(
                        modifier = Modifier.weight(1f),
                        contentPadding = PaddingValues(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        item("ticket_header") {
                            ElevatedCard(shape = MaterialTheme.shapes.extraLarge) {
                                Column(
                                    modifier = Modifier.fillMaxWidth().padding(18.dp),
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    Text(ticket["title"].string, style = MaterialTheme.typography.headlineSmall)
                                    val cat = ticket.text("category", "other")
                                    val pri = ticket.text("priority", "normal")
                                    Text(
                                        "${SytimeLabels.ticketStatusNames[status] ?: status} · ${SytimeLabels.ticketCategories[cat] ?: cat} · 优先级 ${SytimeLabels.ticketPriorities[pri] ?: pri}",
                                        style = MaterialTheme.typography.labelMedium,
                                        color = MaterialTheme.colorScheme.primary,
                                    )
                                    PersonRow(
                                        app = app,
                                        user = ticket["author"],
                                        onClick = {
                                            val uid = ticket["user_id"].int
                                            if (uid > 0) onNavigate(AppRoute.Profile(uid))
                                        },
                                    )
                                    SelectionContainer {
                                        Text(ticket["content"].string, style = MaterialTheme.typography.bodyLarge)
                                    }
                                    Text(
                                        "提交于 ${SytimeDate.display(ticket["created_at"])}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )

                                    val assignees = ticket["assignees"].array
                                    if (assignees.isNotEmpty()) {
                                        Text(
                                            "负责人：${assignees.joinToString("、") { it.text("nickname", it["username"].string) }}",
                                            style = MaterialTheme.typography.labelMedium,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }

                                    // Status & Staff quick actions
                                    Row(
                                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        if (canStaff) {
                                            FilledTonalButton(
                                                onClick = {
                                                    scope.launch {
                                                        if (app.act(
                                                                "/api/admin/tickets/$ticketId/assignees",
                                                                method = "PUT",
                                                                body = JsonValue.ofStrings(mapOf("action" to "toggle")),
                                                                success = "负责人已更新",
                                                            )
                                                        ) {
                                                            revision++
                                                        }
                                                    }
                                                },
                                            ) { Text("认领 / 取消认领") }
                                        }
                                        if (!isEnded) {
                                            FilledTonalButton(onClick = { changeStatus("resolved") }) { Text("标为已解决") }
                                            OutlinedButton(onClick = { changeStatus("closed") }) { Text("关闭工单") }
                                        } else {
                                            FilledTonalButton(onClick = { changeStatus("pending") }) { Text("重新打开") }
                                        }
                                    }
                                }
                            }
                        }

                        items(timeline, key = { "tl_${it.id}" }) { item ->
                            val kind = item["kind"].string
                            when (kind) {
                                "event" -> {
                                    Surface(
                                        color = MaterialTheme.colorScheme.surfaceContainerHigh,
                                        shape = CircleShape,
                                        modifier = Modifier.fillMaxWidth(),
                                    ) {
                                        Text(
                                            text = "${item["author"].text("nickname", item["author"]["username"].string)} · ${item["content"].string.ifEmpty { "更新了工单状态" }} · ${SytimeDate.display(item["created_at"])}",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                                        )
                                    }
                                }
                                "internal_note" -> {
                                    OutlinedCard(
                                        shape = MaterialTheme.shapes.large,
                                        colors = CardDefaults.outlinedCardColors(
                                            containerColor = MaterialTheme.colorScheme.tertiaryContainer.copy(alpha = 0.45f),
                                        ),
                                    ) {
                                        Column(
                                            modifier = Modifier.fillMaxWidth().padding(14.dp),
                                            verticalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            Text("仅工作人员可见 · 内部备注", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.tertiary)
                                            PersonRow(app = app, user = item["author"])
                                            SelectionContainer { Text(item["content"].string, style = MaterialTheme.typography.bodyMedium) }
                                            Text(SytimeDate.display(item["created_at"]), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        }
                                    }
                                }
                                else -> {
                                    ElevatedCard(shape = MaterialTheme.shapes.large) {
                                        Column(
                                            modifier = Modifier.fillMaxWidth().padding(14.dp),
                                            verticalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            PersonRow(
                                                app = app,
                                                user = item["author"],
                                                onClick = {
                                                    val uid = item["author"]["id"].int
                                                    if (uid > 0) onNavigate(AppRoute.Profile(uid))
                                                },
                                            )
                                            SelectionContainer { Text(item["content"].string, style = MaterialTheme.typography.bodyMedium) }
                                            Text(
                                                SytimeDate.display(item["created_at"]),
                                                style = MaterialTheme.typography.labelSmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // Reply Composer Bar
                    if (!isEnded || canStaff) {
                        Surface(tonalElevation = 3.dp, modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                if (canStaff) {
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        FilterChip(
                                            selected = !isInternalNote,
                                            onClick = { isInternalNote = false },
                                            label = { Text("公开回复") },
                                        )
                                        FilterChip(
                                            selected = isInternalNote,
                                            onClick = { isInternalNote = true },
                                            label = { Text("内部备注") },
                                        )
                                    }
                                }
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    OutlinedTextField(
                                        value = replyText,
                                        onValueChange = { replyText = it },
                                        placeholder = { Text(if (isInternalNote) "填写仅工作人员可见的内部备注…" else "追加回复内容…") },
                                        maxLines = 4,
                                        modifier = Modifier.weight(1f),
                                    )
                                    FilledTonalButton(
                                        onClick = {
                                            val body = replyText.trim()
                                            if (body.isEmpty() || sending) return@FilledTonalButton
                                            sending = true
                                            scope.launch {
                                                try {
                                                    app.api.request(
                                                        "/api/tickets/$ticketId/replies",
                                                        method = "POST",
                                                        body = JsonValue.ofStrings(
                                                            mapOf(
                                                                "content" to body,
                                                                "kind" to if (isInternalNote) "internal_note" else "reply",
                                                            ),
                                                        ),
                                                    )
                                                    replyText = ""
                                                    revision++
                                                    reload()
                                                } catch (e: Exception) {
                                                    app.postNotice(e.message ?: "发送失败")
                                                } finally {
                                                    sending = false
                                                }
                                            }
                                        },
                                        enabled = !sending && replyText.trim().isNotEmpty(),
                                    ) {
                                        Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = "发送")
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

internal fun titleListItemKey(prefix: String, title: JsonValue, index: Int): String {
    val raw = title["id"].string
        .ifEmpty { title["title_id"].string }
        .ifEmpty { title["rule"].string }
        .ifEmpty { title["name"].string }
    return if (raw.isNotEmpty()) "${prefix}_${raw}_$index" else "${prefix}_$index"
}

@Composable
fun TitlesScreen(
    app: AppState,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var revision by remember { mutableIntStateOf(0) }
    var busy by remember { mutableStateOf(false) }

    fun equip(titleId: JsonValue) {
        if (busy) return
        busy = true
        scope.launch {
            try {
                app.api.request("/api/user/title", method = "PUT", body = JsonValue.ofObject(mapOf("title_id" to titleId)))
                revision++
                app.refreshAccount()
                app.postNotice("头衔佩戴状态已更新")
            } catch (e: Exception) {
                app.postNotice(e.message ?: "更新头衔失败")
            } finally {
                busy = false
            }
        }
    }

    Scaffold(topBar = { SytimeSubScreenTopBar(title = "头衔与成就", onBack = onBack) }) { innerPadding ->
        Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
            ApiContent(app = app, path = "/api/user/titles", refreshKey = revision) { data, _ ->
                val earned = data["titles"].array
                val locked = data["locked"].array.filter { !it["met"].flag }
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    item("earned_hdr") {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("已获得头衔", style = MaterialTheme.typography.titleMedium)
                            TextButton(onClick = { equip(JsonValue.NULL) }, enabled = !busy) { Text("不佩戴头衔") }
                        }
                    }
                    itemsIndexed(earned, key = { idx, title -> titleListItemKey("e", title, idx) }) { _, title ->
                        val equipped = title["equipped"].flag
                        ElevatedCard(
                            onClick = { equip(title["id"]) },
                            shape = MaterialTheme.shapes.large,
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(16.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    TitleBadge(name = title["name"].string, hue = title.text("hue", "teal"))
                                    if (title["description"].string.isNotEmpty()) {
                                        Text(title["description"].string, style = MaterialTheme.typography.bodySmall)
                                    }
                                    Text(
                                        if (title["source"].string == "auto") "自动获得" else "管理员授予",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                if (equipped) {
                                    Icon(
                                        Icons.Rounded.CheckCircle,
                                        contentDescription = "已佩戴",
                                        tint = MaterialTheme.colorScheme.primary,
                                    )
                                }
                            }
                        }
                    }

                    if (locked.isEmpty() && earned.isEmpty()) {
                        item("none") {
                            SytimeEmptyState(
                                title = "还没有头衔",
                                description = "参与校园生活，慢慢点亮属于你的成就吧。",
                                icon = Icons.Rounded.WorkspacePremium,
                            )
                        }
                    }
                    if (locked.isNotEmpty()) {
                        item("locked_hdr") {
                            Text("继续探索", style = MaterialTheme.typography.titleMedium)
                        }
                    }
                    itemsIndexed(locked, key = { idx, title -> titleListItemKey("l", title, idx) }) { _, title ->
                        val progress = (title["progress"].double ?: 0.0).toFloat()
                        val target = maxOf(1f, (title["target"].double ?: 1.0).toFloat())
                        OutlinedCard(shape = MaterialTheme.shapes.large) {
                            Column(
                                modifier = Modifier.fillMaxWidth().padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Icon(Icons.Rounded.Lock, contentDescription = null, modifier = Modifier.size(18.dp))
                                    Text(title["name"].string, style = MaterialTheme.typography.titleSmall)
                                }
                                Text(
                                    title.text("description", title["rule_label"].string),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                LinearProgressIndicator(
                                    progress = { (progress / target).coerceIn(0f, 1f) },
                                    modifier = Modifier.fillMaxWidth(),
                                )
                                Text(
                                    title.text("text", "${title["progress"].string} / ${title["target"].string}"),
                                    style = MaterialTheme.typography.labelSmall,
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
fun PublicTitlesSection(app: AppState, userId: Int) {
    OutlinedCard(shape = MaterialTheme.shapes.large) {
        Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("已获得头衔", style = MaterialTheme.typography.titleMedium)
            ApiContent(app = app, path = "/api/users/$userId/titles", authenticated = false, enablePullToRefresh = false) { data, _ ->
                val list = data["titles"].array
                if (list.isEmpty()) {
                    Text("暂无公开头衔", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                } else {
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        list.forEach { t -> TitleBadge(name = t["name"].string, hue = t.text("hue", "teal")) }
                    }
                }
            }
        }
    }
}

private fun newCollectionForm(app: AppState): NativeFormRequest = NativeFormRequest(
    title = "新建收藏夹",
    path = "/api/collections",
    fields = buildList {
        add(FormFieldSpec("name", "收藏夹名称", maxLength = 40))
        if (app.isStudent) {
            add(FormFieldSpec("is_public", "公开收藏夹", FormFieldKind.Toggle, required = false))
        }
    },
    initial = if (app.isStudent) {
        mapOf("is_public" to if (app.user["collection_default_public"].flag) "1" else "0")
    } else {
        emptyMap()
    },
    fixed = mapOf("section" to JsonValue.ofString("shops"), "is_public" to JsonValue.ofNumber(0)),
    successMessage = "收藏夹已创建",
)

@Composable
fun CollectionsScreen(
    app: AppState,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    var formRequest by remember { mutableStateOf<NativeFormRequest?>(null) }
    var revision by remember { mutableIntStateOf(0) }

    Scaffold(
        topBar = { SytimeSubScreenTopBar(title = "我的收藏", onBack = onBack) },
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = { formRequest = newCollectionForm(app) },
                icon = { Icon(Icons.Rounded.CreateNewFolder, contentDescription = null) },
                text = { Text("新建收藏夹") },
            )
        },
    ) { innerPadding ->
        Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
            ApiContent(app = app, path = "/api/collections?section=shops", refreshKey = revision) { data, _ ->
                val list = data["collections"].array
                val defaultId = data["defaults"]["shops"].id
                if (list.isEmpty()) {
                    SytimeEmptyState(title = "还没有收藏夹", icon = Icons.Rounded.Bookmark)
                } else {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 92.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        items(list, key = { it.id }) { col ->
                            val isPublic = col["is_public"].flag
                            ElevatedCard(
                                onClick = { onNavigate(AppRoute.CollectionDetail(col["id"].int, true)) },
                                shape = MaterialTheme.shapes.large,
                            ) {
                                ListItem(
                                    headlineContent = { Text(col["name"].string, fontWeight = FontWeight.Medium) },
                                    supportingContent = { Text("${if (isPublic) "公开" else "私密"} · ${col["items_count"].int} 家店铺") },
                                    leadingContent = {
                                        Icon(
                                            if (isPublic) Icons.Rounded.Folder else Icons.Rounded.Lock,
                                            contentDescription = null,
                                            tint = MaterialTheme.colorScheme.primary,
                                        )
                                    },
                                    trailingContent = {
                                        if (defaultId == col.id) {
                                            Icon(Icons.Rounded.Star, contentDescription = "默认收藏夹", tint = Color(0xFFE69500))
                                        }
                                    },
                                )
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
                revision++
            },
        )
    }
}

@Composable
fun PublicCollectionsSection(
    app: AppState,
    userId: Int,
    onNavigate: (AppRoute) -> Unit,
) {
    OutlinedCard(shape = MaterialTheme.shapes.large) {
        Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("公开收藏夹", style = MaterialTheme.typography.titleMedium)
            ApiContent(app = app, path = "/api/users/$userId/collections", authenticated = false, enablePullToRefresh = false) { data, _ ->
                val list = data["collections"].array
                if (list.isEmpty()) {
                    Text("暂无公开收藏夹", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                } else {
                    list.forEach { col ->
                        ListItem(
                            headlineContent = { Text(col["name"].string) },
                            leadingContent = { Icon(Icons.Rounded.Folder, contentDescription = null) },
                            modifier = Modifier.clickable { onNavigate(AppRoute.CollectionDetail(col["id"].int, false)) },
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun CollectionPickerSheet(
    app: AppState,
    shopId: Int,
    onDismiss: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var revision by remember { mutableIntStateOf(0) }
    var busy by remember { mutableStateOf(false) }
    var formRequest by remember { mutableStateOf<NativeFormRequest?>(null) }

    ModalBottomSheet(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("加入收藏夹", style = MaterialTheme.typography.titleLarge)
                TextButton(onClick = { formRequest = newCollectionForm(app) }) { Text("新建") }
            }
            ApiContent(
                app = app,
                path = "/api/collections?section=shops",
                refreshKey = revision,
                enablePullToRefresh = false,
            ) { data, _ ->
                val cols = data["collections"].array
                if (cols.isEmpty()) {
                    Text("暂无收藏夹，请先点击右上角「新建」。", style = MaterialTheme.typography.bodyMedium)
                } else {
                    cols.forEach { col ->
                        ListItem(
                            headlineContent = { Text(col["name"].string) },
                            supportingContent = { Text(if (col["is_public"].flag) "公开" else "私密") },
                            leadingContent = { Icon(Icons.Rounded.Folder, contentDescription = null) },
                            modifier = Modifier.clickable(enabled = !busy) {
                                busy = true
                                scope.launch {
                                    try {
                                        val res = app.api.request(
                                            "/api/collections/${col.id}/items",
                                            method = "POST",
                                            body = JsonValue.ofObject(
                                                mapOf(
                                                    "item_type" to JsonValue.ofString("shop"),
                                                    "item_id" to JsonValue.ofNumber(shopId),
                                                ),
                                            ),
                                        )
                                        app.postNotice(if (res["added"].flag) "已加入收藏夹" else "已在收藏夹中")
                                        onDismiss()
                                    } catch (e: Exception) {
                                        app.postNotice(e.message ?: "收藏失败")
                                    } finally {
                                        busy = false
                                    }
                                }
                            },
                        )
                    }
                }
            }
            Spacer(Modifier.height(20.dp))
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

@Composable
fun CollectionDetailScreen(
    app: AppState,
    collectionId: Int,
    own: Boolean,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var page by remember { mutableIntStateOf(0) }
    var revision by remember { mutableIntStateOf(0) }
    var formRequest by remember { mutableStateOf<NativeFormRequest?>(null) }

    Scaffold(topBar = { SytimeSubScreenTopBar(title = "收藏夹", onBack = onBack) }) { innerPadding ->
        Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
            ApiContent(
                app = app,
                path = "/api/collections/$collectionId/items?page=${page + 1}",
                authenticated = own,
                refreshKey = revision,
            ) { data, _ ->
                val col = data["collection"]
                val isPublic = col["is_public"].flag
                val items = data["items"].array

                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    item("hdr") {
                        ElevatedCard(shape = MaterialTheme.shapes.extraLarge) {
                            Column(
                                modifier = Modifier.fillMaxWidth().padding(18.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Text(col["name"].string, style = MaterialTheme.typography.headlineSmall)
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Icon(
                                        if (isPublic) Icons.Rounded.Public else Icons.Rounded.Lock,
                                        contentDescription = null,
                                        modifier = Modifier.size(16.dp),
                                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                    Text(
                                        if (isPublic) "公开收藏夹" else "私密收藏夹",
                                        style = MaterialTheme.typography.labelMedium,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                if (own) {
                                    Row(
                                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        FilledTonalButton(
                                            onClick = {
                                                scope.launch {
                                                    if (app.act(
                                                            "/api/user/settings/collection",
                                                            method = "PUT",
                                                            body = JsonValue.ofObject(mapOf("default_collection_shops" to JsonValue.ofNumber(collectionId))),
                                                            success = "已设为默认收藏夹",
                                                        )
                                                    ) {
                                                        app.refreshAccount()
                                                    }
                                                }
                                            },
                                        ) { Text("设为默认") }
                                        OutlinedButton(
                                            onClick = {
                                                formRequest = NativeFormRequest(
                                                    title = "重命名收藏夹",
                                                    path = "/api/collections/$collectionId",
                                                    method = "PUT",
                                                    fields = listOf(FormFieldSpec("name", "名称", maxLength = 40)),
                                                    initial = mapOf("name" to col["name"].string),
                                                )
                                            },
                                        ) {
                                            Icon(Icons.Rounded.Edit, contentDescription = null, modifier = Modifier.size(16.dp))
                                            Spacer(Modifier.width(4.dp))
                                            Text("重命名")
                                        }
                                        if (app.isStudent || isPublic) {
                                            OutlinedButton(
                                                onClick = {
                                                    formRequest = NativeFormRequest(
                                                        title = "修改公开状态",
                                                        path = "/api/collections/$collectionId/public",
                                                        method = "PUT",
                                                        fixed = mapOf("is_public" to JsonValue.ofNumber(if (isPublic) 0 else 1)),
                                                        confirmation = if (isPublic) "确认改为私密收藏夹？" else "改为公开后，所有访客都可以在你的主页查看其中的店铺。确认公开？",
                                                    )
                                                },
                                            ) { Text(if (isPublic) "改为私密" else "改为公开") }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    if (items.isEmpty()) {
                        item("empty") {
                            SytimeEmptyState(
                                title = "收藏夹还是空的",
                                description = "在店铺详情点击收藏，保存喜欢的小店。",
                                icon = Icons.Rounded.Bookmark,
                            )
                        }
                    } else {
                        items(items, key = { it["item_id"].string + "_" + it.id }) { item ->
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                if (item["deleted"].flag) {
                                    OutlinedCard(shape = MaterialTheme.shapes.large) {
                                        ListItem(
                                            headlineContent = { Text("该店铺已被删除") },
                                            leadingContent = { Icon(Icons.Rounded.Storefront, contentDescription = null) },
                                        )
                                    }
                                } else {
                                    ShopCard(
                                        shop = item["shop"],
                                        onClick = { onNavigate(AppRoute.Shop(item["item_id"].int)) },
                                    )
                                }
                                if (own) {
                                    TextButton(
                                        onClick = {
                                            scope.launch {
                                                if (app.act(
                                                        "/api/collections/$collectionId/items/shop/${item["item_id"].int}",
                                                        method = "DELETE",
                                                        success = "已从当前收藏夹移除",
                                                    )
                                                ) {
                                                    revision++
                                                }
                                            }
                                        },
                                    ) {
                                        Icon(Icons.Rounded.DeleteOutline, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(Modifier.width(4.dp))
                                        Text("从当前收藏夹移除")
                                    }
                                }
                            }
                        }
                    }

                    item("paging") {
                        PaginationBar(page = page, total = data["total"].int, onPageChange = { page = it })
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

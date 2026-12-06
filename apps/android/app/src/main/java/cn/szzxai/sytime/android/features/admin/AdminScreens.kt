package cn.szzxai.sytime.android.features.admin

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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.automirrored.rounded.FactCheck
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Campaign
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Dashboard
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Feedback
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.Group
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.WorkspacePremium
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedCard
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import cn.szzxai.sytime.android.core.AppRoute
import cn.szzxai.sytime.android.core.AppState
import cn.szzxai.sytime.android.core.JsonValue
import cn.szzxai.sytime.android.core.SytimeApiClient
import cn.szzxai.sytime.android.core.SytimeDate
import cn.szzxai.sytime.android.core.SytimeLabels
import cn.szzxai.sytime.android.ui.components.ApiContent
import cn.szzxai.sytime.android.ui.components.FormFieldKind
import cn.szzxai.sytime.android.ui.components.FormFieldSpec
import cn.szzxai.sytime.android.ui.components.NativeFormDialog
import cn.szzxai.sytime.android.ui.components.NativeFormRequest
import cn.szzxai.sytime.android.ui.components.NativeMarkdownView
import cn.szzxai.sytime.android.ui.components.NativeTextDiff
import cn.szzxai.sytime.android.ui.components.PaginationBar
import cn.szzxai.sytime.android.ui.components.PersonRow
import cn.szzxai.sytime.android.ui.components.RemotePicture
import cn.szzxai.sytime.android.ui.components.SytimeEmptyState
import cn.szzxai.sytime.android.ui.components.SytimeSubScreenTopBar
import cn.szzxai.sytime.android.ui.components.TitleBadge
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun AdminDashboardScreen(
    app: AppState,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    Scaffold(topBar = { SytimeSubScreenTopBar(title = "审核与运营", onBack = onBack) }) { innerPadding ->
        if (!app.isStaff) {
            SytimeEmptyState(
                title = "无权访问",
                description = "管理后台仅对管理员与运营者开放。",
                icon = Icons.Rounded.Lock,
                modifier = Modifier.fillMaxSize().padding(innerPadding),
            )
            return@Scaffold
        }
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(innerPadding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item("workbench") {
                OutlinedCard(shape = MaterialTheme.shapes.extraLarge) {
                    Column {
                        AdminEntryRow(Icons.Rounded.Dashboard, "工作概览", "待审核统计、工单与今日处理量") {
                            onNavigate(AppRoute.AdminOverview)
                        }
                        HorizontalDivider()
                        AdminEntryRow(Icons.AutoMirrored.Rounded.FactCheck, "审核中心", "统一审核资料、评价、店铺与 Wiki") {
                            onNavigate(AppRoute.AdminReviews())
                        }
                        HorizontalDivider()
                        AdminEntryRow(Icons.Rounded.Group, "用户管理", "搜索账号、社盟核验、封禁与角色") {
                            onNavigate(AppRoute.AdminUsers)
                        }
                        HorizontalDivider()
                        AdminEntryRow(Icons.Rounded.Feedback, "工单处理", "认领、协办、公开回复与内部备注") {
                            onNavigate(AppRoute.AdminTickets)
                        }
                    }
                }
            }
            item("operations") {
                OutlinedCard(shape = MaterialTheme.shapes.extraLarge) {
                    Column {
                        AdminEntryRow(Icons.Rounded.Folder, "Wiki 目录管理", "维护一级与二级百科文件夹") {
                            onNavigate(AppRoute.WikiFolderManage)
                        }
                        HorizontalDivider()
                        AdminEntryRow(Icons.Rounded.Campaign, "站点内容", "横幅提示、更新公告与站内系统通知") {
                            onNavigate(AppRoute.AdminContent)
                        }
                        HorizontalDivider()
                        AdminEntryRow(Icons.Rounded.WorkspacePremium, "头衔管理", "头衔目录、传统色调与自动发放规则") {
                            onNavigate(AppRoute.AdminTitles)
                        }
                        if (app.isOperator) {
                            HorizontalDivider()
                            AdminEntryRow(Icons.Rounded.History, "操作记录", "运营者只读审计日志") {
                                onNavigate(AppRoute.AdminAudit)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun AdminEntryRow(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    title: String,
    subtitle: String,
    onClick: () -> Unit,
) {
    ListItem(
        headlineContent = { Text(title, fontWeight = FontWeight.Medium) },
        supportingContent = { Text(subtitle) },
        leadingContent = { Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.primary) },
        modifier = Modifier.clickable(onClick = onClick),
    )
}

@Composable
fun AdminOverviewScreen(
    app: AppState,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    Scaffold(topBar = { SytimeSubScreenTopBar(title = "工作概览", onBack = onBack) }) { innerPadding ->
        Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
            ApiContent(app = app, path = "/api/admin/overview") { data, _ ->
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    item("kpis") {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                KpiCard("待审核申请", data["pending"].string, Modifier.weight(1f))
                                KpiCard("待处理工单", data["tickets"].string, Modifier.weight(1f))
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                KpiCard("今日已处理", data["reviewed_today"].string, Modifier.weight(1f))
                                KpiCard("社区账号", data["users"].string, Modifier.weight(1f))
                            }
                        }
                    }
                    item("dist_hdr") {
                        Text("待办分布（点击进入对应审核队列）", style = MaterialTheme.typography.titleMedium)
                    }
                    val counts = data["counts"].array
                    if (counts.isEmpty()) {
                        item("all_clear") {
                            SytimeEmptyState(title = "所有待办都处理完了", description = "当前没有待审核申请。", icon = Icons.AutoMirrored.Rounded.FactCheck)
                        }
                    } else {
                        items(counts, key = { it["kind"].string }) { row ->
                            val k = row["kind"].string
                            ElevatedCard(
                                onClick = { onNavigate(AppRoute.AdminReviews(k)) },
                                shape = MaterialTheme.shapes.large,
                            ) {
                                ListItem(
                                    headlineContent = { Text(SytimeLabels.kindNames[k] ?: k) },
                                    trailingContent = {
                                        Surface(color = MaterialTheme.colorScheme.primaryContainer, shape = CircleShape) {
                                            Text(
                                                row["count"].string,
                                                style = MaterialTheme.typography.labelLarge,
                                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp),
                                            )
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
}

@Composable
private fun KpiCard(title: String, value: String, modifier: Modifier = Modifier) {
    ElevatedCard(shape = MaterialTheme.shapes.large, modifier = modifier) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(title, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(value.ifEmpty { "0" }, style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.primary)
        }
    }
}

@Composable
fun AdminReviewsScreen(
    app: AppState,
    initialKind: String = "",
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    var status by remember { mutableStateOf("pending") }
    var kind by remember(initialKind) { mutableStateOf(initialKind) }
    var sort by remember { mutableStateOf("newest") }
    var query by remember { mutableStateOf("") }
    var effectiveQuery by remember { mutableStateOf("") }
    var page by remember { mutableIntStateOf(0) }

    LaunchedEffect(query) {
        delay(250L)
        if (effectiveQuery != query.trim()) {
            effectiveQuery = query.trim()
            page = 0
        }
    }

    val path = remember(status, kind, sort, effectiveQuery, page) {
        SytimeApiClient.path(
            "/api/admin/reviews",
            mapOf(
                "status" to status,
                "kind" to kind,
                "sort" to sort,
                "q" to effectiveQuery,
                "offset" to (page * 20).toString(),
            ),
        )
    }

    Scaffold(topBar = { SytimeSubScreenTopBar(title = "审核中心", onBack = onBack) }) { innerPadding ->
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                placeholder = { Text("搜索申请人、用户名、展示 ID、编号或内容") },
                leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                trailingIcon = {
                    if (query.isNotEmpty()) {
                        IconButton(onClick = { query = "" }) { Icon(Icons.Rounded.Close, contentDescription = "清除") }
                    }
                },
                singleLine = true,
                shape = CircleShape,
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp),
            )

            Box(modifier = Modifier.weight(1f)) {
                ApiContent(app = app, path = path) { data, _ ->
                    val statusCounts = data["status_counts"]
                    val kindCounts = data["kind_counts"]
                    val requests = data["requests"].array
                    val siblingIds = remember(requests) { requests.map { it["id"].int } }

                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        item("filters") {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Row(
                                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    listOf(
                                        "pending" to "待审核",
                                        "approved" to "已通过",
                                        "rejected" to "未通过",
                                        "withdrawn" to "已撤回",
                                        "all" to "全部",
                                    ).forEach { (k, l) ->
                                        val c = statusCounts[k].int
                                        FilterChip(
                                            selected = status == k,
                                            onClick = { status = k; page = 0 },
                                            label = { Text(if (!statusCounts.isNull) "$l ($c)" else l) },
                                        )
                                    }
                                }
                                Row(
                                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    FilterChip(
                                        selected = kind.isEmpty(),
                                        onClick = { kind = ""; page = 0 },
                                        label = { Text("全部类型") },
                                    )
                                    SytimeLabels.kindNames.forEach { (k, l) ->
                                        val c = kindCounts[k].int
                                        FilterChip(
                                            selected = kind == k,
                                            onClick = { kind = if (kind == k) "" else k; page = 0 },
                                            label = { Text(if (c > 0) "$l ($c)" else l) },
                                        )
                                    }
                                }
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        FilterChip(
                                            selected = sort == "newest",
                                            onClick = { sort = "newest"; page = 0 },
                                            label = { Text("最新提交") },
                                        )
                                        FilterChip(
                                            selected = sort == "oldest",
                                            onClick = { sort = "oldest"; page = 0 },
                                            label = { Text("最早提交") },
                                        )
                                    }
                                    if (kind.isNotEmpty() || effectiveQuery.isNotEmpty() || status != "pending") {
                                        TextButton(
                                            onClick = {
                                                status = "pending"
                                                kind = ""
                                                sort = "newest"
                                                query = ""
                                                effectiveQuery = ""
                                                page = 0
                                            },
                                        ) { Text("重置筛选") }
                                    }
                                }
                            }
                        }

                        if (requests.isEmpty()) {
                            item("empty") { SytimeEmptyState(title = "暂无相关申请", icon = Icons.AutoMirrored.Rounded.FactCheck) }
                        } else {
                            items(requests, key = { it.id }) { row ->
                                ElevatedCard(
                                    onClick = { onNavigate(AppRoute.AdminReviewDetail(row["id"].int, siblingIds)) },
                                    shape = MaterialTheme.shapes.large,
                                ) {
                                    Column(
                                        modifier = Modifier.fillMaxWidth().padding(16.dp),
                                        verticalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                        ) {
                                            Text(
                                                "${SytimeLabels.kindNames[row["kind"].string] ?: row["kind"].string} · #${row.id}",
                                                style = MaterialTheme.typography.titleMedium,
                                            )
                                            Text(
                                                SytimeLabels.statusNames[row["status"].string] ?: row["status"].string,
                                                style = MaterialTheme.typography.labelMedium,
                                                color = MaterialTheme.colorScheme.primary,
                                            )
                                        }
                                        val summary = row["summary"].string
                                        if (summary.isNotEmpty()) {
                                            Text(summary, style = MaterialTheme.typography.bodyMedium, maxLines = 2)
                                        }
                                        Text(
                                            "申请人：${SytimeLabels.userPrimaryName(row)} (${SytimeLabels.userHandleLabel(row)}) · ${SytimeDate.display(row["created_at"])}",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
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
    }
}

@Composable
fun AdminReviewDetailScreen(
    app: AppState,
    requestId: Int,
    siblingIds: List<Int> = emptyList(),
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var activeId by remember(requestId) { mutableIntStateOf(requestId) }
    var revision by remember { mutableIntStateOf(0) }
    var reason by remember(activeId) { mutableStateOf("") }
    var wikiShowDiff by remember { mutableStateOf(true) }
    var confirmDecision by remember { mutableStateOf<String?>(null) }
    var submitting by remember { mutableStateOf(false) }

    val currentIdx = siblingIds.indexOf(activeId)
    val prevId = if (currentIdx > 0) siblingIds[currentIdx - 1] else null
    val nextId = if (currentIdx in 0 until siblingIds.lastIndex) siblingIds[currentIdx + 1] else null

    Scaffold(
        topBar = {
            SytimeSubScreenTopBar(
                title = "审核申请 #$activeId",
                onBack = onBack,
                actions = {
                    if (prevId != null) {
                        IconButton(onClick = { activeId = prevId }) {
                            Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "上一条申请")
                        }
                    }
                    if (nextId != null) {
                        IconButton(onClick = { activeId = nextId }) {
                            Icon(Icons.AutoMirrored.Rounded.ArrowForward, contentDescription = "下一条申请")
                        }
                    }
                },
            )
        },
    ) { innerPadding ->
        Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
            ApiContent(app = app, path = "/api/admin/reviews/$activeId", refreshKey = revision) { data, reload ->
                val req = data["request"]
                val payload = req["payload"]
                val status = req["status"].string
                val applicantName = SytimeLabels.userPrimaryName(req)

                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    item("applicant") {
                        ElevatedCard(shape = MaterialTheme.shapes.extraLarge) {
                            Column(
                                modifier = Modifier.fillMaxWidth().padding(18.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text(
                                        SytimeLabels.kindNames[req["kind"].string] ?: req["kind"].string,
                                        style = MaterialTheme.typography.titleLarge,
                                    )
                                    Text(
                                        SytimeLabels.statusNames[status] ?: status,
                                        style = MaterialTheme.typography.labelLarge,
                                        color = MaterialTheme.colorScheme.primary,
                                    )
                                }
                                PersonRow(
                                    app = app,
                                    user = req,
                                    onClick = {
                                        val uid = req["user_id"].int
                                        if (uid > 0) onNavigate(AppRoute.Profile(uid))
                                    },
                                )
                                Text(
                                    "拾光号：${SytimeLabels.userHandleLabel(req)} · UID ${req["user_id"].int} · 账号状态：${SytimeLabels.statusNames[req.text("applicant_status", "active")] ?: "正常"}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                if (req["auth_source"].string == "sso" || req["student_number"].string.isNotEmpty()) {
                                    Text(
                                        "社盟同步 · 新生号：${req.text("student_number", "未提供")} · 班级：${req.text("class_name", "未提供")}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.primary,
                                    )
                                }
                                Text(
                                    "提交时间：${SytimeDate.display(req["created_at"])}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }

                    item("payload") {
                        OutlinedCard(shape = MaterialTheme.shapes.extraLarge) {
                            Column(
                                modifier = Modifier.fillMaxWidth().padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Text("申请内容 · 审核通过前保密", style = MaterialTheme.typography.titleMedium)
                                ModerationPayloadContent(
                                    app = app,
                                    payload = payload,
                                    wikiShowDiff = wikiShowDiff,
                                    onToggleWikiDiff = { wikiShowDiff = it },
                                    onNavigate = onNavigate,
                                )
                            }
                        }
                    }

                    if (status == "pending") {
                        item("decision") {
                            ElevatedCard(shape = MaterialTheme.shapes.extraLarge) {
                                Column(
                                    modifier = Modifier.fillMaxWidth().padding(18.dp),
                                    verticalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    Text("审核决定", style = MaterialTheme.typography.titleMedium)
                                    if (req["user_id"].int == app.user["id"].int) {
                                        Text(
                                            "不能审核自己提交的申请。",
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    } else {
                                        Row(
                                            modifier = Modifier.horizontalScroll(rememberScrollState()),
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            listOf(
                                                "内容核实无误",
                                                "信息不完整，请补充后重新提交",
                                                "不符合社区规范",
                                                "存在重复内容",
                                            ).forEach { preset ->
                                                AssistChip(
                                                    onClick = { reason = preset },
                                                    label = { Text(preset) },
                                                )
                                            }
                                        }
                                        OutlinedTextField(
                                            value = reason,
                                            onValueChange = { reason = it },
                                            label = { Text("处理说明（拒绝时必填，最多 500 字）") },
                                            minLines = 3,
                                            isError = reason.length > 500,
                                            supportingText = { Text("${reason.length} / 500") },
                                            modifier = Modifier.fillMaxWidth(),
                                        )
                                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                            Button(
                                                onClick = { confirmDecision = "approve" },
                                                enabled = !submitting && reason.length <= 500,
                                                modifier = Modifier.weight(1f),
                                            ) { Text("通过申请") }
                                            OutlinedButton(
                                                onClick = {
                                                    if (reason.trim().isEmpty()) {
                                                        app.postNotice("拒绝申请前必须填写处理说明")
                                                    } else {
                                                        confirmDecision = "reject"
                                                    }
                                                },
                                                enabled = !submitting && reason.length <= 500,
                                                modifier = Modifier.weight(1f),
                                            ) { Text("拒绝申请", color = MaterialTheme.colorScheme.error) }
                                        }
                                    }
                                }
                            }
                        }
                    } else {
                        item("reviewed_info") {
                            OutlinedCard(shape = MaterialTheme.shapes.large) {
                                Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text("处理结果", style = MaterialTheme.typography.titleMedium)
                                    Text("处理说明：${req.text("reason", "无补充说明")}")
                                    Text("处理时间：${SytimeDate.display(req["reviewed_at"])}", style = MaterialTheme.typography.bodySmall)
                                    val reviewerName = req.text("reviewer_real_name", req.text("reviewer_username", req["reviewer_nickname"].string))
                                    if (reviewerName.isNotEmpty()) {
                                        Text("审核人：$reviewerName", style = MaterialTheme.typography.bodySmall)
                                    }
                                    val pubRoute = AppRoute.parse(req["target_url"].string)
                                    if (status == "approved" && pubRoute != null) {
                                        FilledTonalButton(onClick = { onNavigate(pubRoute) }) { Text("查看公开页面") }
                                    }
                                }
                            }
                        }
                    }
                }

                confirmDecision?.let { decision ->
                    AlertDialog(
                        onDismissRequest = { confirmDecision = null },
                        title = { Text(if (decision == "approve") "确认通过申请？" else "确认拒绝申请？") },
                        text = {
                            Text(
                                buildString {
                                    append("申请人：$applicantName (${SytimeLabels.userHandleLabel(req)})\n")
                                    if (decision == "approve") {
                                        append("通过后立即生效并通知申请人。")
                                    } else {
                                        append("将发送处理说明：${reason.trim()}")
                                    }
                                },
                            )
                        },
                        confirmButton = {
                            Button(
                                onClick = {
                                    confirmDecision = null
                                    submitting = true
                                    scope.launch {
                                        try {
                                            app.api.request(
                                                "/api/admin/reviews/$activeId/decision",
                                                method = "POST",
                                                body = JsonValue.ofStrings(
                                                    mapOf("decision" to decision, "reason" to reason.trim()),
                                                ),
                                            )
                                            app.postNotice(if (decision == "approve") "申请已通过并通知申请人" else "申请已拒绝并通知申请人")
                                            revision++
                                            reload()
                                        } catch (e: Exception) {
                                            app.postNotice(e.message ?: "处理失败，请刷新查看")
                                        } finally {
                                            submitting = false
                                        }
                                    }
                                },
                            ) { Text("确认提交") }
                        },
                        dismissButton = {
                            TextButton(onClick = { confirmDecision = null }) { Text("返回检查") }
                        },
                    )
                }
            }
        }
    }
}

private val payloadLabels = mapOf(
    "value" to "新内容",
    "before" to "原内容",
    "extra_info" to "补充信息",
    "dish_id" to "菜品编号",
    "shop_id" to "店铺编号",
    "name" to "名称",
    "title" to "标题",
    "folder_path" to "归属目录",
    "summary" to "编辑摘要",
    "rating" to "评分",
    "comment" to "评价",
    "content" to "内容",
    "guests" to "用餐人数",
    "total_price" to "总价",
    "remove_image" to "移除旧图",
    "appeal_reason" to "申诉理由",
    "address" to "地址",
    "type" to "类型",
    "lat" to "纬度 GCJ-02",
    "lng" to "经度 GCJ-02",
    "campus_distance_m" to "校园距离（米）",
    "campus_walk_min" to "校园步行时间（分）",
    "metro_station" to "地铁站",
    "metro_exit" to "地铁出口",
    "metro_distance_m" to "地铁距离（米）",
    "metro_walk_min" to "地铁步行时间（分）",
    "location_note" to "位置说明",
    "dianping_url" to "点评链接",
)

@Composable
private fun ModerationPayloadContent(
    app: AppState,
    payload: JsonValue,
    wikiShowDiff: Boolean,
    onToggleWikiDiff: (Boolean) -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    val entries = payload.obj.entries.sortedBy { it.key }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        entries.forEach { (key, value) ->
            when {
                key == "image_data" || key == "image_url" -> {
                    if (value.string.isNotEmpty()) {
                        RemotePicture(
                            app = app,
                            path = value.string,
                            contentDescription = "待审核图片",
                            contentScale = ContentScale.Fit,
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 140.dp, max = 300.dp)
                                .clip(MaterialTheme.shapes.medium),
                        )
                    }
                }
                key == "markdown" -> {
                    if (!payload["before_markdown"].isNull) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("Wiki 差异对比 / 渲染预览", style = MaterialTheme.typography.labelLarge)
                            Switch(checked = wikiShowDiff, onCheckedChange = onToggleWikiDiff)
                        }
                        if (wikiShowDiff) {
                            NativeTextDiff(before = payload["before_markdown"].string, after = value.string)
                        } else {
                            NativeMarkdownView(app = app, source = value.string, onNavigate = onNavigate)
                        }
                    } else {
                        NativeMarkdownView(app = app, source = value.string, onNavigate = onNavigate)
                    }
                }
                key == "before_markdown" -> Unit
                key == "images" -> {
                    value.array.forEach { img ->
                        RemotePicture(
                            app = app,
                            path = "/api/wiki/images/${img.string}",
                            contentDescription = "Wiki 待审核配图",
                            contentScale = ContentScale.Fit,
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 120.dp, max = 260.dp)
                                .clip(MaterialTheme.shapes.medium),
                        )
                    }
                }
                value.array.isNotEmpty() -> {
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(payloadLabels[key] ?: key, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(value.array.joinToString("、") { it.string }, style = MaterialTheme.typography.bodyMedium)
                    }
                }
                !value.isNull -> {
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(payloadLabels[key] ?: key, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        SelectionContainer {
                            Text(value.string.ifEmpty { "无" }, style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun AdminUsersScreen(
    app: AppState,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    var search by remember { mutableStateOf("") }
    var effective by remember { mutableStateOf("") }
    var page by remember { mutableIntStateOf(0) }

    LaunchedEffect(search) {
        delay(250L)
        if (effective != search.trim()) {
            effective = search.trim()
            page = 0
        }
    }

    val path = remember(effective, page) {
        SytimeApiClient.path("/api/admin/users", mapOf("search" to effective, "offset" to (page * 20).toString()))
    }

    Scaffold(topBar = { SytimeSubScreenTopBar(title = "用户管理", onBack = onBack) }) { innerPadding ->
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
            OutlinedTextField(
                value = search,
                onValueChange = { search = it },
                placeholder = { Text("搜索用户名、姓名、昵称或展示 ID") },
                leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                singleLine = true,
                shape = CircleShape,
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
            )
            Box(modifier = Modifier.weight(1f)) {
                ApiContent(app = app, path = path) { data, _ ->
                    val users = data["users"].array
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        if (users.isEmpty()) {
                            item("empty") { SytimeEmptyState(title = "没有匹配账号", icon = Icons.Rounded.Group) }
                        }
                        items(users, key = { it.id }) { user ->
                            ElevatedCard(
                                onClick = { onNavigate(AppRoute.AdminUserDetail(user["id"].int)) },
                                shape = MaterialTheme.shapes.large,
                            ) {
                                Column(
                                    modifier = Modifier.fillMaxWidth().padding(14.dp),
                                    verticalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    PersonRow(app = app, user = user)
                                    Text(
                                        "${SytimeLabels.userHandleLabel(user)} · UID ${user["id"].int} · ${SytimeLabels.statusNames[user["status"].string] ?: user["status"].string}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                    if (user["auth_source"].string == "sso") {
                                        Text(
                                            "新生号：${user.text("student_number", "未提供")} · 班级：${user.text("class_name", "未提供")}",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.primary,
                                        )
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
    }
}

@Composable
fun AdminUserDetailScreen(
    app: AppState,
    userId: Int,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    var formRequest by remember { mutableStateOf<NativeFormRequest?>(null) }
    var revision by remember { mutableIntStateOf(0) }

    fun canManage(target: JsonValue): Boolean {
        val weights = mapOf("user" to 1, "student" to 2, "teacher" to 2, "admin" to 3, "operator" to 4)
        return userId != app.user["id"].int &&
            (weights[app.user["role"].string] ?: 0) > (weights[target["role"].string] ?: 9)
    }

    Scaffold(topBar = { SytimeSubScreenTopBar(title = "账号详情 #$userId", onBack = onBack) }) { innerPadding ->
        Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
            ApiContent(app = app, path = "/api/admin/users/$userId", refreshKey = revision) { data, _ ->
                val user = data["user"]
                val manageable = canManage(user)
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    item("info") {
                        ElevatedCard(shape = MaterialTheme.shapes.extraLarge) {
                            Column(modifier = Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                PersonRow(app = app, user = user, onClick = { onNavigate(AppRoute.Profile(userId)) })
                                Text("状态：${SytimeLabels.statusNames[user["status"].string] ?: user["status"].string}")
                                Text("拾光号：${SytimeLabels.userHandleLabel(user)}")
                                if (user["auth_source"].string == "sso") {
                                    Text("新生号：${user.text("student_number", "未提供")} · 班级：${user.text("class_name", "未提供")}")
                                }
                            }
                        }
                    }
                    if (manageable) {
                        item("actions") {
                            OutlinedCard(shape = MaterialTheme.shapes.extraLarge) {
                                Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                    Text("账号治理", style = MaterialTheme.typography.titleMedium)
                                    if (user["status"].string == "banned") {
                                        Button(
                                            onClick = {
                                                formRequest = NativeFormRequest(
                                                    title = "解封账号",
                                                    path = "/api/admin/users/unban",
                                                    method = "PUT",
                                                    fields = listOf(FormFieldSpec("reason", "解封说明", FormFieldKind.Multiline, maxLength = 500)),
                                                    fixed = mapOf("userId" to JsonValue.ofNumber(userId)),
                                                    confirmation = "确认解封该账号？之前的申请不会自动恢复。",
                                                )
                                            },
                                            modifier = Modifier.fillMaxWidth(),
                                        ) { Text("解封账号") }
                                    } else {
                                        OutlinedButton(
                                            onClick = {
                                                formRequest = NativeFormRequest(
                                                    title = "封禁账号",
                                                    path = "/api/admin/users/ban",
                                                    method = "PUT",
                                                    fields = listOf(
                                                        FormFieldSpec("ban_reason", "封禁原因", FormFieldKind.Multiline, maxLength = 500),
                                                        FormFieldSpec("allow_appeal", "允许在线申诉", FormFieldKind.Toggle, required = false),
                                                    ),
                                                    initial = mapOf("allow_appeal" to "1"),
                                                    fixed = mapOf("userId" to JsonValue.ofNumber(userId)),
                                                    confirmation = "确认封禁？该账号将立即失去登录与提交资格，所有设备会话失效。",
                                                )
                                            },
                                            modifier = Modifier.fillMaxWidth(),
                                        ) { Text("封禁账号", color = MaterialTheme.colorScheme.error) }
                                    }
                                    if (app.isOperator && user["auth_source"].string != "sso") {
                                        val isAdmin = user["role"].string == "admin"
                                        FilledTonalButton(
                                            onClick = {
                                                formRequest = NativeFormRequest(
                                                    title = "调整管理员身份",
                                                    path = "/api/admin/users/role",
                                                    method = "PUT",
                                                    fixed = mapOf(
                                                        "userId" to JsonValue.ofNumber(userId),
                                                        "newRole" to JsonValue.ofString(if (isAdmin) "user" else "admin"),
                                                    ),
                                                    confirmation = "确认修改该账号角色？所有设备会话将失效。",
                                                )
                                            },
                                            modifier = Modifier.fillMaxWidth(),
                                        ) { Text(if (isAdmin) "撤销管理员" else "任命为管理员") }
                                    }
                                    FilledTonalButton(
                                        onClick = { onNavigate(AppRoute.AdminUserTitles(userId)) },
                                        modifier = Modifier.fillMaxWidth(),
                                    ) { Text("授予与撤销头衔") }
                                }
                            }
                        }
                    } else {
                        item("readonly") {
                            Text("不能管理自己、同级或更高权限的账号。", color = MaterialTheme.colorScheme.onSurfaceVariant)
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
fun AdminUserTitlesScreen(
    app: AppState,
    userId: Int,
    onBack: () -> Unit,
) {
    var formRequest by remember { mutableStateOf<NativeFormRequest?>(null) }
    var revision by remember { mutableIntStateOf(0) }

    Scaffold(topBar = { SytimeSubScreenTopBar(title = "账号头衔管理", onBack = onBack) }) { innerPadding ->
        Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
            ApiContent(app = app, path = "/api/admin/users/$userId", refreshKey = revision) { data, _ ->
                val owned = data["user"]["titles"].array
                val ownedIds = owned.map { it["id"].id }.toSet()
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    item("owned_hdr") { Text("已拥有头衔", style = MaterialTheme.typography.titleMedium) }
                    if (owned.isEmpty()) {
                        item("no_owned") { Text("尚无头衔", color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    }
                    items(owned, key = { "o_${it.id}" }) { t ->
                        ElevatedCard(shape = MaterialTheme.shapes.large) {
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(14.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                TitleBadge(name = t["name"].string, hue = t.text("hue", "teal"))
                                if (t["source"].string != "auto") {
                                    TextButton(
                                        onClick = {
                                            formRequest = NativeFormRequest(
                                                title = "撤销头衔",
                                                path = "/api/admin/users/$userId/titles/${t.id}",
                                                method = "DELETE",
                                                confirmation = "确认撤销此头衔？佩戴状态将同步清除。",
                                            )
                                        },
                                    ) { Text("撤销", color = MaterialTheme.colorScheme.error) }
                                }
                            }
                        }
                    }

                    item("grant_hdr") { Text("授予头衔", style = MaterialTheme.typography.titleMedium) }
                    item("catalog") {
                        ApiContent(app = app, path = "/api/admin/titles", enablePullToRefresh = false) { cat, _ ->
                            val grantable = cat["titles"].array.filter { it["source"].string != "auto" && it.id !in ownedIds }
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                grantable.forEach { t ->
                                    FilledTonalButton(
                                        onClick = {
                                            formRequest = NativeFormRequest(
                                                title = "授予头衔",
                                                path = "/api/admin/users/$userId/titles",
                                                fixed = mapOf("title_id" to t["id"]),
                                                confirmation = "确认向此账号授予「${t["name"].string}」？",
                                            )
                                        },
                                        modifier = Modifier.fillMaxWidth(),
                                    ) { Text("授予「${t["name"].string}」") }
                                }
                                OutlinedButton(
                                    onClick = {
                                        formRequest = NativeFormRequest(
                                            title = "创建账号专属头衔",
                                            path = "/api/admin/users/$userId/titles/custom",
                                            fields = titleFormFields(),
                                            initial = mapOf("hue" to "teal"),
                                            confirmation = "确认创建并授予专属头衔？",
                                        )
                                    },
                                    modifier = Modifier.fillMaxWidth(),
                                ) { Text("创建账号专属头衔") }
                            }
                        }
                    }
                }
            }
        }
    }

    formRequest?.let { req ->
        NativeFormDialog(app = app, request = req, onDismiss = { formRequest = null }, onSaved = { formRequest = null; revision++ })
    }
}

@Composable
fun AdminTicketsScreen(
    app: AppState,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var status by remember { mutableStateOf("open") }
    var search by remember { mutableStateOf("") }
    var effective by remember { mutableStateOf("") }
    var page by remember { mutableIntStateOf(0) }
    var revision by remember { mutableIntStateOf(0) }

    LaunchedEffect(search) {
        delay(250L)
        if (effective != search.trim()) {
            effective = search.trim()
            page = 0
        }
    }

    val path = remember(status, effective, page) {
        SytimeApiClient.path(
            "/api/admin/tickets",
            mapOf("status" to status, "q" to effective, "offset" to (page * 20).toString()),
        )
    }

    Scaffold(topBar = { SytimeSubScreenTopBar(title = "工单处理", onBack = onBack) }) { innerPadding ->
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
            OutlinedTextField(
                value = search,
                onValueChange = { search = it },
                placeholder = { Text("搜索编号、标题、内容或提交人") },
                leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                singleLine = true,
                shape = CircleShape,
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp),
            )
            Box(modifier = Modifier.weight(1f)) {
                ApiContent(app = app, path = path, refreshKey = revision) { data, _ ->
                    val counts = data["status_counts"]
                    val tickets = data["tickets"].array
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        item("tabs") {
                            Row(
                                modifier = Modifier.horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                listOf(
                                    "open" to "未结束",
                                    "pending" to "待处理",
                                    "in_progress" to "处理中",
                                    "resolved" to "已解决",
                                    "closed" to "已关闭",
                                    "all" to "全部",
                                ).forEach { (k, l) ->
                                    val c = counts[k].int
                                    FilterChip(
                                        selected = status == k,
                                        onClick = { status = k; page = 0 },
                                        label = { Text(if (!counts.isNull) "$l ($c)" else l) },
                                    )
                                }
                            }
                        }
                        if (tickets.isEmpty()) {
                            item("empty") { SytimeEmptyState(title = "暂无工单", icon = Icons.Rounded.Feedback) }
                        }
                        items(tickets, key = { it.id }) { t ->
                            val tid = t["id"].int
                            val st = t["status"].string
                            val pri = t.text("priority", "normal")
                            ElevatedCard(
                                onClick = { onNavigate(AppRoute.TicketDetail(tid)) },
                                shape = MaterialTheme.shapes.large,
                            ) {
                                Column(
                                    modifier = Modifier.fillMaxWidth().padding(16.dp),
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Text("#$tid · ${t["title"].string}", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                                        Text(
                                            SytimeLabels.ticketStatusNames[st] ?: st,
                                            style = MaterialTheme.typography.labelMedium,
                                            color = MaterialTheme.colorScheme.primary,
                                        )
                                    }
                                    Text(
                                        "提交人：${SytimeLabels.userPrimaryName(t["author"], t["username"].string)} · 优先级 ${SytimeLabels.ticketPriorities[pri] ?: pri} · ${t["reply_count"].int} 回复",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        if (t["user_id"].int != app.user["id"].int) {
                                            FilledTonalButton(
                                                onClick = {
                                                    scope.launch {
                                                        if (app.act(
                                                                "/api/admin/tickets/$tid/assignees",
                                                                method = "PUT",
                                                                body = JsonValue.ofStrings(mapOf("action" to "add")),
                                                                success = "已认领工单 #$tid",
                                                            )
                                                        ) {
                                                            revision++
                                                        }
                                                    }
                                                },
                                            ) { Text("认领工单") }
                                        }
                                        OutlinedButton(onClick = { onNavigate(AppRoute.TicketDetail(tid)) }) { Text("进入处理") }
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
    }
}

@Composable
fun AdminContentScreen(
    app: AppState,
    onBack: () -> Unit,
) {
    var formRequest by remember { mutableStateOf<NativeFormRequest?>(null) }
    var revision by remember { mutableIntStateOf(0) }

    Scaffold(topBar = { SytimeSubScreenTopBar(title = "站点内容", onBack = onBack) }) { innerPadding ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(innerPadding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item("banner") {
                OutlinedCard(shape = MaterialTheme.shapes.extraLarge) {
                    Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("站点横幅", style = MaterialTheme.typography.titleMedium)
                        ApiContent(app = app, path = "/api/settings/banner", refreshKey = revision, enablePullToRefresh = false) { data, _ ->
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(data.text("banner", "当前无站点横幅"), color = MaterialTheme.colorScheme.onSurfaceVariant)
                                FilledTonalButton(
                                    onClick = {
                                        formRequest = NativeFormRequest(
                                            title = "编辑站点横幅",
                                            path = "/api/admin/settings/banner",
                                            method = "PUT",
                                            fields = listOf(FormFieldSpec("banner", "提示正文（留空关闭横幅）", FormFieldKind.Multiline, required = false)),
                                            initial = mapOf("banner" to data["banner"].string),
                                            confirmation = "横幅将向全站用户展示。确认发布？",
                                        )
                                    },
                                ) { Text("编辑横幅") }
                            }
                        }
                    }
                }
            }
            item("actions") {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Button(
                        onClick = {
                            formRequest = NativeFormRequest(
                                title = "发布更新公告",
                                path = "/api/admin/announcements",
                                fields = listOf(
                                    FormFieldSpec("title", "标题", maxLength = 100),
                                    FormFieldSpec("content", "公告正文", FormFieldKind.Multiline),
                                ),
                                confirmation = "确认发布到公开公告列表？",
                                successMessage = "公告已发布",
                            )
                        },
                        modifier = Modifier.weight(1f),
                    ) { Text("发布公告") }
                    FilledTonalButton(
                        onClick = {
                            formRequest = NativeFormRequest(
                                title = "发送站内通知",
                                path = "/api/admin/notifications",
                                fields = listOf(
                                    FormFieldSpec("title", "标题", maxLength = 100),
                                    FormFieldSpec("body", "通知正文", FormFieldKind.Multiline),
                                    FormFieldSpec("important", "标为重要", FormFieldKind.Toggle, required = false),
                                ),
                                initial = mapOf("important" to "0"),
                                confirmation = "将向全部账号发送系统通知。确认发送？",
                                successMessage = "系统通知已发送",
                            )
                        },
                        modifier = Modifier.weight(1f),
                    ) { Text("站内通知") }
                }
            }
            item("announcements") {
                Text("已发布公告", style = MaterialTheme.typography.titleMedium)
                Spacer(Modifier.height(8.dp))
                ApiContent(app = app, path = "/api/announcements", refreshKey = revision, enablePullToRefresh = false) { data, _ ->
                    val rows = data["announcements"].array
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        if (rows.isEmpty()) Text("暂无公告", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        rows.forEach { row ->
                            ElevatedCard(shape = MaterialTheme.shapes.large) {
                                Column(modifier = Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text(row["title"].string, style = MaterialTheme.typography.titleSmall)
                                    Text(row["content"].string, style = MaterialTheme.typography.bodySmall, maxLines = 3)
                                    TextButton(
                                        onClick = {
                                            formRequest = NativeFormRequest(
                                                title = "删除公告",
                                                path = "/api/admin/announcements/${row.id}",
                                                method = "DELETE",
                                                confirmation = "确认删除这条公开公告？",
                                                successMessage = "公告已删除",
                                            )
                                        },
                                    ) {
                                        Icon(Icons.Rounded.DeleteOutline, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(Modifier.width(4.dp))
                                        Text("删除公告", color = MaterialTheme.colorScheme.error)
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
        NativeFormDialog(app = app, request = req, onDismiss = { formRequest = null }, onSaved = { formRequest = null; revision++ })
    }
}

private fun titleFormFields(): List<FormFieldSpec> = listOf(
    FormFieldSpec("name", "头衔名称", maxLength = 20),
    FormFieldSpec("hue", "传统色调", FormFieldKind.Choice(SytimeLabels.titleHues)),
    FormFieldSpec("description", "说明", FormFieldKind.Multiline, required = false, maxLength = 200),
)

@Composable
fun AdminTitlesScreen(
    app: AppState,
    onBack: () -> Unit,
) {
    var formRequest by remember { mutableStateOf<NativeFormRequest?>(null) }
    var revision by remember { mutableIntStateOf(0) }
    var rules by remember { mutableStateOf<List<Pair<String, String>>>(emptyList()) }

    LaunchedEffect(Unit) {
        runCatching {
            rules = app.api.request("/api/admin/titles/rules")["rules"].array.map {
                it["key"].string to it["label"].string
            }
        }
    }

    Scaffold(
        topBar = {
            SytimeSubScreenTopBar(
                title = "头衔管理",
                onBack = onBack,
                actions = {
                    IconButton(
                        onClick = {
                            formRequest = NativeFormRequest(
                                title = "新建头衔",
                                path = "/api/admin/titles",
                                fields = titleFormFields() + listOf(
                                    FormFieldSpec("source", "发放方式", FormFieldKind.Choice(listOf("grant" to "手动授予", "auto" to "自动获得"))),
                                    FormFieldSpec(
                                        "rule",
                                        "自动规则",
                                        FormFieldKind.Choice(listOf("" to "手动头衔无需规则") + rules),
                                        required = false,
                                    ),
                                ),
                                initial = mapOf("hue" to "teal", "source" to "grant", "rule" to ""),
                                explanation = "自动头衔需选择规则，不能手动授予或撤销。",
                            )
                        },
                    ) {
                        Icon(Icons.Rounded.Add, contentDescription = "新建头衔")
                    }
                },
            )
        },
    ) { innerPadding ->
        Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
            ApiContent(app = app, path = "/api/admin/titles", refreshKey = revision) { data, _ ->
                val list = data["titles"].array
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    items(list, key = { it.id }) { t ->
                        ElevatedCard(shape = MaterialTheme.shapes.large) {
                            Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                TitleBadge(name = t["name"].string, hue = t.text("hue", "teal"))
                                if (t["description"].string.isNotEmpty()) Text(t["description"].string, style = MaterialTheme.typography.bodySmall)
                                Text(
                                    if (t["source"].string == "auto") "自动获得 · ${t["rule"].string}" else "手动授予",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    FilledTonalButton(
                                        onClick = {
                                            formRequest = NativeFormRequest(
                                                title = "编辑头衔",
                                                path = "/api/admin/titles/${t.id}",
                                                method = "PUT",
                                                fields = titleFormFields(),
                                                initial = mapOf(
                                                    "name" to t["name"].string,
                                                    "hue" to t.text("hue", "teal"),
                                                    "description" to t["description"].string,
                                                ),
                                            )
                                        },
                                    ) { Text("编辑") }
                                    if (t["key"].string.isEmpty()) {
                                        TextButton(
                                            onClick = {
                                                formRequest = NativeFormRequest(
                                                    title = "删除头衔",
                                                    path = "/api/admin/titles/${t.id}",
                                                    method = "DELETE",
                                                    confirmation = "确认删除头衔并从已拥有的账号中移除？",
                                                )
                                            },
                                        ) { Text("删除", color = MaterialTheme.colorScheme.error) }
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
        NativeFormDialog(app = app, request = req, onDismiss = { formRequest = null }, onSaved = { formRequest = null; revision++ })
    }
}

@Composable
fun AdminAuditScreen(
    app: AppState,
    onBack: () -> Unit,
) {
    var category by remember { mutableStateOf("") }
    var page by remember { mutableIntStateOf(0) }
    val path = remember(category, page) {
        SytimeApiClient.path("/api/admin/audit", mapOf("category" to category, "offset" to (page * 20).toString()))
    }

    Scaffold(topBar = { SytimeSubScreenTopBar(title = "操作记录", onBack = onBack) }) { innerPadding ->
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                SytimeLabels.auditCategories.forEach { (k, l) ->
                    FilterChip(
                        selected = category == k,
                        onClick = { category = k; page = 0 },
                        label = { Text(l) },
                    )
                }
            }
            Box(modifier = Modifier.weight(1f)) {
                ApiContent(app = app, path = path) { data, _ ->
                    val events = data["events"].array
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        if (events.isEmpty()) {
                            item("empty") { SytimeEmptyState(title = "暂无操作记录", icon = Icons.Rounded.History) }
                        }
                        items(events, key = { it.id }) { ev ->
                            OutlinedCard(shape = MaterialTheme.shapes.large) {
                                Column(modifier = Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text(ev["action_label"].string, style = MaterialTheme.typography.titleSmall)
                                    Text(
                                        "操作者：${ev.text("actor_name", "系统")}${if (ev["actor_id"].int > 0) " #${ev["actor_id"].int}" else ""}",
                                        style = MaterialTheme.typography.bodySmall,
                                    )
                                    Text("对象：${ev.text("object_label", "未记录")}", style = MaterialTheme.typography.bodySmall)
                                    if (ev["target_id"].int > 0) {
                                        Text("关联账号：${ev["target_name"].string} #${ev["target_id"].int}", style = MaterialTheme.typography.bodySmall)
                                    }
                                    Text("结果：${ev.text("result", "未记录")}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
                                    if (ev["detail"].string.isNotEmpty()) {
                                        SelectionContainer { Text(ev["detail"].string, style = MaterialTheme.typography.bodySmall) }
                                    }
                                    Text(
                                        SytimeDate.display(ev["created_at"]),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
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
    }
}

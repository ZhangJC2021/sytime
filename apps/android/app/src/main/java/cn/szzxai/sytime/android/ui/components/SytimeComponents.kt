package cn.szzxai.sytime.android.ui.components

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.isSystemInDarkTheme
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.AccountCircle
import androidx.compose.material.icons.rounded.AddPhotoAlternate
import androidx.compose.material.icons.rounded.BrokenImage
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Inbox
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.WifiOff
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Button
import androidx.compose.material3.ContainedLoadingIndicator
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import cn.szzxai.sytime.android.core.AppRoute
import cn.szzxai.sytime.android.core.AppState
import cn.szzxai.sytime.android.core.JsonValue
import cn.szzxai.sytime.android.core.MoneyFormatter
import cn.szzxai.sytime.android.core.SytimeApiClient
import cn.szzxai.sytime.android.core.SytimeDate
import cn.szzxai.sytime.android.core.SytimeLabels
import cn.szzxai.sytime.android.ui.theme.titleHueColors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.util.Locale

@Composable
fun ExpressiveLoadingBox(
    label: String = "正在加载…",
    modifier: Modifier = Modifier.fillMaxSize(),
) {
    Box(
        modifier = modifier.padding(32.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            ContainedLoadingIndicator()
            Text(
                text = label,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
fun SytimeEmptyState(
    title: String,
    description: String = "有新内容时会在这里显示。",
    icon: ImageVector = Icons.Rounded.Inbox,
    modifier: Modifier = Modifier.fillMaxWidth(),
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
) {
    Column(
        modifier = modifier.padding(horizontal = 28.dp, vertical = 40.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Surface(
            color = MaterialTheme.colorScheme.secondaryContainer,
            shape = CircleShape,
            modifier = Modifier.size(64.dp),
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onSecondaryContainer,
                    modifier = Modifier.size(30.dp),
                )
            }
        }
        Text(
            text = title,
            style = MaterialTheme.typography.titleMedium,
            textAlign = TextAlign.Center,
        )
        if (description.isNotEmpty()) {
            Text(
                text = description,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
        }
        if (actionLabel != null && onAction != null) {
            Spacer(Modifier.height(4.dp))
            FilledTonalButton(onClick = onAction) {
                Text(actionLabel)
            }
        }
    }
}

@Composable
fun SytimeFailureState(
    message: String,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier.fillMaxSize(),
) {
    Box(modifier = modifier, contentAlignment = Alignment.Center) {
        Column(
            modifier = Modifier.padding(28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Surface(
                color = MaterialTheme.colorScheme.errorContainer,
                shape = CircleShape,
                modifier = Modifier.size(64.dp),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = Icons.Rounded.WifiOff,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onErrorContainer,
                        modifier = Modifier.size(30.dp),
                    )
                }
            }
            Text("暂时无法加载", style = MaterialTheme.typography.titleMedium)
            Text(
                text = message,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
            Button(onClick = onRetry) {
                Icon(Icons.Rounded.Refresh, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("重试")
            }
        }
    }
}

@Composable
fun SytimeRetryBanner(
    message: String,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        color = MaterialTheme.colorScheme.errorContainer,
        contentColor = MaterialTheme.colorScheme.onErrorContainer,
        shape = MaterialTheme.shapes.medium,
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 8.dp),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = message,
                style = MaterialTheme.typography.bodySmall,
                modifier = Modifier.weight(1f),
            )
            TextButton(onClick = onRetry) {
                Text("重试", color = MaterialTheme.colorScheme.onErrorContainer)
            }
        }
    }
}

@Composable
fun ApiContent(
    app: AppState,
    path: String,
    authenticated: Boolean = true,
    refreshKey: Int = 0,
    loadingLabel: String = "正在加载…",
    enablePullToRefresh: Boolean = true,
    content: @Composable (data: JsonValue, reload: () -> Unit) -> Unit,
) {
    var value by remember(path, app.sessionRevision) { mutableStateOf(JsonValue.NULL) }
    var error by remember(path, app.sessionRevision) { mutableStateOf<String?>(null) }
    var loading by remember(path, app.sessionRevision) { mutableStateOf(true) }
    var generation by remember { mutableIntStateOf(0) }
    val scope = rememberCoroutineScope()

    fun load() {
        val current = ++generation
        loading = true
        error = null
        scope.launch {
            try {
                val result = app.api.request(path, authenticated = authenticated)
                if (current == generation) {
                    value = result
                    error = null
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (current == generation) {
                    error = e.message ?: "加载失败，请重试"
                }
            } finally {
                if (current == generation) loading = false
            }
        }
    }

    LaunchedEffect(path, app.sessionRevision, refreshKey) {
        load()
    }

    if (value.isNull) {
        val err = error
        if (err != null) {
            SytimeFailureState(message = err, onRetry = ::load)
        } else {
            ExpressiveLoadingBox(label = loadingLabel)
        }
    } else if (enablePullToRefresh) {
        PullToRefreshBox(
            isRefreshing = loading,
            onRefresh = ::load,
            modifier = Modifier.fillMaxSize(),
        ) {
            Column(modifier = Modifier.fillMaxSize()) {
                error?.let { err ->
                    SytimeRetryBanner(message = err, onRetry = ::load)
                }
                Box(modifier = Modifier.weight(1f)) {
                    content(value, ::load)
                }
            }
        }
    } else {
        Column(modifier = Modifier.fillMaxWidth()) {
            error?.let { err ->
                SytimeRetryBanner(message = err, onRetry = ::load)
            }
            content(value, ::load)
        }
    }
}

@Composable
fun SytimeSubScreenTopBar(
    title: String,
    onBack: () -> Unit,
    actions: @Composable () -> Unit = {},
) {
    TopAppBar(
        title = {
            Text(
                text = title,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        },
        navigationIcon = {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "返回")
            }
        },
        actions = { actions() },
        colors = TopAppBarDefaults.topAppBarColors(
            containerColor = MaterialTheme.colorScheme.surface,
        ),
    )
}

@Composable
fun InboxActionButton(
    app: AppState,
    onNavigate: (AppRoute) -> Unit,
) {
    val label = if (app.unreadCount > 0) "消息，${minOf(app.unreadCount, 99)} 条未读" else "消息"
    IconButton(
        onClick = {
            if (app.isLoggedIn) {
                onNavigate(AppRoute.Inbox)
            } else {
                app.showLogin = true
            }
        },
    ) {
        BadgedBox(
            badge = {
                if (app.unreadCount > 0) {
                    Badge {
                        Text(if (app.unreadCount > 99) "99+" else app.unreadCount.toString())
                    }
                }
            },
        ) {
            Icon(
                imageVector = if (app.unreadCount > 0) Icons.Rounded.NotificationsActive else Icons.Rounded.Notifications,
                contentDescription = label,
            )
        }
    }
    AccountAvatarActionButton(app = app, onNavigate = onNavigate)
}

@Composable
fun AccountAvatarActionButton(
    app: AppState,
    onNavigate: (AppRoute) -> Unit,
) {
    val avatarUrl = if (app.isLoggedIn) app.user["avatar_url"].string else ""
    val displayName = SytimeLabels.userPrimaryName(app.user, "我")
    val initial = displayName.trim().take(1).ifEmpty { "我" }
    IconButton(
        onClick = { onNavigate(AppRoute.Account) },
    ) {
        when {
            avatarUrl.isNotEmpty() -> {
                RemotePicture(
                    app = app,
                    path = avatarUrl,
                    contentDescription = "我的账号",
                    zoomable = false,
                    modifier = Modifier
                        .size(30.dp)
                        .clip(CircleShape),
                )
            }
            app.isLoggedIn -> {
                Surface(
                    color = MaterialTheme.colorScheme.primaryContainer,
                    contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                    shape = CircleShape,
                    modifier = Modifier.size(30.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Text(
                            text = initial,
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
            else -> {
                Icon(
                    imageVector = Icons.Rounded.AccountCircle,
                    contentDescription = "我的与登录",
                    modifier = Modifier.size(28.dp),
                )
            }
        }
    }
}

@Composable
fun RatingRow(
    value: JsonValue,
    count: Int? = null,
    modifier: Modifier = Modifier,
) {
    val rating = value.double
    val desc = buildString {
        if (rating != null) append(String.format(Locale.US, "评分 %.1f", rating)) else append("暂无评分")
        if (count != null) append("，$count 条评价")
    }
    Row(
        modifier = modifier.semantics(mergeDescendants = true) { contentDescription = desc },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Icon(
            imageVector = Icons.Rounded.Star,
            contentDescription = null,
            tint = Color(0xFFE69500),
            modifier = Modifier.size(16.dp),
        )
        Text(
            text = if (rating != null) String.format(Locale.US, "%.1f", rating) else "暂无评分",
            style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.onSurface,
        )
        if (count != null) {
            Text(
                text = if (count > 0) "· $count 条评价" else "· 暂无评价",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
fun TitleBadge(
    name: String,
    hue: String = "teal",
    modifier: Modifier = Modifier,
) {
    if (name.isBlank()) return
    val dark = isSystemInDarkTheme()
    val (bg, fg) = titleHueColors(hue, dark)
    Surface(
        color = bg,
        contentColor = fg,
        shape = CircleShape,
        modifier = modifier,
    ) {
        Text(
            text = name,
            style = MaterialTheme.typography.labelSmall,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
fun RoleChip(
    role: String,
    modifier: Modifier = Modifier,
) {
    val label = SytimeLabels.roleNames[role] ?: return
    Surface(
        color = MaterialTheme.colorScheme.secondaryContainer,
        contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
        shape = CircleShape,
        modifier = modifier,
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
        )
    }
}

@Composable
fun RemotePicture(
    app: AppState,
    path: String,
    contentDescription: String = "配图",
    modifier: Modifier = Modifier,
    contentScale: ContentScale = ContentScale.Crop,
    zoomable: Boolean = true,
) {
    var bitmap by remember(path, app.sessionRevision) { mutableStateOf<Bitmap?>(null) }
    var failed by remember(path, app.sessionRevision) { mutableStateOf(false) }
    var loading by remember(path, app.sessionRevision) { mutableStateOf(true) }
    var showFullscreen by remember { mutableStateOf(false) }

    LaunchedEffect(path, app.sessionRevision) {
        loading = true
        failed = false
        bitmap = null
        val fetched = app.api.fetchImage(path)
        bitmap = fetched
        failed = fetched == null
        loading = false
    }

    Box(
        modifier = modifier
            .background(MaterialTheme.colorScheme.surfaceContainerHighest)
            .let { mod ->
                if (zoomable && bitmap != null) mod.clickable { showFullscreen = true } else mod
            },
        contentAlignment = Alignment.Center,
    ) {
        val bmp = bitmap
        if (bmp != null) {
            Image(
                bitmap = bmp.asImageBitmap(),
                contentDescription = contentDescription,
                contentScale = contentScale,
                modifier = Modifier.fillMaxSize(),
            )
        } else if (failed) {
            Icon(
                imageVector = Icons.Rounded.BrokenImage,
                contentDescription = "$contentDescription 加载失败",
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else if (loading) {
            LoadingIndicator(modifier = Modifier.size(28.dp))
        }
    }

    if (showFullscreen && bitmap != null) {
        FullscreenZoomableImageDialog(
            bitmap = bitmap!!,
            label = contentDescription,
            onDismiss = { showFullscreen = false },
        )
    }
}

@Composable
fun FullscreenZoomableImageDialog(
    bitmap: Bitmap,
    label: String,
    onDismiss: () -> Unit,
) {
    var scale by remember { mutableFloatStateOf(1f) }
    var offset by remember { mutableStateOf(Offset.Zero) }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black)
                .pointerInput(Unit) {
                    detectTransformGestures { _, pan, zoom, _ ->
                        val nextScale = (scale * zoom).coerceIn(1f, 6f)
                        scale = nextScale
                        offset = if (nextScale > 1.02f) offset + pan else Offset.Zero
                    }
                }
                .pointerInput(Unit) {
                    detectTapGestures(
                        onDoubleTap = {
                            if (scale > 1.25f) {
                                scale = 1f
                                offset = Offset.Zero
                            } else {
                                scale = 3f
                            }
                        },
                    )
                },
        ) {
            Image(
                bitmap = bitmap.asImageBitmap(),
                contentDescription = label,
                contentScale = ContentScale.Fit,
                modifier = Modifier
                    .fillMaxSize()
                    .graphicsLayer(
                        scaleX = scale,
                        scaleY = scale,
                        translationX = offset.x,
                        translationY = offset.y,
                    ),
            )
            IconButton(
                onClick = onDismiss,
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(16.dp)
                    .background(Color.Black.copy(alpha = 0.55f), CircleShape),
            ) {
                Icon(Icons.Rounded.Close, contentDescription = "关闭大图", tint = Color.White)
            }
        }
    }
}

@Composable
fun PersonRow(
    app: AppState,
    user: JsonValue,
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
) {
    val avatarUrl = user["avatar_url"].string
    val displayName = SytimeLabels.userPrimaryName(user)
    val secondaryNickname = SytimeLabels.userSecondaryNickname(user)
    val showRole = user["show_role"].isNull || user["show_role"].flag
    val role = user["role"].string
    val titleObj = if (user["user_title"].isNull) user["title"] else user["user_title"]
    val titleName = titleObj["name"].string
    val titleHue = titleObj.text("hue", "teal")

    Row(
        modifier = modifier
            .let { if (onClick != null) it.clickable(onClick = onClick) else it }
            .padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (avatarUrl.isNotEmpty()) {
            RemotePicture(
                app = app,
                path = avatarUrl,
                contentDescription = "$displayName 的头像",
                zoomable = false,
                modifier = Modifier
                    .size(40.dp)
                    .clip(CircleShape),
            )
        } else {
            Surface(
                color = MaterialTheme.colorScheme.primaryContainer,
                shape = CircleShape,
                modifier = Modifier.size(40.dp),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = Icons.Rounded.AccountCircle,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onPrimaryContainer,
                        modifier = Modifier.size(26.dp),
                    )
                }
            }
        }

        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = displayName,
                    style = MaterialTheme.typography.titleSmall,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (secondaryNickname.isNotEmpty()) {
                    Text(
                        text = secondaryNickname,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (showRole && SytimeLabels.roleNames.containsKey(role)) {
                    RoleChip(role = role)
                }
                if (titleName.isNotEmpty()) {
                    TitleBadge(name = titleName, hue = titleHue)
                }
            }
        }
    }
}

@Composable
fun ReviewCard(
    app: AppState,
    review: JsonValue,
    onNavigate: (AppRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    ElevatedCard(
        shape = MaterialTheme.shapes.large,
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            val uid = review["user_id"].int
            PersonRow(
                app = app,
                user = review,
                onClick = if (uid > 0) ({ onNavigate(AppRoute.Profile(uid)) }) else null,
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                RatingRow(value = review["rating"])
                val timeValue = if (review["updated_at"].isNull) review["created_at"] else review["updated_at"]
                Text(
                    text = SytimeDate.display(timeValue),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            val commentText = review.text("comment", review["content"].string)
            if (commentText.isNotEmpty()) {
                SelectionContainer {
                    Text(
                        text = commentText,
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }
            }
            val guests = review["guests"].double
            val total = review["total_price"].double
            if (guests != null && guests > 0 && total != null) {
                Surface(
                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
                    shape = MaterialTheme.shapes.small,
                ) {
                    Text(
                        text = "${guests.toInt()} 人用餐 · 共 ${MoneyFormatter.format(total)} · 人均 ${MoneyFormatter.format(total / guests)}",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                    )
                }
            }
            val imageUrl = review["image_url"].string
            if (imageUrl.isNotEmpty()) {
                RemotePicture(
                    app = app,
                    path = imageUrl,
                    contentDescription = "评价配图",
                    contentScale = ContentScale.Fit,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 140.dp, max = 260.dp)
                        .clip(MaterialTheme.shapes.medium),
                )
            }
        }
    }
}

@Composable
fun PagedReviewsSection(
    app: AppState,
    path: String,
    collectionKey: String = "reviews",
    revision: Int = 0,
    onNavigate: (AppRoute) -> Unit,
) {
    var rows by remember(path, app.sessionRevision, revision) { mutableStateOf<List<JsonValue>>(emptyList()) }
    var hasMore by remember(path, app.sessionRevision, revision) { mutableStateOf(true) }
    var loading by remember(path, app.sessionRevision, revision) { mutableStateOf(false) }
    var error by remember(path, app.sessionRevision, revision) { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    fun loadMore(reset: Boolean = false) {
        if (loading && !reset) return
        loading = true
        error = null
        val offset = if (reset) 0 else rows.size
        scope.launch {
            try {
                val res = app.api.request(
                    SytimeApiClient.path(path, mapOf("offset" to offset.toString(), "limit" to "20")),
                )
                val next = res[collectionKey].array
                rows = if (reset) {
                    next
                } else {
                    val existingIds = rows.map { it.id }.toSet()
                    rows + next.filter { it.id !in existingIds }
                }
                hasMore = if (res["has_more"].isNull) next.size == 20 else res["has_more"].flag
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.message ?: "加载评价失败"
            } finally {
                loading = false
            }
        }
    }

    LaunchedEffect(path, app.sessionRevision, revision) {
        loadMore(reset = true)
    }

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        rows.forEach { review ->
            ReviewCard(app = app, review = review, onNavigate = onNavigate)
        }
        error?.let { err ->
            SytimeRetryBanner(message = err, onRetry = { loadMore(reset = rows.isEmpty()) })
        }
        if (!loading && error == null && rows.isEmpty()) {
            Text(
                text = "还没有评价，吃过后分享你的感受吧。",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(vertical = 8.dp),
            )
        }
        if (hasMore) {
            Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                if (loading) {
                    LoadingIndicator(modifier = Modifier.size(32.dp))
                } else {
                    OutlinedButton(onClick = { loadMore(reset = false) }) {
                        Text("加载更多评价")
                    }
                }
            }
        }
    }
}

@Composable
fun PhotoPickerField(
    imageBytes: ByteArray?,
    onImageChanged: (ByteArray?) -> Unit,
    label: String = "选择图片（可选）",
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var preparing by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val picker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia(),
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        preparing = true
        error = null
        scope.launch {
            try {
                val compressed = SytimeApiClient.compressUriToJpeg(context, uri)
                onImageChanged(compressed)
            } catch (e: Exception) {
                error = e.message ?: "图片处理失败"
            } finally {
                preparing = false
            }
        }
    }

    val previewBitmap = remember(imageBytes) {
        imageBytes?.let { BitmapFactory.decodeByteArray(it, 0, it.size) }
    }

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            FilledTonalButton(
                onClick = {
                    picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                },
                enabled = !preparing,
            ) {
                Icon(Icons.Rounded.AddPhotoAlternate, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text(if (imageBytes == null) label else "更换图片")
            }
            if (imageBytes != null) {
                TextButton(onClick = { onImageChanged(null) }) {
                    Icon(Icons.Rounded.DeleteOutline, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("移除图片")
                }
            }
        }
        if (preparing) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                LoadingIndicator(modifier = Modifier.size(24.dp))
                Text("正在压缩图片…", style = MaterialTheme.typography.bodySmall)
            }
        }
        if (previewBitmap != null) {
            Image(
                bitmap = previewBitmap.asImageBitmap(),
                contentDescription = "已选图片预览",
                contentScale = ContentScale.Fit,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 200.dp)
                    .clip(MaterialTheme.shapes.medium)
                    .background(MaterialTheme.colorScheme.surfaceContainerHigh),
            )
        }
        error?.let {
            Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
        }
    }
}

@Composable
fun PaginationBar(
    page: Int,
    total: Int,
    pageSize: Int = 20,
    onPageChange: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    if (total <= pageSize) return
    val totalPages = maxOf(1, (total + pageSize - 1) / pageSize)
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(vertical = 8.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        OutlinedButton(
            onClick = { onPageChange(page - 1) },
            enabled = page > 0,
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
        ) {
            Text("上一页")
        }
        Text(
            text = "${page + 1} / $totalPages",
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        OutlinedButton(
            onClick = { onPageChange(page + 1) },
            enabled = (page + 1) * pageSize < total,
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
        ) {
            Text("下一页")
        }
    }
}

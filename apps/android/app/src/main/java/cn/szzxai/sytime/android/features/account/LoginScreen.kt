package cn.szzxai.sytime.android.features.account

import android.util.Base64
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Badge
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.WbSunny
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import cn.szzxai.sytime.android.core.ApiError
import cn.szzxai.sytime.android.core.AppState
import cn.szzxai.sytime.android.core.EndpointConfiguration
import cn.szzxai.sytime.android.core.JsonValue
import cn.szzxai.sytime.android.core.SsoPurpose
import cn.szzxai.sytime.android.core.SytimeApiClient
import cn.szzxai.sytime.android.core.SytimeLabels
import cn.szzxai.sytime.android.ui.components.PhotoPickerField
import cn.szzxai.sytime.android.ui.components.RemotePicture
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

@Composable
fun LoginDialog(
    app: AppState,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val keyboard = LocalSoftwareKeyboardController.current

    var passwordStep by remember { mutableStateOf(false) }
    var step1Agreed by remember { mutableStateOf(false) }
    var step1ConsentAttempts by remember { mutableIntStateOf(0) }

    var step2Agreed by remember { mutableStateOf(false) }
    var step2ConsentAttempts by remember { mutableIntStateOf(0) }

    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var banned by remember { mutableStateOf(JsonValue.NULL) }
    var showAppeal by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        app.ssoEvents.collect { event ->
            if (!event.error.isNullOrEmpty()) {
                saving = false
                error = event.error
                return@collect
            }
            val ticket = event.ticket
            if (ticket.isNullOrEmpty()) {
                saving = false
                error = "社盟登录回调无效，请重新登录"
                return@collect
            }
            saving = true
            error = null
            banned = JsonValue.NULL
            try {
                val res = app.exchangeSsoTicket(ticket)
                app.acceptLogin(res)
                onDismiss()
            } catch (e: ApiError) {
                error = e.message
                if (e.payload["error"].string == "banned") banned = e.payload
            } catch (e: Exception) {
                error = e.message ?: "社盟登录失败，请重试"
            } finally {
                saving = false
            }
        }
    }

    fun submitPassword() {
        keyboard?.hide()
        if (!step2Agreed) {
            step2ConsentAttempts++
            return
        }
        if (saving || username.isBlank() || password.isEmpty()) return
        saving = true
        error = null
        banned = JsonValue.NULL
        scope.launch {
            try {
                app.login(username.trim(), password)
                onDismiss()
            } catch (e: ApiError) {
                error = e.message
                if (e.payload["error"].string == "banned") banned = e.payload
            } catch (e: Exception) {
                error = e.message ?: "登录失败，请重试"
            } finally {
                saving = false
            }
        }
    }

    Dialog(
        onDismissRequest = { if (!saving) onDismiss() },
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Scaffold(
            topBar = {
                TopAppBar(
                    title = { Text(if (passwordStep) "账号密码登录" else "欢迎回来") },
                    navigationIcon = {
                        IconButton(
                            onClick = {
                                if (passwordStep) {
                                    passwordStep = false
                                    error = null
                                    banned = JsonValue.NULL
                                } else {
                                    onDismiss()
                                }
                            },
                            enabled = !saving,
                        ) {
                            Icon(
                                imageVector = if (passwordStep) Icons.AutoMirrored.Rounded.ArrowBack else Icons.Rounded.Close,
                                contentDescription = if (passwordStep) "返回登录方式" else "关闭",
                            )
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
                verticalArrangement = Arrangement.spacedBy(18.dp),
            ) {
                if (!passwordStep) {
                    ElevatedCard(shape = MaterialTheme.shapes.extraLarge) {
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(20.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Icon(Icons.Rounded.WbSunny, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                                Text("校园时光，从这里继续", style = MaterialTheme.typography.titleLarge)
                            }
                            Text(
                                "地图、食谱、周边美食与校园 Wiki 无需登录即可浏览。学生通过社盟账号登录即可参与评价与共建。",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }

                    Button(
                        onClick = {
                            if (!step1Agreed) {
                                step1ConsentAttempts++
                            } else if (!saving) {
                                error = null
                                banned = JsonValue.NULL
                                app.startSsoFlow(context, SsoPurpose.LOGIN)
                            }
                        },
                        enabled = !saving,
                        modifier = Modifier.fillMaxWidth().height(54.dp),
                    ) {
                        Icon(Icons.Rounded.Badge, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text("通过社盟账号登录", style = MaterialTheme.typography.titleSmall)
                    }

                    FilledTonalButton(
                        onClick = {
                            if (!step1Agreed) {
                                step1ConsentAttempts++
                            } else {
                                step2Agreed = false
                                step2ConsentAttempts = 0
                                error = null
                                banned = JsonValue.NULL
                                passwordStep = true
                            }
                        },
                        enabled = !saving,
                        modifier = Modifier.fillMaxWidth().height(54.dp),
                    ) {
                        Icon(Icons.Rounded.Key, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text("使用账号密码登录", style = MaterialTheme.typography.titleSmall)
                    }

                    Text(
                        text = "普通学生请使用社盟单点登录；管理员及既有本地账号请使用账号密码登录。",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )

                    LoginConsentBlock(
                        app = app,
                        agreed = step1Agreed,
                        attempts = step1ConsentAttempts,
                        onAgreedChange = { step1Agreed = it },
                    )
                } else {
                    OutlinedTextField(
                        value = username,
                        onValueChange = { username = it },
                        label = { Text("用户名") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = password,
                        onValueChange = { password = it },
                        label = { Text("密码") },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Password,
                            imeAction = ImeAction.Go,
                        ),
                        keyboardActions = KeyboardActions(onGo = { submitPassword() }),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Button(
                        onClick = ::submitPassword,
                        enabled = !saving && username.isNotBlank() && password.isNotEmpty(),
                        modifier = Modifier.fillMaxWidth().height(54.dp),
                    ) {
                        Text(if (saving) "登录中…" else "登录")
                    }

                    LoginConsentBlock(
                        app = app,
                        agreed = step2Agreed,
                        attempts = step2ConsentAttempts,
                        onAgreedChange = { step2Agreed = it },
                    )
                }

                error?.let { err ->
                    Surface(color = MaterialTheme.colorScheme.errorContainer, shape = MaterialTheme.shapes.medium) {
                        Text(
                            err,
                            color = MaterialTheme.colorScheme.onErrorContainer,
                            modifier = Modifier.fillMaxWidth().padding(14.dp),
                        )
                    }
                }

                if (!banned.isNull) {
                    ElevatedCard(shape = MaterialTheme.shapes.large) {
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Text("账号已被封禁", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.error)
                            Text(banned.text("ban_reason", "暂无封禁说明"), style = MaterialTheme.typography.bodyMedium)
                            val banImg = banned["ban_image"].string
                            if (banImg.isNotEmpty()) {
                                RemotePicture(
                                    app = app,
                                    path = banImg,
                                    contentDescription = "封禁说明图片",
                                    contentScale = ContentScale.Fit,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(max = 200.dp)
                                        .clip(MaterialTheme.shapes.medium),
                                )
                            }
                            if (!banned["last_appeal"].isNull) {
                                val st = SytimeLabels.statusNames[banned["last_appeal"]["status"].string].orEmpty()
                                Text("最近申诉状态：$st", style = MaterialTheme.typography.labelLarge)
                                val r = banned["last_appeal"]["reason"].string
                                if (r.isNotEmpty()) Text(r, style = MaterialTheme.typography.bodySmall)
                            }
                            if (banned["allow_appeal"].flag) {
                                Button(onClick = { showAppeal = true }) { Text("提交申诉") }
                            } else {
                                Text(
                                    "此账号不允许在线申诉，请联系运营者。",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    if (showAppeal) {
        AppealDialog(
            app = app,
            username = username,
            password = password,
            appealToken = banned["appeal_token"].string,
            onDismiss = { showAppeal = false },
        )
    }
}

@Composable
private fun LoginConsentBlock(
    app: AppState,
    agreed: Boolean,
    attempts: Int,
    onAgreedChange: (Boolean) -> Unit,
) {
    val context = LocalContext.current
    val reduceMotion = remember { app.isReduceMotionEnabled() }
    val shakeOffset = remember { Animatable(0f) }
    val pulseAlpha = remember { Animatable(1f) }

    LaunchedEffect(attempts) {
        if (attempts == 0) return@LaunchedEffect
        if (reduceMotion) {
            pulseAlpha.animateTo(0.45f, tween(160))
            pulseAlpha.animateTo(1f, tween(160))
        } else {
            listOf(-12f, 12f, -8f, 8f, -4f, 0f).forEach { target ->
                shakeOffset.animateTo(target, tween(55))
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .offset { IntOffset(shakeOffset.value.roundToInt(), 0) }
            .alpha(pulseAlpha.value),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Checkbox(
                checked = agreed,
                onCheckedChange = onAgreedChange,
                modifier = Modifier.semantics {
                    contentDescription = "我已阅读并同意用户协议和隐私政策"
                    stateDescription = if (agreed) "已勾选" else "未勾选"
                },
            )
            Column {
                Text("我已阅读并同意", style = MaterialTheme.typography.bodyMedium)
                Row(
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "《用户协议》",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.primary,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier.clickable { app.openExternalUrl(context, "${app.origin}/terms.html") },
                    )
                    Text("和", style = MaterialTheme.typography.bodyMedium)
                    Text(
                        text = "《隐私政策》",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.primary,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier.clickable { app.openExternalUrl(context, "${app.origin}/privacy.html") },
                    )
                }
            }
        }
        if (attempts > 0 && !agreed) {
            Text(
                text = "请先阅读并同意用户协议和隐私政策。",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.padding(start = 12.dp),
            )
        }
    }
}

@Composable
private fun AppealDialog(
    app: AppState,
    username: String,
    password: String,
    appealToken: String,
    onDismiss: () -> Unit,
) {
    var reason by remember { mutableStateOf("") }
    var photoBytes by remember { mutableStateOf<ByteArray?>(null) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    Dialog(
        onDismissRequest = { if (!saving) onDismiss() },
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Scaffold(
            topBar = {
                TopAppBar(
                    title = { Text("封禁申诉") },
                    navigationIcon = {
                        IconButton(onClick = onDismiss, enabled = !saving) {
                            Icon(Icons.Rounded.Close, contentDescription = "关闭")
                        }
                    },
                    actions = {
                        Button(
                            onClick = {
                                saving = true
                                error = null
                                scope.launch {
                                    try {
                                        val fields = mutableMapOf(
                                            "username" to username,
                                            "password" to password,
                                            "appeal_reason" to reason.trim(),
                                            "appeal_token" to appealToken,
                                        )
                                        photoBytes?.let { bytes ->
                                            fields["appeal_image"] = "data:image/jpeg;base64," +
                                                Base64.encodeToString(bytes, Base64.NO_WRAP)
                                        }
                                        app.api.request(
                                            "/api/user/appeal",
                                            method = "POST",
                                            body = JsonValue.ofStrings(fields),
                                            authenticated = false,
                                        )
                                        app.postNotice("申诉已提交，请等待审核。可再次登录查看申诉状态。")
                                        onDismiss()
                                    } catch (e: Exception) {
                                        error = e.message ?: "申诉提交失败"
                                    } finally {
                                        saving = false
                                    }
                                }
                            },
                            enabled = !saving && reason.trim().isNotEmpty() && reason.length <= 500,
                            modifier = Modifier.padding(end = 8.dp),
                        ) { Text(if (saving) "提交中…" else "提交") }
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
                OutlinedTextField(
                    value = reason,
                    onValueChange = { reason = it },
                    label = { Text("申诉理由（必填，最多 500 字）") },
                    minLines = 5,
                    maxLines = 12,
                    isError = reason.length > 500,
                    supportingText = { Text("${reason.length} / 500") },
                    modifier = Modifier.fillMaxWidth(),
                )
                PhotoPickerField(
                    imageBytes = photoBytes,
                    onImageChanged = { photoBytes = it },
                    label = "附加说明图片（可选）",
                )
                error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
        }
    }
}

@Composable
fun ConnectionDialog(
    app: AppState,
    onDismiss: () -> Unit,
) {
    var address by remember { mutableStateOf(app.origin) }
    var connecting by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    Dialog(
        onDismissRequest = { if (!connecting) onDismiss() },
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Scaffold(
            topBar = {
                TopAppBar(
                    title = { Text("服务器地址") },
                    navigationIcon = {
                        IconButton(onClick = onDismiss, enabled = !connecting) {
                            Icon(Icons.Rounded.Close, contentDescription = "关闭")
                        }
                    },
                )
            },
        ) { innerPadding ->
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
                    .padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(Icons.Rounded.Language, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                    Text("连接拾光酥糕站点", style = MaterialTheme.typography.titleMedium)
                }
                OutlinedTextField(
                    value = address,
                    onValueChange = { address = it },
                    label = { Text("站点地址") },
                    placeholder = { Text("https://time.szzxclubunion.cn") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                    modifier = Modifier.fillMaxWidth(),
                )
                Text(
                    "默认使用拾光酥糕官方站点，通常无需更改。凭证按站点地址隔离加密保存在本机。",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                error?.let {
                    Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                }
                Button(
                    onClick = {
                        val valid = EndpointConfiguration.validated(address)
                        if (valid == null) {
                            error = "请输入有效的 HTTPS 站点地址（不含路径或参数）。"
                            return@Button
                        }
                        connecting = true
                        error = null
                        scope.launch {
                            try {
                                val probe = SytimeApiClient(valid)
                                val res = probe.request("/api/menu", authenticated = false)
                                if (res["records"].array.isEmpty() && res["weeks"].isNull) {
                                    throw ApiError(502, JsonValue.NULL)
                                }
                                app.connect(valid)
                                app.postNotice("已切换至 $valid")
                                onDismiss()
                            } catch (e: Exception) {
                                error = e.message ?: "连接失败，请核对地址"
                            } finally {
                                connecting = false
                            }
                        }
                    },
                    enabled = !connecting && address.isNotBlank(),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(if (connecting) "验证连接中…" else "连接并保存")
                }
            }
        }
    }
}

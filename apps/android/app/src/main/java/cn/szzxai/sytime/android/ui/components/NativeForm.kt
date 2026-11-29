package cn.szzxai.sytime.android.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExposedDropdownMenuAnchorType
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import cn.szzxai.sytime.android.core.AppState
import cn.szzxai.sytime.android.core.JsonValue
import cn.szzxai.sytime.android.core.PasswordRules
import kotlinx.coroutines.launch

sealed interface FormFieldKind {
    data object Text : FormFieldKind
    data object Multiline : FormFieldKind
    data object Password : FormFieldKind
    data object Integer : FormFieldKind
    data object Decimal : FormFieldKind
    data object Toggle : FormFieldKind
    data class Choice(val options: List<Pair<String, String>>) : FormFieldKind
}

data class FormFieldSpec(
    val id: String,
    val title: String,
    val kind: FormFieldKind = FormFieldKind.Text,
    val required: Boolean = true,
    val maxLength: Int? = null,
    val help: String? = null,
    val visibleWhen: ((Map<String, String>) -> Boolean)? = null,
    val onChange: ((MutableMap<String, String>, String) -> Unit)? = null,
)

data class NativeFormRequest(
    val title: String,
    val path: String,
    val method: String = "POST",
    val fields: List<FormFieldSpec> = emptyList(),
    val initial: Map<String, String> = emptyMap(),
    val fixed: Map<String, JsonValue> = emptyMap(),
    val explanation: String? = null,
    val successMessage: String = "已保存",
    val confirmation: String? = null,
    val photoField: String? = null,
    val multipart: Boolean = false,
)

@Composable
fun NativeFormFields(
    fields: List<FormFieldSpec>,
    values: Map<String, String>,
    onValuesChange: (Map<String, String>) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        fields.filter { it.visibleWhen?.invoke(values) ?: true }.forEach { field ->
            val currentVal = values[field.id].orEmpty()
            fun update(next: String) {
                val map = values.toMutableMap()
                map[field.id] = next
                field.onChange?.invoke(map, next)
                onValuesChange(map)
            }

            when (val kind = field.kind) {
                is FormFieldKind.Toggle -> {
                    Surface(
                        color = MaterialTheme.colorScheme.surfaceContainerLow,
                        shape = MaterialTheme.shapes.medium,
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 12.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(field.title, style = MaterialTheme.typography.bodyLarge)
                                field.help?.let {
                                    Text(
                                        it,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                            Switch(
                                checked = currentVal == "1",
                                onCheckedChange = { update(if (it) "1" else "0") },
                            )
                        }
                    }
                }

                is FormFieldKind.Choice -> {
                    var expanded by remember(field.id) { mutableStateOf(false) }
                    val selectedLabel = kind.options.firstOrNull { it.first == currentVal }?.second ?: currentVal
                    ExposedDropdownMenuBox(
                        expanded = expanded,
                        onExpandedChange = { expanded = !expanded },
                    ) {
                        OutlinedTextField(
                            value = selectedLabel,
                            onValueChange = {},
                            readOnly = true,
                            label = { Text(field.title) },
                            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expanded) },
                            supportingText = field.help?.let { { Text(it) } },
                            modifier = Modifier
                                .fillMaxWidth()
                                .menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable),
                        )
                        ExposedDropdownMenu(
                            expanded = expanded,
                            onDismissRequest = { expanded = false },
                        ) {
                            kind.options.forEach { (key, label) ->
                                DropdownMenuItem(
                                    text = { Text(label) },
                                    onClick = {
                                        update(key)
                                        expanded = false
                                    },
                                )
                            }
                        }
                    }
                }

                else -> {
                    val overLimit = field.maxLength != null && currentVal.length > field.maxLength
                    val keyboardType = when (kind) {
                        FormFieldKind.Integer -> KeyboardType.Number
                        FormFieldKind.Decimal -> KeyboardType.Decimal
                        FormFieldKind.Password -> KeyboardType.Password
                        else -> KeyboardType.Text
                    }
                    OutlinedTextField(
                        value = currentVal,
                        onValueChange = ::update,
                        label = { Text(field.title) },
                        isError = overLimit,
                        singleLine = kind != FormFieldKind.Multiline,
                        minLines = if (kind == FormFieldKind.Multiline) 3 else 1,
                        maxLines = if (kind == FormFieldKind.Multiline) 8 else 1,
                        visualTransformation = if (kind == FormFieldKind.Password) {
                            PasswordVisualTransformation()
                        } else {
                            androidx.compose.ui.text.input.VisualTransformation.None
                        },
                        keyboardOptions = KeyboardOptions(keyboardType = keyboardType),
                        supportingText = {
                            if (overLimit) {
                                Text("最多 ${field.maxLength} 字")
                            } else if (field.help != null) {
                                Text(field.help)
                            } else if (field.maxLength != null) {
                                Text("${currentVal.length} / ${field.maxLength}")
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }
    }
}

@Composable
fun NativeFormDialog(
    app: AppState,
    request: NativeFormRequest,
    onDismiss: () -> Unit,
    onSaved: () -> Unit,
) {
    var values by remember(request) { mutableStateOf(request.initial) }
    var imageBytes by remember(request) { mutableStateOf<ByteArray?>(null) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var showConfirm by remember { mutableStateOf(false) }
    var showDiscard by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    val isDirty = values != request.initial || imageBytes != null

    fun submit() {
        val body = request.fixed.toMutableMap()
        for (field in request.fields) {
            if (field.visibleWhen?.invoke(values) == false) continue
            val value = values[field.id].orEmpty()
            if (field.required && value.trim().isEmpty()) {
                error = "请填写${field.title}"
                return
            }
            if (field.maxLength != null && value.length > field.maxLength) {
                error = "${field.title}最多 ${field.maxLength} 字"
                return
            }
            when (field.kind) {
                FormFieldKind.Integer, FormFieldKind.Decimal -> {
                    if (value.isEmpty() && !field.required) continue
                    val parsed = value.toDoubleOrNull()
                    if (parsed == null || !parsed.isFinite() || parsed < 0) {
                        error = "${field.title}须为非负数字"
                        return
                    }
                    if (field.kind == FormFieldKind.Integer && parsed != parsed.toLong().toDouble()) {
                        error = "${field.title}须为整数"
                        return
                    }
                    body[field.id] = JsonValue.ofNumber(parsed)
                }
                FormFieldKind.Toggle -> body[field.id] = JsonValue.ofNumber(if (value == "1") 1 else 0)
                else -> body[field.id] = JsonValue.ofString(value)
            }
        }

        if (request.path.startsWith("/api/admin/wiki/folders")) {
            val parent = values["parent_id"]?.toIntOrNull()
            if (parent != null) {
                body["parent_id"] = if (parent == 0) JsonValue.NULL else JsonValue.ofNumber(parent)
            }
        }

        values["newPassword"]?.let { newPassword ->
            if (!PasswordRules.isValid(newPassword)) {
                error = PasswordRules.EXPLANATION
                return
            }
            if (values["confirmPassword"] != newPassword) {
                error = "两次输入的密码不一致"
                return
            }
            body.remove("confirmPassword")
        }

        if (request.photoField == "avatar" && imageBytes == null) {
            error = "请先选择头像图片"
            return
        }

        saving = true
        error = null
        scope.launch {
            try {
                val response = if (request.multipart || request.photoField != null) {
                    app.api.upload(
                        path = request.path,
                        fields = body.mapValues { it.value.string },
                        image = imageBytes,
                        imageField = request.photoField ?: "image",
                        method = request.method,
                    )
                } else {
                    app.api.request(
                        path = request.path,
                        method = request.method,
                        body = JsonValue.ofObject(body),
                    )
                }
                if (response["reauthenticate"].flag || request.path == "/api/user/sessions/revoke") {
                    app.clearSession()
                }
                app.postNotice(request.successMessage)
                onSaved()
                onDismiss()
            } catch (e: Exception) {
                error = e.message ?: "提交失败，请重试"
            } finally {
                saving = false
            }
        }
    }

    Dialog(
        onDismissRequest = {
            if (!saving) {
                if (isDirty) showDiscard = true else onDismiss()
            }
        },
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Scaffold(
            topBar = {
                TopAppBar(
                    title = { Text(request.title) },
                    navigationIcon = {
                        IconButton(
                            onClick = { if (isDirty) showDiscard = true else onDismiss() },
                            enabled = !saving,
                        ) {
                            Icon(Icons.Rounded.Close, contentDescription = "关闭")
                        }
                    },
                    actions = {
                        Button(
                            onClick = {
                                if (request.confirmation != null) showConfirm = true else submit()
                            },
                            enabled = !saving,
                            modifier = Modifier.padding(end = 8.dp),
                        ) {
                            Text(if (saving) "提交中…" else "提交")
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
                    .padding(horizontal = 20.dp, vertical = 16.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                request.explanation?.let { note ->
                    Surface(
                        color = MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.6f),
                        shape = MaterialTheme.shapes.medium,
                    ) {
                        Text(
                            text = note,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSecondaryContainer,
                            modifier = Modifier.padding(14.dp),
                        )
                    }
                }

                if (request.fields.isNotEmpty()) {
                    NativeFormFields(
                        fields = request.fields,
                        values = values,
                        onValuesChange = { values = it },
                    )
                }

                if (request.photoField != null) {
                    PhotoPickerField(
                        imageBytes = imageBytes,
                        onImageChanged = { imageBytes = it },
                        label = if (request.photoField == "avatar") "选择头像图片" else "选择图片",
                    )
                }

                if (request.fields.isEmpty() && request.photoField == null) {
                    Text(
                        text = request.confirmation ?: "请点击右上角「提交」以继续。",
                        style = MaterialTheme.typography.bodyLarge,
                    )
                }

                error?.let { err ->
                    Surface(
                        color = MaterialTheme.colorScheme.errorContainer,
                        shape = MaterialTheme.shapes.medium,
                    ) {
                        Text(
                            text = err,
                            color = MaterialTheme.colorScheme.onErrorContainer,
                            style = MaterialTheme.typography.bodyMedium,
                            modifier = Modifier.padding(14.dp),
                        )
                    }
                }
                Spacer(Modifier.height(24.dp))
            }
        }
    }

    if (showConfirm) {
        AlertDialog(
            onDismissRequest = { showConfirm = false },
            title = { Text(request.title) },
            text = { Text(request.confirmation ?: "确认提交？") },
            confirmButton = {
                Button(
                    onClick = {
                        showConfirm = false
                        submit()
                    },
                ) {
                    Text("确认提交")
                }
            },
            dismissButton = {
                TextButton(onClick = { showConfirm = false }) { Text("返回检查") }
            },
        )
    }

    if (showDiscard) {
        AlertDialog(
            onDismissRequest = { showDiscard = false },
            title = { Text("放弃本次修改？") },
            text = { Text("已填写的内容将不会被保存。") },
            confirmButton = {
                Button(
                    onClick = {
                        showDiscard = false
                        onDismiss()
                    },
                ) {
                    Text("放弃修改")
                }
            },
            dismissButton = {
                TextButton(onClick = { showDiscard = false }) { Text("继续编辑") }
            },
        )
    }
}

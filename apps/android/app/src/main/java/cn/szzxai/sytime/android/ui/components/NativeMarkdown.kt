package cn.szzxai.sytime.android.ui.components

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoFixHigh
import androidx.compose.material.icons.rounded.Build
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.EditNote
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import cn.szzxai.sytime.android.core.AppRoute
import cn.szzxai.sytime.android.core.AppState
import cn.szzxai.sytime.android.core.SytimeApiClient
import java.net.URI

data class WikiMaintenancePreset(
    val type: String,
    val label: String,
    val title: String,
    val defaultBody: String,
    val icon: ImageVector,
) {
    companion object {
        val all: List<WikiMaintenancePreset> = listOf(
            WikiMaintenancePreset(
                type = "stub",
                label = "待完善（小作品）",
                title = "本词条内容有待完善",
                defaultBody = "本词条目前仍较为简略，欢迎熟悉相关情况的同学点击「编辑此页」协助补充。",
                icon = Icons.Rounded.EditNote,
            ),
            WikiMaintenancePreset(
                type = "citation",
                label = "缺少参考来源",
                title = "本词条需要补充参考来源",
                defaultBody = "部分内容缺少可核查的公开参考资料，欢迎补充权威链接或说明出处。",
                icon = Icons.Rounded.Description,
            ),
            WikiMaintenancePreset(
                type = "outdated",
                label = "信息可能过时",
                title = "本词条部分信息可能已过时",
                defaultBody = "校园政策、时间安排或设施情况可能已发生变化，阅读时请留意最新通知，也欢迎协助更新。",
                icon = Icons.Rounded.Schedule,
            ),
            WikiMaintenancePreset(
                type = "verify",
                label = "事实待核实",
                title = "本词条部分内容的准确性有待核实",
                defaultBody = "文中存在尚未核实的表述或存疑细节，欢迎知情同学查证并修订。",
                icon = Icons.Rounded.WarningAmber,
            ),
            WikiMaintenancePreset(
                type = "wip",
                label = "正在施工",
                title = "本词条正在编写与整理中",
                defaultBody = "同学们正在持续完善本页内容，结构与正文近期可能会有较大调整。",
                icon = Icons.Rounded.Build,
            ),
            WikiMaintenancePreset(
                type = "cleanup",
                label = "待整理排版",
                title = "本词条的排版与结构有待整理",
                defaultBody = "欢迎协助梳理小节层级、修正错别字或补充站内词条链接，让阅读更清晰。",
                icon = Icons.Rounded.AutoFixHigh,
            ),
        )

        fun forType(type: String): WikiMaintenancePreset {
            val key = type.trim().lowercase()
            return all.firstOrNull { it.type == key } ?: all.first()
        }
    }
}

sealed interface MarkdownBlockKind {
    data class Heading(val level: Int) : MarkdownBlockKind
    data object Paragraph : MarkdownBlockKind
    data class Code(val language: String) : MarkdownBlockKind
    data object Quote : MarkdownBlockKind
    data class ListItem(val marker: String) : MarkdownBlockKind
    data class Table(val rows: List<List<String>>) : MarkdownBlockKind
    data class Image(val path: String, val alt: String) : MarkdownBlockKind
    data class Note(val title: String) : MarkdownBlockKind
    data class Details(val title: String) : MarkdownBlockKind
    data class Maintenance(val type: String, val title: String) : MarkdownBlockKind
    data object Rule : MarkdownBlockKind
}

data class MarkdownBlock(
    val id: Int,
    val text: String,
    val kind: MarkdownBlockKind,
)

data class MarkdownFootnote(
    val number: Int,
    val text: String,
    val refLineIndex: Int,
)

data class MarkdownDocument(
    val blocks: List<MarkdownBlock>,
    val footnotes: List<MarkdownFootnote>,
)

object NativeMarkdownParser {
    private val imageRegex = Regex("""^!\[([^\]]*)\]\((/api/wiki/images/[a-f0-9-]+)\)$""")
    private val tableSepRegex = Regex("""^\s*\|?\s*:?-{3,}""")
    private val listRegex = Regex("""^(?:[-*+] |\d+\. )""")
    private val footnoteDefRegex = Regex("""^\[\^([^\]]+)\]:\s*(.+)$""")

    private fun extractAttr(name: String, line: String): String? {
        val regex = Regex("""\b${Regex.escape(name)}="([^"]*)"""")
        return regex.find(line)?.groupValues?.getOrNull(1)
    }

    private fun extractFootnotes(source: String): Pair<String, List<MarkdownFootnote>> {
        val lines = source.replace("\r\n", "\n").split('\n')
        val defs = LinkedHashMap<String, String>()
        val bodyLines = mutableListOf<String>()
        var inFence = false
        for (line in lines) {
            val t = line.trim()
            if (t.startsWith("```") || t.startsWith("~~~")) {
                inFence = !inFence
                bodyLines.add(line)
                continue
            }
            if (!inFence) {
                val match = footnoteDefRegex.matchEntire(line)
                if (match != null) {
                    defs[match.groupValues[1]] = match.groupValues[2]
                    continue
                }
            }
            bodyLines.add(line)
        }

        val ordered = mutableListOf<MarkdownFootnote>()
        val refNumbers = mutableMapOf<String, Int>()
        val outLines = mutableListOf<String>()
        inFence = false
        for ((lineIdx, line) in bodyLines.withIndex()) {
            val t = line.trim()
            if (t.startsWith("```") || t.startsWith("~~~")) {
                inFence = !inFence
                outLines.add(line)
                continue
            }
            if (inFence) {
                outLines.add(line)
                continue
            }
            val sb = StringBuilder()
            var idx = 0
            while (idx < line.length) {
                if (line.startsWith("^[", idx)) {
                    val close = line.indexOf(']', idx + 2)
                    if (close > idx + 2) {
                        val noteText = line.substring(idx + 2, close)
                        if (noteText.isNotBlank()) {
                            val num = ordered.size + 1
                            ordered.add(MarkdownFootnote(num, noteText, lineIdx))
                            sb.append("[［$num］](sytime-fn://def/$num)")
                            idx = close + 1
                            continue
                        }
                    }
                }
                if (line.startsWith("[^", idx)) {
                    val close = line.indexOf(']', idx + 2)
                    if (close > idx + 2) {
                        val key = line.substring(idx + 2, close)
                        val noteText = defs[key]
                        if (noteText != null) {
                            val num = refNumbers.getOrPut(key) {
                                val next = ordered.size + 1
                                ordered.add(MarkdownFootnote(next, noteText, lineIdx))
                                next
                            }
                            sb.append("[［$num］](sytime-fn://def/$num)")
                            idx = close + 1
                            continue
                        }
                    }
                }
                sb.append(line[idx])
                idx++
            }
            outLines.add(sb.toString())
        }
        return outLines.joinToString("\n") to ordered
    }

    fun parseDocument(source: String): MarkdownDocument {
        val (body, footnotes) = extractFootnotes(source)
        return MarkdownDocument(blocks = parseBlocks(body), footnotes = footnotes)
    }

    fun parseBlocks(source: String): List<MarkdownBlock> {
        val lines = source.replace("\r\n", "\n").split('\n')
        val result = mutableListOf<MarkdownBlock>()
        var i = 0
        while (i < lines.size) {
            val line = lines[i]
            val t = line.trim()
            if (t.isEmpty()) {
                i++
                continue
            }
            val start = i
            if (t.startsWith("```") || t.startsWith("~~~")) {
                val delimiter = t.take(3)
                val lang = t.drop(3).trim()
                i++
                val codeLines = mutableListOf<String>()
                while (i < lines.size && !lines[i].startsWith(delimiter)) {
                    codeLines.add(lines[i])
                    i++
                }
                result.add(MarkdownBlock(start, codeLines.joinToString("\n"), MarkdownBlockKind.Code(lang)))
                i++
                continue
            }
            if (t.startsWith("::maintenance") || t.startsWith("::ambox")) {
                val type = extractAttr("type", t) ?: "stub"
                val preset = WikiMaintenancePreset.forType(type)
                val title = extractAttr("title", t)?.takeIf { it.isNotBlank() } ?: preset.title
                result.add(MarkdownBlock(start, preset.defaultBody, MarkdownBlockKind.Maintenance(preset.type, title)))
                i++
                continue
            }
            if (t.startsWith(":::") || t.startsWith("!!! ") || t.startsWith("??? ")) {
                val isMaintenance = t.startsWith(":::maintenance") || t.startsWith(":::ambox")
                val folded = t.startsWith("???") || t.startsWith(":::details")
                val attrTitle = extractAttr("title", t)?.takeIf { it.isNotBlank() }
                val quoted = t.split('"')
                val fallbackQuoted = if (quoted.size > 1) quoted[1].takeIf { it.isNotBlank() } else null
                val directive = t.startsWith(":::")
                i++
                val body = mutableListOf<String>()
                while (
                    i < lines.size &&
                    if (directive) {
                        lines[i].trim() != ":::"
                    } else {
                        lines[i].startsWith("    ") || lines[i].startsWith("\t") || lines[i].isEmpty()
                    }
                ) {
                    val cleaned = when {
                        directive -> lines[i]
                        lines[i].startsWith("\t") -> lines[i].drop(1)
                        lines[i].startsWith("    ") -> lines[i].drop(4)
                        else -> lines[i]
                    }
                    body.add(cleaned)
                    i++
                }
                if (directive && i < lines.size) i++
                if (isMaintenance) {
                    val type = extractAttr("type", t) ?: "stub"
                    val preset = WikiMaintenancePreset.forType(type)
                    val title = attrTitle ?: preset.title
                    val text = body.joinToString("\n").trim().ifEmpty { preset.defaultBody }
                    result.add(MarkdownBlock(start, text, MarkdownBlockKind.Maintenance(preset.type, title)))
                } else {
                    val title = attrTitle ?: fallbackQuoted ?: if (folded) "展开阅读" else "提示"
                    result.add(
                        MarkdownBlock(
                            id = start,
                            text = body.joinToString("\n"),
                            kind = if (folded) MarkdownBlockKind.Details(title) else MarkdownBlockKind.Note(title),
                        ),
                    )
                }
                continue
            }
            val imgMatch = imageRegex.matchEntire(t)
            if (imgMatch != null) {
                result.add(
                    MarkdownBlock(
                        id = start,
                        text = "",
                        kind = MarkdownBlockKind.Image(imgMatch.groupValues[2], imgMatch.groupValues[1]),
                    ),
                )
                i++
                continue
            }
            val hashes = t.takeWhile { it == '#' }.length
            if (hashes in 1..6 && t.drop(hashes).startsWith(" ")) {
                result.add(
                    MarkdownBlock(start, t.drop(hashes + 1).trim(), MarkdownBlockKind.Heading(hashes)),
                )
                i++
                continue
            }
            if (t == "---" || t == "***" || t == "___") {
                result.add(MarkdownBlock(start, "", MarkdownBlockKind.Rule))
                i++
                continue
            }
            if (i + 1 < lines.size && line.contains('|') && tableSepRegex.containsMatchIn(lines[i + 1])) {
                val rows = mutableListOf(parseTableCells(line))
                i += 2
                while (i < lines.size && lines[i].contains('|') && lines[i].isNotBlank()) {
                    rows.add(parseTableCells(lines[i]))
                    i++
                }
                result.add(MarkdownBlock(start, "", MarkdownBlockKind.Table(rows)))
                continue
            }
            if (t.startsWith(">")) {
                result.add(MarkdownBlock(start, t.drop(1).trim(), MarkdownBlockKind.Quote))
                i++
                continue
            }
            val listMatch = listRegex.find(t)
            if (listMatch != null) {
                val marker = listMatch.value.trim()
                val text = t.substring(listMatch.range.last + 1)
                val checked = text.startsWith("[x] ") || text.startsWith("[X] ")
                val unchecked = text.startsWith("[ ] ")
                if (checked || unchecked) {
                    result.add(
                        MarkdownBlock(
                            id = start,
                            text = text.drop(4),
                            kind = MarkdownBlockKind.ListItem(if (checked) "☑" else "☐"),
                        ),
                    )
                } else {
                    result.add(
                        MarkdownBlock(
                            id = start,
                            text = text,
                            kind = MarkdownBlockKind.ListItem(if (marker.first().isDigit()) marker else "•"),
                        ),
                    )
                }
                i++
                continue
            }
            result.add(MarkdownBlock(start, t, MarkdownBlockKind.Paragraph))
            i++
        }
        return result
    }

    private fun parseTableCells(line: String): List<String> {
        val cells = line.split('|').map { it.trim() }.toMutableList()
        if (cells.firstOrNull() == "") cells.removeAt(0)
        if (cells.lastOrNull() == "") cells.removeAt(cells.lastIndex)
        return cells
    }

    private val wikiLinkRegex = Regex("""\[\[([^\]|]+)(?:\|([^\]]+))?\]\]""")
    private val inlineTokenRegex = Regex(
        """(`[^`]+`|\|\|[^|]+\|\||\*\*[^*]+\*\*|~~[^~]+~~|\*[^*\s][^*]*\*|\[([^\]]+)\]\(([^)]+)\))""",
    )

    fun parseInline(
        source: String,
        linkColor: Color,
        codeBackground: Color,
        onOpenUrl: (String) -> Unit,
        revealSpoilers: Boolean = false,
        spoilerMaskColor: Color = Color(0xFF252525),
    ): AnnotatedString {
        val normalized = wikiLinkRegex.replace(source) { match ->
            val target = match.groupValues[1].trim()
            val label = match.groupValues[2].ifEmpty { target }
            val queryKey = if (target.toIntOrNull() != null) "id" else "q"
            val path = SytimeApiClient.path("/wiki.html", mapOf(queryKey to target))
            "[$label]($path)"
        }

        return buildAnnotatedString {
            var cursor = 0
            for (match in inlineTokenRegex.findAll(normalized)) {
                if (match.range.first > cursor) {
                    append(normalized.substring(cursor, match.range.first))
                }
                val token = match.value
                when {
                    token.startsWith("`") && token.endsWith("`") -> {
                        pushStyle(
                            SpanStyle(
                                fontFamily = FontFamily.Monospace,
                                background = codeBackground,
                            ),
                        )
                        append(token.drop(1).dropLast(1))
                        pop()
                    }
                    token.startsWith("||") && token.endsWith("||") -> {
                        pushStyle(
                            SpanStyle(
                                background = if (revealSpoilers) spoilerMaskColor.copy(alpha = 0.85f) else spoilerMaskColor,
                                color = if (revealSpoilers) Color.White else spoilerMaskColor,
                            ),
                        )
                        append(" ${token.drop(2).dropLast(2)} ")
                        pop()
                    }
                    token.startsWith("**") && token.endsWith("**") -> {
                        pushStyle(SpanStyle(fontWeight = FontWeight.Bold))
                        append(token.drop(2).dropLast(2))
                        pop()
                    }
                    token.startsWith("~~") && token.endsWith("~~") -> {
                        pushStyle(SpanStyle(textDecoration = TextDecoration.LineThrough))
                        append(token.drop(2).dropLast(2))
                        pop()
                    }
                    token.startsWith("*") && token.endsWith("*") -> {
                        pushStyle(SpanStyle(fontStyle = FontStyle.Italic))
                        append(token.drop(1).dropLast(1))
                        pop()
                    }
                    token.startsWith("[") -> {
                        val label = match.groupValues[2]
                        val targetUrl = match.groupValues[3]
                        val link = LinkAnnotation.Clickable(
                            tag = targetUrl,
                            styles = TextLinkStyles(
                                style = SpanStyle(
                                    color = linkColor,
                                    fontWeight = FontWeight.Medium,
                                ),
                            ),
                            linkInteractionListener = { onOpenUrl(targetUrl) },
                        )
                        pushLink(link)
                        append(label)
                        pop()
                    }
                    else -> append(token)
                }
                cursor = match.range.last + 1
            }
            if (cursor < normalized.length) {
                append(normalized.substring(cursor))
            }
        }
    }
}

@Composable
private fun InlineMarkdownText(
    source: String,
    style: androidx.compose.ui.text.TextStyle,
    color: Color = Color.Unspecified,
    linkColor: Color,
    codeBg: Color,
    onOpenUrl: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val hasSpoiler = source.contains("||")
    var revealed by remember(source) { mutableStateOf(false) }
    Text(
        text = NativeMarkdownParser.parseInline(
            source = source,
            linkColor = linkColor,
            codeBackground = codeBg,
            onOpenUrl = onOpenUrl,
            revealSpoilers = revealed,
        ),
        style = style,
        color = color,
        modifier = if (hasSpoiler) modifier.clickable { revealed = !revealed } else modifier,
    )
}

@Composable
fun NativeMarkdownView(
    app: AppState,
    source: String,
    onNavigate: (AppRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val doc = remember(source) { NativeMarkdownParser.parseDocument(source) }
    val linkColor = MaterialTheme.colorScheme.primary
    val codeBg = MaterialTheme.colorScheme.surfaceContainerHighest

    fun handleLink(url: String) {
        val parsedHost = runCatching { URI(url).host }.getOrNull()
        val apiHost = runCatching { URI(app.origin).host }.getOrNull()
        if (parsedHost == null || parsedHost == apiHost || url.startsWith("sytime://")) {
            val route = AppRoute.parse(url)
            if (route != null) {
                onNavigate(route)
                return
            }
        }
        if (url.startsWith("https://") || url.startsWith("http://")) {
            app.openExternalUrl(context, url)
        }
    }

    SelectionContainer {
        Column(
            modifier = modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            doc.blocks.forEach { block ->
                MarkdownBlockItem(
                    app = app,
                    block = block,
                    linkColor = linkColor,
                    codeBg = codeBg,
                    onOpenUrl = ::handleLink,
                    onNavigate = onNavigate,
                )
            }
            if (doc.footnotes.isNotEmpty()) {
                HorizontalDivider(modifier = Modifier.padding(top = 4.dp))
                Text("注释", style = MaterialTheme.typography.titleMedium)
                doc.footnotes.forEach { fn ->
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.Top,
                    ) {
                        Text(
                            text = "[${fn.number}]",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        InlineMarkdownText(
                            source = fn.text,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            linkColor = linkColor,
                            codeBg = codeBg,
                            onOpenUrl = ::handleLink,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }
    }
}

@Composable
internal fun MarkdownBlockItem(
    app: AppState,
    block: MarkdownBlock,
    linkColor: Color,
    codeBg: Color,
    onOpenUrl: (String) -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    val context = LocalContext.current
    when (val kind = block.kind) {
        is MarkdownBlockKind.Heading -> {
            val style = when (kind.level) {
                1 -> MaterialTheme.typography.headlineMedium
                2 -> MaterialTheme.typography.headlineSmall
                3 -> MaterialTheme.typography.titleLarge
                else -> MaterialTheme.typography.titleMedium
            }
            Text(
                text = NativeMarkdownParser.parseInline(block.text, linkColor, codeBg, onOpenUrl),
                style = style,
                modifier = Modifier
                    .padding(top = 6.dp)
                    .semantics { heading() },
            )
        }

        MarkdownBlockKind.Paragraph -> {
            InlineMarkdownText(
                source = block.text,
                style = MaterialTheme.typography.bodyLarge,
                linkColor = linkColor,
                codeBg = codeBg,
                onOpenUrl = onOpenUrl,
            )
        }

        MarkdownBlockKind.Quote -> {
            Row(modifier = Modifier.height(IntrinsicSize.Min)) {
                Box(
                    modifier = Modifier
                        .width(4.dp)
                        .fillMaxHeight()
                        .clip(MaterialTheme.shapes.extraSmall)
                        .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.55f)),
                )
                Spacer(Modifier.width(12.dp))
                InlineMarkdownText(
                    source = block.text,
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    linkColor = linkColor,
                    codeBg = codeBg,
                    onOpenUrl = onOpenUrl,
                )
            }
        }

        is MarkdownBlockKind.ListItem -> {
            Row(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.Top,
            ) {
                Text(
                    text = kind.marker,
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.primary,
                    fontWeight = FontWeight.SemiBold,
                )
                InlineMarkdownText(
                    source = block.text,
                    style = MaterialTheme.typography.bodyLarge,
                    linkColor = linkColor,
                    codeBg = codeBg,
                    onOpenUrl = onOpenUrl,
                    modifier = Modifier.weight(1f),
                )
            }
        }

        is MarkdownBlockKind.Code -> {
            Surface(
                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                shape = MaterialTheme.shapes.medium,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = kind.language.ifEmpty { "代码" },
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        TextButton(
                            onClick = {
                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                cm?.setPrimaryClip(ClipData.newPlainText("code", block.text))
                                app.postNotice("代码已复制")
                            },
                        ) {
                            Icon(Icons.Rounded.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("复制代码")
                        }
                    }
                    Box(modifier = Modifier.horizontalScroll(rememberScrollState())) {
                        Text(
                            text = block.text,
                            style = MaterialTheme.typography.bodyMedium.copy(fontFamily = FontFamily.Monospace),
                        )
                    }
                }
            }
        }

        is MarkdownBlockKind.Image -> {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                RemotePicture(
                    app = app,
                    path = kind.path,
                    contentDescription = kind.alt.ifEmpty { "词条配图" },
                    contentScale = ContentScale.Fit,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 160.dp, max = 380.dp)
                        .clip(MaterialTheme.shapes.medium),
                )
                if (kind.alt.isNotEmpty()) {
                    Text(
                        text = kind.alt,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }

        is MarkdownBlockKind.Table -> {
            Surface(
                color = MaterialTheme.colorScheme.surfaceContainerLow,
                shape = MaterialTheme.shapes.medium,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Box(modifier = Modifier.horizontalScroll(rememberScrollState())) {
                    Column(modifier = Modifier.padding(12.dp)) {
                        kind.rows.forEachIndexed { rIdx, row ->
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(16.dp),
                                modifier = Modifier.padding(vertical = 8.dp),
                            ) {
                                row.forEach { cell ->
                                    Text(
                                        text = NativeMarkdownParser.parseInline(cell, linkColor, codeBg, onOpenUrl),
                                        style = MaterialTheme.typography.bodyMedium,
                                        fontWeight = if (rIdx == 0) FontWeight.SemiBold else FontWeight.Normal,
                                        modifier = Modifier.width(140.dp),
                                    )
                                }
                            }
                            if (rIdx < kind.rows.lastIndex) HorizontalDivider()
                        }
                    }
                }
            }
        }

        is MarkdownBlockKind.Details -> {
            var expanded by remember(block.id) { mutableStateOf(false) }
            Surface(
                color = MaterialTheme.colorScheme.surfaceContainerLow,
                shape = MaterialTheme.shapes.medium,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { expanded = !expanded },
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(kind.title, style = MaterialTheme.typography.titleSmall)
                        Icon(
                            imageVector = if (expanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                            contentDescription = if (expanded) "收起" else "展开",
                        )
                    }
                    AnimatedVisibility(visible = expanded) {
                        Column(modifier = Modifier.padding(top = 12.dp)) {
                            NativeMarkdownView(app = app, source = block.text, onNavigate = onNavigate)
                        }
                    }
                }
            }
        }

        is MarkdownBlockKind.Note -> {
            Surface(
                color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f),
                shape = MaterialTheme.shapes.medium,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(
                            Icons.Rounded.Info,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(18.dp),
                        )
                        Text(kind.title, style = MaterialTheme.typography.titleSmall)
                    }
                    NativeMarkdownView(app = app, source = block.text, onNavigate = onNavigate)
                }
            }
        }

        is MarkdownBlockKind.Maintenance -> {
            val preset = WikiMaintenancePreset.forType(kind.type)
            val accent = when (preset.type) {
                "verify" -> MaterialTheme.colorScheme.error
                "wip" -> MaterialTheme.colorScheme.primary
                "outdated", "cleanup" -> MaterialTheme.colorScheme.secondary
                else -> MaterialTheme.colorScheme.tertiary
            }
            Surface(
                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                shape = MaterialTheme.shapes.medium,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(IntrinsicSize.Min),
                ) {
                    Box(
                        modifier = Modifier
                            .width(4.dp)
                            .fillMaxHeight()
                            .background(accent),
                    )
                    Row(
                        modifier = Modifier.padding(12.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.Top,
                    ) {
                        Icon(
                            imageVector = preset.icon,
                            contentDescription = null,
                            tint = accent,
                            modifier = Modifier.size(20.dp),
                        )
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(kind.title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                            InlineMarkdownText(
                                source = block.text,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                linkColor = linkColor,
                                codeBg = codeBg,
                                onOpenUrl = onOpenUrl,
                            )
                        }
                    }
                }
            }
        }

        MarkdownBlockKind.Rule -> HorizontalDivider()
    }
}

sealed interface DiffLine {
    data class Removed(val line: Int, val text: String) : DiffLine
    data class Added(val line: Int, val text: String) : DiffLine
}

object LineDiffCalculator {
    fun compute(before: String, after: String): List<DiffLine> {
        val oldLines = if (before.isEmpty()) emptyList() else before.replace("\r\n", "\n").split('\n')
        val newLines = if (after.isEmpty()) emptyList() else after.replace("\r\n", "\n").split('\n')
        val n = oldLines.size
        val m = newLines.size
        val dp = Array(n + 1) { IntArray(m + 1) }
        for (i in n - 1 downTo 0) {
            for (j in m - 1 downTo 0) {
                dp[i][j] = if (oldLines[i] == newLines[j]) {
                    dp[i + 1][j + 1] + 1
                } else {
                    maxOf(dp[i + 1][j], dp[i][j + 1])
                }
            }
        }
        val result = mutableListOf<DiffLine>()
        var i = 0
        var j = 0
        while (i < n || j < m) {
            when {
                i < n && j < m && oldLines[i] == newLines[j] -> {
                    i++
                    j++
                }
                i < n && (j == m || dp[i + 1][j] >= dp[i][j + 1]) -> {
                    result.add(DiffLine.Removed(i + 1, oldLines[i]))
                    i++
                }
                else -> {
                    result.add(DiffLine.Added(j + 1, newLines[j]))
                    j++
                }
            }
        }
        return result
    }
}

@Composable
fun NativeTextDiff(
    before: String,
    after: String,
    modifier: Modifier = Modifier,
) {
    val diff = remember(before, after) { LineDiffCalculator.compute(before, after) }
    val dark = isSystemInDarkTheme()
    val delBg = if (dark) Color(0xFF471B1B) else Color(0xFFFFEBEE)
    val delFg = if (dark) Color(0xFFFFB4AB) else Color(0xFFB71C1C)
    val addBg = if (dark) Color(0xFF173A22) else Color(0xFFE8F5E9)
    val addFg = if (dark) Color(0xFF9EE4AC) else Color(0xFF1B5E20)

    SelectionContainer {
        Column(
            modifier = modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = "− 删除的行 · + 新增的行",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (diff.isEmpty()) {
                Text(
                    text = "正文没有变化",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            diff.forEach { change ->
                when (change) {
                    is DiffLine.Removed -> Text(
                        text = "− ${change.line}  ${change.text}",
                        style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
                        color = delFg,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(MaterialTheme.shapes.extraSmall)
                            .background(delBg)
                            .padding(horizontal = 8.dp, vertical = 4.dp),
                    )
                    is DiffLine.Added -> Text(
                        text = "+ ${change.line}  ${change.text}",
                        style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
                        color = addFg,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(MaterialTheme.shapes.extraSmall)
                            .background(addBg)
                            .padding(horizontal = 8.dp, vertical = 4.dp),
                    )
                }
            }
        }
    }
}

import SwiftUI

struct WikiMaintenancePreset: Identifiable {
  let type: String
  let label: String
  let title: String
  let defaultBody: String
  let icon: String
  var id: String { type }

  static let all: [WikiMaintenancePreset] = [
    .init(
      type: "stub",
      label: "待完善（小作品）",
      title: "本词条内容有待完善",
      defaultBody: "本词条目前仍较为简略，欢迎熟悉相关情况的同学点击「编辑此页」协助补充。",
      icon: "pencil.line"),
    .init(
      type: "citation",
      label: "缺少参考来源",
      title: "本词条需要补充参考来源",
      defaultBody: "部分内容缺少可核查的公开参考资料，欢迎补充权威链接或说明出处。",
      icon: "doc.text.magnifyingglass"),
    .init(
      type: "outdated",
      label: "信息可能过时",
      title: "本词条部分信息可能已过时",
      defaultBody: "校园政策、时间安排或设施情况可能已发生变化，阅读时请留意最新通知，也欢迎协助更新。",
      icon: "clock.badge.exclamationmark"),
    .init(
      type: "verify",
      label: "事实待核实",
      title: "本词条部分内容的准确性有待核实",
      defaultBody: "文中存在尚未核实的表述或存疑细节，欢迎知情同学查证并修订。",
      icon: "exclamationmark.triangle"),
    .init(
      type: "wip",
      label: "正在施工",
      title: "本词条正在编写与整理中",
      defaultBody: "同学们正在持续完善本页内容，结构与正文近期可能会有较大调整。",
      icon: "wrench.and.screwdriver"),
    .init(
      type: "cleanup",
      label: "待整理排版",
      title: "本词条的排版与结构有待整理",
      defaultBody: "欢迎协助梳理小节层级、修正错别字或补充站内词条链接，让阅读更清晰。",
      icon: "sparkles"),
  ]

  static func preset(for type: String) -> WikiMaintenancePreset {
    let key = type.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    return all.first { $0.type == key } ?? all[0]
  }
}

struct MarkdownBlock: Identifiable {
  enum Kind {
    case heading(Int)
    case paragraph
    case code(String)
    case quote
    case list(String)
    case table([[String]])
    case image(String, String)
    case note(String)
    case details(String)
    case maintenance(String, String)
    case rule
  }
  let id: Int
  let text: String
  let kind: Kind
}

struct MarkdownFootnote: Identifiable {
  let number: Int
  let text: String
  let refAnchorID: String
  var id: Int { number }
}

struct MarkdownDocument {
  let blocks: [MarkdownBlock]
  let footnotes: [MarkdownFootnote]
}

enum NativeMarkdown {
  private static func parseAttr(_ name: String, in line: String) -> String? {
    let pattern = #"\b"# + NSRegularExpression.escapedPattern(for: name) + #"=\"([^\"]*)\""#
    guard let regex = try? NSRegularExpression(pattern: pattern),
      let match = regex.firstMatch(in: line, range: NSRange(line.startIndex..., in: line)),
      let range = Range(match.range(at: 1), in: line)
    else { return nil }
    return String(line[range])
  }

  private static func stripFootnotes(_ source: String) -> (body: String, footnotes: [MarkdownFootnote]) {
    let lines = source.replacingOccurrences(of: "\r\n", with: "\n").components(separatedBy: "\n")
    var defs: [String: String] = [:]
    var bodyLines: [String] = []
    var inFence = false
    for line in lines {
      let t = line.trimmingCharacters(in: .whitespaces)
      if t.hasPrefix("```") || t.hasPrefix("~~~") {
        inFence.toggle()
        bodyLines.append(line)
        continue
      }
      if !inFence,
        let regex = try? NSRegularExpression(pattern: #"^\[\^([^\]]+)\]:\s*(.+)$"#),
        let match = regex.firstMatch(in: line, range: NSRange(line.startIndex..., in: line)),
        let idRange = Range(match.range(at: 1), in: line),
        let valRange = Range(match.range(at: 2), in: line)
      {
        defs[String(line[idRange])] = String(line[valRange])
        continue
      }
      bodyLines.append(line)
    }

    var ordered: [MarkdownFootnote] = []
    var refNumbers: [String: Int] = [:]
    var outLines: [String] = []
    inFence = false
    for (lineIdx, line) in bodyLines.enumerated() {
      let t = line.trimmingCharacters(in: .whitespaces)
      if t.hasPrefix("```") || t.hasPrefix("~~~") {
        inFence.toggle()
        outLines.append(line)
        continue
      }
      if inFence {
        outLines.append(line)
        continue
      }
      var processed = ""
      var idx = line.startIndex
      while idx < line.endIndex {
        if line[idx...].hasPrefix("^["), let close = line[line.index(idx, offsetBy: 2)...].firstIndex(of: "]") {
          let noteText = String(line[line.index(idx, offsetBy: 2)..<close])
          if !noteText.trimmingCharacters(in: .whitespaces).isEmpty {
            let num = ordered.count + 1
            ordered.append(.init(number: num, text: noteText, refAnchorID: "section-\(lineIdx + 1)"))
            processed += "[［\(num)］](sytime-fn://def/\(num))"
            idx = line.index(after: close)
            continue
          }
        }
        if line[idx...].hasPrefix("[^"), let close = line[line.index(idx, offsetBy: 2)...].firstIndex(of: "]") {
          let key = String(line[line.index(idx, offsetBy: 2)..<close])
          if let noteText = defs[key] {
            let num: Int
            if let existing = refNumbers[key] {
              num = existing
            } else {
              num = ordered.count + 1
              refNumbers[key] = num
              ordered.append(.init(number: num, text: noteText, refAnchorID: "section-\(lineIdx + 1)"))
            }
            processed += "[［\(num)］](sytime-fn://def/\(num))"
            idx = line.index(after: close)
            continue
          }
        }
        processed.append(line[idx])
        idx = line.index(after: idx)
      }
      outLines.append(processed)
    }
    return (outLines.joined(separator: "\n"), ordered)
  }

  static func document(_ source: String) -> MarkdownDocument {
    let stripped = stripFootnotes(source)
    let parsedBlocks = blocks(stripped.body)
    let mappedFootnotes = stripped.footnotes.map { note -> MarkdownFootnote in
      let lineIdx = Int(note.refAnchorID.replacingOccurrences(of: "section-", with: "")) ?? 1
      let zeroBased = max(0, lineIdx - 1)
      let matchedBlockID = parsedBlocks.last(where: { $0.id <= zeroBased })?.id ?? zeroBased
      return MarkdownFootnote(
        number: note.number,
        text: note.text,
        refAnchorID: "section-\(matchedBlockID + 1)"
      )
    }
    return MarkdownDocument(blocks: parsedBlocks, footnotes: mappedFootnotes)
  }

  static func blocks(_ source: String) -> [MarkdownBlock] {
    let lines = source.replacingOccurrences(of: "\r\n", with: "\n").components(separatedBy: "\n")
    var result: [MarkdownBlock] = []
    var i = 0
    while i < lines.count {
      let line = lines[i]
      let t = line.trimmingCharacters(in: .whitespaces)
      if t.isEmpty {
        i += 1
        continue
      }
      let start = i
      if t.hasPrefix("```") || t.hasPrefix("~~~") {
        let delimiter = String(t.prefix(3))
        let language = String(t.dropFirst(3)).trimmingCharacters(in: .whitespaces)
        i += 1
        var code: [String] = []
        while i < lines.count && !lines[i].hasPrefix(delimiter) {
          code.append(lines[i])
          i += 1
        }
        result.append(.init(id: start, text: code.joined(separator: "\n"), kind: .code(language)))
        i += 1
        continue
      }
      if t.hasPrefix("::maintenance") || t.hasPrefix("::ambox") {
        let type = parseAttr("type", in: t) ?? "stub"
        let preset = WikiMaintenancePreset.preset(for: type)
        let title = parseAttr("title", in: t) ?? preset.title
        result.append(.init(id: start, text: preset.defaultBody, kind: .maintenance(preset.type, title)))
        i += 1
        continue
      }
      if t.hasPrefix(":::") || t.hasPrefix("!!! ") || t.hasPrefix("??? ") {
        let isMaintenance = t.hasPrefix(":::maintenance") || t.hasPrefix(":::ambox")
        let folded = t.hasPrefix("???") || t.hasPrefix(":::details")
        let attrTitle = parseAttr("title", in: t)
        let quoted = t.components(separatedBy: "\"")
        let fallbackQuoted = quoted.count > 1 ? quoted[1] : nil
        let directive = t.hasPrefix(":::")
        i += 1
        var body: [String] = []
        while i < lines.count
          && (directive
            ? lines[i].trimmingCharacters(in: .whitespaces) != ":::"
            : (lines[i].hasPrefix("    ") || lines[i].hasPrefix("\t") || lines[i].isEmpty))
        {
          body.append(
            directive ? lines[i] : String(lines[i].dropFirst(lines[i].hasPrefix("\t") ? 1 : 4)))
          i += 1
        }
        if directive && i < lines.count { i += 1 }
        if isMaintenance {
          let type = parseAttr("type", in: t) ?? "stub"
          let preset = WikiMaintenancePreset.preset(for: type)
          let title = attrTitle ?? preset.title
          let content = body.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
          result.append(
            .init(
              id: start,
              text: content.isEmpty ? preset.defaultBody : content,
              kind: .maintenance(preset.type, title)))
        } else {
          let title = attrTitle ?? fallbackQuoted ?? (folded ? "展开阅读" : "提示")
          result.append(
            .init(
              id: start, text: body.joined(separator: "\n"),
              kind: folded ? .details(title) : .note(title)))
        }
        continue
      }
      if let r = t.range(
        of: #"^!\[([^\]]*)\]\((/api/wiki/images/[a-f0-9-]+)\)$"#, options: .regularExpression)
      {
        let image = String(t[r])
        let alt = image.components(separatedBy: "](")[0].dropFirst(2)
        let path = image.components(separatedBy: "](")[1].dropLast()
        result.append(.init(id: start, text: "", kind: .image(String(path), String(alt))))
        i += 1
        continue
      }
      let level = t.prefix { $0 == "#" }.count
      if (1...6).contains(level), t.dropFirst(level).hasPrefix(" ") {
        result.append(.init(id: start, text: String(t.dropFirst(level + 1)), kind: .heading(level)))
        i += 1
        continue
      }
      if ["---", "***", "___"].contains(t) {
        result.append(.init(id: start, text: "", kind: .rule))
        i += 1
        continue
      }
      if i + 1 < lines.count, line.contains("|"),
        lines[i + 1].range(of: #"^\s*\|?\s*:?-{3,}"#, options: .regularExpression) != nil
      {
        var rows = [cells(line)]
        i += 2
        while i < lines.count && lines[i].contains("|") && !lines[i].isEmpty {
          rows.append(cells(lines[i]))
          i += 1
        }
        result.append(.init(id: start, text: "", kind: .table(rows)))
        continue
      }
      if t.hasPrefix(">") {
        result.append(
          .init(
            id: start, text: String(t.dropFirst()).trimmingCharacters(in: .whitespaces),
            kind: .quote))
        i += 1
        continue
      }
      if let r = t.range(of: #"^(?:[-*+] |\d+\. )"#, options: .regularExpression) {
        let marker = String(t[r])
        let text = String(t[r.upperBound...])
        let checked = text.hasPrefix("[x] ") || text.hasPrefix("[X] ")
        if text.hasPrefix("[ ] ") || checked {
          result.append(
            .init(id: start, text: String(text.dropFirst(4)), kind: .list(checked ? "☑" : "☐")))
        } else {
          result.append(
            .init(id: start, text: text, kind: .list(marker.first?.isNumber == true ? marker : "•"))
          )
        }
        i += 1
        continue
      }
      result.append(.init(id: start, text: t, kind: .paragraph))
      i += 1
    }
    return result
  }
  private static func cells(_ line: String) -> [String] {
    var cells = line.components(separatedBy: "|").map { $0.trimmingCharacters(in: .whitespaces) }
    if cells.first == "" { cells.removeFirst() }
    if cells.last == "" { cells.removeLast() }
    return cells
  }

  static func inline(_ source: String, baseURL: URL?, revealSpoilers: Bool = false) -> AttributedString {
    let pattern = #"\[\[([^\]|]+)(?:\|([^\]]+))?\]\]"#
    var text = source
    if let regex = try? NSRegularExpression(pattern: pattern) {
      for match in regex.matches(in: source, range: NSRange(source.startIndex..., in: source))
        .reversed()
      {
        guard let range = Range(match.range, in: source),
          let targetRange = Range(match.range(at: 1), in: source)
        else { continue }
        let target = String(source[targetRange])
        let label = Range(match.range(at: 2), in: source).map { String(source[$0]) } ?? target
        let path = APIClient.path("/wiki.html", query: [Int(target) == nil ? "q" : "id": target])
        text.replaceSubrange(range, with: "[\(label)](\(path))")
      }
    }
    if text.contains("||") {
      return inlineWithSpoilers(text, baseURL: baseURL, revealSpoilers: revealSpoilers)
    }
    return
      (try? AttributedString(
        markdown: text, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace),
        baseURL: baseURL)) ?? AttributedString(text)
  }

  private static func inlineWithSpoilers(
    _ source: String, baseURL: URL?, revealSpoilers: Bool
  ) -> AttributedString {
    let parts = source.components(separatedBy: "||")
    guard parts.count >= 3 else {
      return (try? AttributedString(
        markdown: source, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace),
        baseURL: baseURL)) ?? AttributedString(source)
    }
    var result = AttributedString()
    for (idx, part) in parts.enumerated() {
      if part.isEmpty { continue }
      let isSpoiler = idx % 2 == 1 && idx < parts.count - 1
      var chunk =
        (try? AttributedString(
          markdown: part, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace),
          baseURL: baseURL)) ?? AttributedString(part)
      if isSpoiler {
        chunk.backgroundColor = Color(.label).opacity(revealSpoilers ? 0.16 : 0.92)
        chunk.foregroundColor = revealSpoilers ? Color(.label) : Color(.label).opacity(0.01)
      }
      result += chunk
    }
    return result
  }
}

private struct WikiInlineText: View {
  let source: String
  let baseURL: URL?
  @State private var revealed = false
  var body: some View {
    let hasSpoiler = source.contains("||")
    Text(NativeMarkdown.inline(source, baseURL: baseURL, revealSpoilers: revealed))
      .onTapGesture {
        if hasSpoiler { revealed.toggle() }
      }
      .accessibilityHint(hasSpoiler ? (revealed ? "点击重新隐藏黑幕" : "包含黑幕内容，点击显露") : "")
  }
}

struct NativeMarkdownView: View {
  @Environment(AppModel.self) private var app
  let source: String
  var onScrollToAnchor: ((String) -> Void)? = nil
  var body: some View {
    let doc = NativeMarkdown.document(source)
    VStack(alignment: .leading, spacing: 16) {
      ForEach(doc.blocks) { block in
        blockView(block).id("section-\(block.id + 1)")
      }
      if !doc.footnotes.isEmpty {
        Divider().padding(.top, 4)
        VStack(alignment: .leading, spacing: 8) {
          Text("注释").font(.headline)
          ForEach(doc.footnotes) { note in
            HStack(alignment: .top, spacing: 6) {
              Text("[\(note.number)]").font(.footnote.monospacedDigit()).foregroundStyle(.secondary)
              WikiInlineText(source: note.text, baseURL: app.api.baseURL).font(.footnote)
                .foregroundStyle(.secondary)
              Spacer(minLength: 4)
              if let onScrollToAnchor {
                Button {
                  onScrollToAnchor(note.refAnchorID)
                } label: {
                  Image(systemName: "arrow.uturn.up")
                    .font(.caption)
                }
                .buttonStyle(.plain)
                .foregroundStyle(.tint)
                .accessibilityLabel("返回注释 \(note.number) 正文位置")
              }
            }
            .id("footnote-\(note.number)")
          }
        }
      }
    }.frame(maxWidth: .infinity, alignment: .leading)
      .textSelection(.enabled)
      .environment(
        \.openURL,
        OpenURLAction { url in
          if url.scheme == "sytime-fn", url.host == "def",
            let num = Int(url.lastPathComponent)
          {
            onScrollToAnchor?("footnote-\(num)")
            return .handled
          }
          if url.host == app.api.baseURL?.host || url.scheme == "sytime" || url.host == nil,
            let route = AppRoute.parse(url)
          {
            app.pendingRoute = route
            return .handled
          }
          return ["https", "http"].contains(url.scheme ?? "") ? .systemAction : .discarded
        })
  }
  private func maintenanceTint(_ type: String) -> Color {
    switch type {
    case "citation": .orange
    case "outdated": .indigo
    case "verify": .red
    case "wip": .accentColor
    case "cleanup": .purple
    default: .yellow
    }
  }
  @ViewBuilder private func blockView(_ b: MarkdownBlock) -> some View {
    switch b.kind {
    case .heading(let level):
      Text(NativeMarkdown.inline(b.text, baseURL: app.api.baseURL)).font(
        level == 1 ? .title.bold() : level == 2 ? .title2.bold() : .headline
      ).padding(.top, 8).accessibilityAddTraits(.isHeader)
    case .paragraph:
      WikiInlineText(source: b.text, baseURL: app.api.baseURL).lineSpacing(5)
    case .quote:
      WikiInlineText(source: b.text, baseURL: app.api.baseURL).foregroundStyle(.secondary)
        .padding(.leading, 14).overlay(alignment: .leading) {
          Rectangle().fill(.tint.opacity(0.5)).frame(width: 3)
        }
    case .list(let marker):
      HStack(alignment: .top, spacing: 10) {
        Text(marker).foregroundStyle(.secondary)
        WikiInlineText(source: b.text, baseURL: app.api.baseURL)
      }
    case .code(let language):
      VStack(alignment: .leading, spacing: 10) {
        HStack {
          Text(language).font(.caption).foregroundStyle(.secondary)
          Spacer()
          Button("复制代码", systemImage: "doc.on.doc") {
            UIPasteboard.general.string = b.text
            app.notice = "代码已复制"
          }.font(.caption)
        }
        ScrollView(.horizontal) {
          Text(b.text).font(.system(.callout, design: .monospaced)).fixedSize(
            horizontal: true, vertical: false)
        }
      }.padding().background(.quaternary, in: .rect(cornerRadius: 14))
    case .image(let path, let alt):
      VStack(alignment: .leading) {
        RemotePicture(path: path, fit: true, label: alt).frame(maxHeight: 420)
        if !alt.isEmpty { Text(alt).font(.caption).foregroundStyle(.secondary) }
      }
    case .table(let rows):
      ScrollView(.horizontal) {
        Grid(alignment: .leading, horizontalSpacing: 18, verticalSpacing: 12) {
          ForEach(rows.indices, id: \.self) { index in
            GridRow {
              ForEach(rows[index].indices, id: \.self) { column in
                Text(NativeMarkdown.inline(rows[index][column], baseURL: app.api.baseURL))
                  .fontWeight(index == 0 ? .semibold : .regular).frame(
                    minWidth: 100, maxWidth: 300, alignment: .leading)
              }
            }
            Divider()
          }
        }.padding()
      }.background(.quaternary.opacity(0.4), in: .rect(cornerRadius: 12)).accessibilityLabel("表格")
    case .details(let title):
      DisclosureGroup(title) { AnyView(NativeMarkdownView(source: b.text)).padding(.top, 10) }
        .padding().background(.quaternary.opacity(0.4), in: .rect(cornerRadius: 14))
    case .note(let title):
      VStack(alignment: .leading, spacing: 10) {
        Label(title, systemImage: "info.circle").font(.headline)
        AnyView(NativeMarkdownView(source: b.text))
      }.padding().background(.tint.opacity(0.08), in: .rect(cornerRadius: 14))
    case .maintenance(let type, let title):
      let preset = WikiMaintenancePreset.preset(for: type)
      let tint = maintenanceTint(preset.type)
      HStack(alignment: .top, spacing: 12) {
        Image(systemName: preset.icon).font(.headline).foregroundStyle(tint)
          .frame(width: 28, height: 28)
          .background(tint.opacity(0.14), in: .rect(cornerRadius: 8))
        VStack(alignment: .leading, spacing: 4) {
          Text(title).font(.subheadline.bold())
          WikiInlineText(source: b.text, baseURL: app.api.baseURL).font(.footnote)
            .foregroundStyle(.secondary)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(14)
      .background(.quaternary.opacity(0.45), in: .rect(cornerRadius: 12))
      .overlay(alignment: .leading) {
        RoundedRectangle(cornerRadius: 2).fill(tint).frame(width: 4).padding(.vertical, 6)
      }
    case .rule: Divider()
    }
  }
}

struct NativeTextDiff: View {
  let before: String
  let after: String
  var body: some View {
    let old = before.components(separatedBy: "\n")
    let new = after.components(separatedBy: "\n")
    let changes = new.difference(from: old)
    VStack(alignment: .leading, spacing: 8) {
      Text("− 删除的行 · + 新增的行").font(.caption).foregroundStyle(.secondary)
      if changes.isEmpty { Text("正文没有变化").foregroundStyle(.secondary) }
      ForEach(Array(changes.enumerated()), id: \.offset) { _, change in
        switch change {
        case .remove(let offset, let text, _):
          Text("− \(offset + 1)  \(text)").foregroundStyle(.red).frame(
            maxWidth: .infinity, alignment: .leading
          ).padding(6).background(.red.opacity(0.06))
        case .insert(let offset, let text, _):
          Text("+ \(offset + 1)  \(text)").foregroundStyle(.green).frame(
            maxWidth: .infinity, alignment: .leading
          ).padding(6).background(.green.opacity(0.06))
        }
      }
    }.font(.system(.footnote, design: .monospaced)).textSelection(.enabled)
  }
}

import PhotosUI
import SwiftUI

private let wikiNewEntryTemplate = """
  ## 正文

  在这里介绍词条的背景、内容或使用指南。

  ## 参考资料

  <!-- 在这里添加参考资料，例如：- [资料名称](https://example.com)。此模板可自由修改或删除。 -->
  """

private func wikiFolderLabel(_ folders: [JSONValue], folderID: String) -> String {
  guard !folderID.isEmpty, let target = folders.first(where: { $0.id == folderID }) else {
    return "根目录（顶层词条）"
  }
  if !target["parent_id"].isNull,
    let parent = folders.first(where: { $0.id == target["parent_id"].string })
  {
    return "\(parent["name"].string) / \(target["name"].string)"
  }
  return target["name"].string
}

private func wikiResolveHomeID(_ data: JSONValue) -> Int? {
  if !data["home_entry_id"].isNull, data["home_entry_id"].int > 0 {
    return data["home_entry_id"].int
  }
  let entries = data["entries"].array
  if let welcome = entries.first(where: {
    $0["title"].string == "欢迎来到苏州中学" && $0["folder_id"].isNull
  }) {
    return welcome["id"].int
  }
  if let welcome = entries.first(where: { $0["title"].string == "欢迎来到苏州中学" }) {
    return welcome["id"].int
  }
  if let firstRoot = entries.first(where: { $0["folder_id"].isNull }) {
    return firstRoot["id"].int
  }
  return nil
}

struct WikiView: View {
  @Environment(AppModel.self) private var app
  @Environment(\.horizontalSizeClass) private var horizontalSizeClass
  var initialQuery = ""
  @State private var selectedEntryID: Int?
  @State private var showDirectory = false
  @State private var showDesktopSidebar = true
  @State private var directoryStartsSearch = false
  @State private var editingNew = false
  @State private var directoryRevision = 0

  var body: some View {
    Group {
      if !initialQuery.isEmpty {
        WikiSearchFallbackView(
          initialQuery: initialQuery,
          onSelectEntry: { id in selectedEntryID = id }
        )
      } else {
        APIContent(path: "/api/wiki", authenticated: false) { data in
          let homeID = wikiResolveHomeID(data)
          if let activeID = selectedEntryID ?? homeID {
            WikiAdaptiveWorkspace(
              activeID: activeID,
              isRegular: horizontalSizeClass == .regular,
              showDesktopSidebar: $showDesktopSidebar,
              directoryRevision: directoryRevision,
              onSelectEntry: { id in selectedEntryID = id },
              onOpenMobileDirectory: { startSearch in
                directoryStartsSearch = startSearch
                showDirectory = true
              },
              onCreateNew: { editingNew = true }
            )
          } else {
            WikiSearchFallbackView(
              initialQuery: "",
              onSelectEntry: { id in selectedEntryID = id }
            )
          }
        }
        .id(directoryRevision)
        .sheet(isPresented: $showDirectory) {
          WikiDirectorySheet(
            currentEntryID: selectedEntryID,
            focusSearchOnAppear: directoryStartsSearch,
            onSelectEntry: { id in
              selectedEntryID = id
              showDirectory = false
            },
            onCreateNew: {
              showDirectory = false
              editingNew = true
            }
          )
        }
        .fullScreenCover(isPresented: $editingNew, onDismiss: { directoryRevision += 1 }) {
          NavigationStack { WikiEditor(entry: .null) }
        }
      }
    }
    .navigationTitle("校园 Wiki")
    .navigationBarTitleDisplayMode(.inline)
  }
}

struct WikiEntryView: View {
  @Environment(\.horizontalSizeClass) private var horizontalSizeClass
  let id: Int
  @State private var currentID: Int?
  @State private var showDirectory = false
  @State private var showDesktopSidebar = true
  @State private var directoryStartsSearch = false
  @State private var editingNew = false
  @State private var directoryRevision = 0

  private var activeID: Int { currentID ?? id }

  var body: some View {
    WikiAdaptiveWorkspace(
      activeID: activeID,
      isRegular: horizontalSizeClass == .regular,
      showDesktopSidebar: $showDesktopSidebar,
      directoryRevision: directoryRevision,
      onSelectEntry: { nextID in currentID = nextID },
      onOpenMobileDirectory: { startSearch in
        directoryStartsSearch = startSearch
        showDirectory = true
      },
      onCreateNew: { editingNew = true }
    )
    .navigationTitle("校园 Wiki")
    .navigationBarTitleDisplayMode(.inline)
    .sheet(isPresented: $showDirectory) {
      WikiDirectorySheet(
        currentEntryID: activeID,
        focusSearchOnAppear: directoryStartsSearch,
        onSelectEntry: { nextID in
          currentID = nextID
          showDirectory = false
        },
        onCreateNew: {
          showDirectory = false
          editingNew = true
        }
      )
    }
    .fullScreenCover(isPresented: $editingNew, onDismiss: { directoryRevision += 1 }) {
      NavigationStack { WikiEditor(entry: .null) }
    }
  }
}

private struct WikiAdaptiveWorkspace: View {
  let activeID: Int
  let isRegular: Bool
  @Binding var showDesktopSidebar: Bool
  let directoryRevision: Int
  let onSelectEntry: (Int) -> Void
  let onOpenMobileDirectory: (Bool) -> Void
  let onCreateNew: () -> Void

  var body: some View {
    if isRegular {
      GeometryReader { geo in
        let sidebarWidth: CGFloat = geo.size.width >= 1024 ? 260 : 220
        let showInlineOutline = geo.size.width >= 760
        HStack(spacing: 0) {
          if showDesktopSidebar {
            WikiDirectorySidebar(
              currentEntryID: activeID,
              onSelectEntry: onSelectEntry,
              onCreateNew: onCreateNew
            )
            .id(directoryRevision)
            .frame(width: sidebarWidth)
            Divider()
          }
          WikiArticleReader(
            entryID: activeID,
            isRegularLayout: true,
            showInlineOutline: showInlineOutline,
            onSelectEntry: onSelectEntry,
            onOpenDirectory: onOpenMobileDirectory,
            onToggleDesktopSidebar: {
              withAnimation(.easeInOut(duration: 0.2)) {
                showDesktopSidebar.toggle()
              }
            }
          )
          .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
      }
    } else {
      WikiArticleReader(
        entryID: activeID,
        isRegularLayout: false,
        showInlineOutline: false,
        onSelectEntry: onSelectEntry,
        onOpenDirectory: onOpenMobileDirectory,
        onToggleDesktopSidebar: nil
      )
    }
  }
}

private struct WikiArticleReader: View {
  @Environment(AppModel.self) private var app
  let entryID: Int
  let isRegularLayout: Bool
  let showInlineOutline: Bool
  let onSelectEntry: (Int) -> Void
  let onOpenDirectory: (Bool) -> Void
  let onToggleDesktopSidebar: (() -> Void)?

  @State private var editing = false
  @State private var revision = 0
  @State private var showOutlineSheet = false

  var body: some View {
    APIContent(path: "/api/wiki/entries/\(entryID)", authenticated: false) { data in
      let entry = data["entry"]
      let headings = NativeMarkdown.document(entry["markdown"].string).blocks.compactMap { block -> (Int, String, Int)? in
        if case .heading(let level) = block.kind {
          return (block.id, block.text, level)
        }
        return nil
      }
      let autoLocked = entry["auto_locked"].flag
      let manualLocked = entry["manual_locked"].flag
      let canEdit = !autoLocked && (!manualLocked || app.isOperator)

      ScrollViewReader { reader in
        HStack(alignment: .top, spacing: 0) {
          ScrollView {
            VStack(alignment: .leading, spacing: 20) {
              if !entry["path"].array.isEmpty {
                Text(entry["path"].array.map { $0["name"].string }.joined(separator: " › "))
                  .font(.subheadline)
                  .foregroundStyle(.tint)
              }
              Text(entry["title"].string)
                .font(.largeTitle.bold())
              if !entry["aliases"].array.isEmpty {
                Text("别名：" + entry["aliases"].array.map(\.string).joined(separator: "、"))
                  .font(.subheadline)
                  .foregroundStyle(.secondary)
              }
              Text("最近审核通过：\(SytimeDate.display(entry["updated_at"]))")
                .font(.caption)
                .foregroundStyle(.secondary)

              if manualLocked || autoLocked {
                Label(
                  autoLocked
                    ? "该词条的修改正在审核中，暂不可发起新的编辑申请"
                    : entry.text("lock_reason", "词条已被管理员手动锁定"),
                  systemImage: "lock"
                )
                .font(.callout)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(12)
                .background(.quaternary, in: .rect(cornerRadius: 12))
              }

              NativeMarkdownView(
                source: entry["markdown"].string,
                onScrollToAnchor: { anchor in
                  withAnimation(.easeInOut(duration: 0.25)) {
                    reader.scrollTo(anchor, anchor: .center)
                  }
                }
              )

              if !entry["sources"].array.isEmpty {
                Divider()
                Text("参考来源").font(.headline)
                ForEach(entry["sources"].array, id: \.self) { source in
                  if let url = URL(string: source.string),
                    ["http", "https"].contains(url.scheme ?? "")
                  {
                    Link(source.string, destination: url).font(.footnote)
                  }
                }
              }

              if !entry["contributors"].array.isEmpty {
                Divider()
                Text("共同贡献").font(.headline)
                ForEach(entry["contributors"].array, id: \.self) { person in
                  NavigationLink(value: AppRoute.profile(person["user_id"].int)) {
                    PersonLabel(user: person)
                  }
                }
              }

              Divider()

              HStack(spacing: 12) {
                NavigationLink {
                  WikiHistoryView(entry: entry)
                } label: {
                  Label("修订历史", systemImage: "clock.arrow.circlepath")
                    .font(.subheadline)
                }
                .buttonStyle(.bordered)

                if app.isStaff {
                  NavigationLink {
                    WikiEntryManagement(entry: entry)
                  } label: {
                    Label("管理词条", systemImage: "gearshape")
                      .font(.subheadline)
                  }
                  .buttonStyle(.bordered)
                }
              }

              if !data["previous"].isNull || !data["next"].isNull {
                VStack(spacing: 10) {
                  if !data["previous"].isNull {
                    Button {
                      onSelectEntry(data["previous"]["id"].int)
                    } label: {
                      HStack {
                        Image(systemName: "arrow.left")
                        VStack(alignment: .leading, spacing: 2) {
                          Text("上一篇").font(.caption).foregroundStyle(.secondary)
                          Text(data["previous"]["title"].string).font(.subheadline.weight(.medium))
                        }
                        Spacer()
                      }
                      .padding(12)
                      .background(Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: 12))
                    }
                    .buttonStyle(.plain)
                  }
                  if !data["next"].isNull {
                    Button {
                      onSelectEntry(data["next"]["id"].int)
                    } label: {
                      HStack {
                        Spacer()
                        VStack(alignment: .trailing, spacing: 2) {
                          Text("下一篇").font(.caption).foregroundStyle(.secondary)
                          Text(data["next"]["title"].string).font(.subheadline.weight(.medium))
                        }
                        Image(systemName: "arrow.right")
                      }
                      .padding(12)
                      .background(Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: 12))
                    }
                    .buttonStyle(.plain)
                  }
                }
              }
            }
            .padding(isRegularLayout ? 28 : 20)
            .frame(maxWidth: 850, alignment: .leading)
            .frame(maxWidth: .infinity)
          }

          if isRegularLayout && showInlineOutline && !headings.isEmpty {
            Divider()
            ScrollView {
              VStack(alignment: .leading, spacing: 8) {
                Text("本页大纲")
                  .font(.footnote.weight(.semibold))
                  .foregroundStyle(.secondary)
                  .padding(.bottom, 4)
                ForEach(headings, id: \.0) { blockID, headingTitle, level in
                  Button {
                    withAnimation(.easeInOut(duration: 0.25)) {
                      reader.scrollTo("section-\(blockID + 1)", anchor: .top)
                    }
                  } label: {
                    Text(headingTitle)
                      .font(level <= 2 ? .subheadline.weight(.medium) : .caption)
                      .foregroundStyle(.primary)
                      .multilineTextAlignment(.leading)
                      .frame(maxWidth: .infinity, alignment: .leading)
                      .padding(.leading, CGFloat(max(0, level - 2)) * 12)
                      .padding(.vertical, 3)
                  }
                  .buttonStyle(.plain)
                }
              }
              .padding(16)
            }
            .frame(width: 204)
            .background(Color(.systemGroupedBackground).opacity(0.45))
          }
        }
        .safeAreaInset(edge: .top, spacing: 0) {
          if !isRegularLayout {
            HStack(spacing: 4) {
              Button {
                onOpenDirectory(false)
              } label: {
                Label("百科目录", systemImage: "book.pages")
                  .font(.subheadline.weight(.medium))
                  .padding(.horizontal, 8)
                  .padding(.vertical, 6)
                  .contentShape(Rectangle())
              }
              .buttonStyle(.plain)
              .foregroundStyle(.primary)

              Spacer(minLength: 4)

              Button {
                onOpenDirectory(true)
              } label: {
                Label("搜索", systemImage: "magnifyingglass")
                  .font(.subheadline.weight(.medium))
                  .padding(.horizontal, 8)
                  .padding(.vertical, 6)
                  .contentShape(Rectangle())
              }
              .buttonStyle(.plain)
              .foregroundStyle(.primary)

              if !headings.isEmpty {
                Button {
                  showOutlineSheet = true
                } label: {
                  Label("本页大纲", systemImage: "list.bullet.indent")
                    .font(.subheadline.weight(.medium))
                    .padding(.horizontal, 8)
                    .padding(.vertical, 6)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .foregroundStyle(.primary)
              }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 4)
            .background(.bar)
            .overlay(alignment: .bottom) { Divider() }
          }
        }
        .toolbar {
          if isRegularLayout, let onToggleDesktopSidebar {
            ToolbarItem(placement: .topBarLeading) {
              Button("切换目录", systemImage: "sidebar.left", action: onToggleDesktopSidebar)
            }
          }
          if isRegularLayout && !showInlineOutline && !headings.isEmpty {
            ToolbarItem(placement: .topBarTrailing) {
              Button("本页大纲", systemImage: "list.bullet.indent") {
                showOutlineSheet = true
              }
            }
          }
          if app.isStudent {
            ToolbarItem(placement: .topBarTrailing) {
              Button("编辑此页", systemImage: "pencil") {
                if canEdit {
                  editing = true
                } else {
                  if manualLocked && autoLocked {
                    app.notice = "暂时无法编辑：词条已手动锁定（\(entry["lock_reason"].string)），且同时有一条修改正在等待审核"
                  } else if manualLocked {
                    app.notice = "暂时无法编辑：词条已手动锁定（\(entry["lock_reason"].string)）"
                  } else {
                    app.notice = "暂时无法编辑：该词条的修改正在审核中，审核完成后即可重新编辑"
                  }
                }
              }
            }
          }
        }
        .sheet(isPresented: $showOutlineSheet) {
          NavigationStack {
            List(headings, id: \.0) { blockID, headingTitle, level in
              Button {
                showOutlineSheet = false
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
                  withAnimation { reader.scrollTo("section-\(blockID + 1)", anchor: .top) }
                }
              } label: {
                Text(headingTitle)
                  .font(level <= 2 ? .body.weight(.medium) : .subheadline)
                  .foregroundStyle(.primary)
                  .padding(.leading, CGFloat(max(0, level - 2)) * 14)
              }
            }
            .navigationTitle("本页大纲")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
              ToolbarItem(placement: .cancellationAction) {
                Button("关闭") { showOutlineSheet = false }
              }
            }
          }
          .presentationDetents([.medium, .large])
        }
        .fullScreenCover(isPresented: $editing, onDismiss: { revision += 1 }) {
          NavigationStack { WikiEditor(entry: entry) }
        }
      }
    }
    .id("\(entryID):\(revision)")
  }
}

private struct WikiDirectorySidebar: View {
  @Environment(AppModel.self) private var app
  let currentEntryID: Int?
  let onSelectEntry: (Int) -> Void
  let onCreateNew: () -> Void

  @State private var query = ""
  @State private var debouncedQuery = ""
  @State private var expandedFolders: Set<Int> = []
  @State private var didInitExpanded = false

  var body: some View {
    VStack(spacing: 0) {
      HStack(spacing: 6) {
        Image(systemName: "magnifyingglass")
          .font(.subheadline)
          .foregroundStyle(.secondary)
        TextField("搜索百科（支持拼音）", text: $query)
          .font(.subheadline)
          .textFieldStyle(.plain)
          .autocorrectionDisabled()
        if !query.isEmpty {
          Button {
            query = ""
            debouncedQuery = ""
          } label: {
            Image(systemName: "xmark.circle.fill")
              .foregroundStyle(.secondary)
          }
          .buttonStyle(.plain)
        }
      }
      .padding(.horizontal, 10)
      .padding(.vertical, 8)
      .background(Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: 9))
      .padding(.horizontal, 12)
      .padding(.vertical, 10)

      Divider()

      APIContent(
        path: APIClient.path("/api/wiki", query: debouncedQuery.isEmpty ? [:] : ["q": debouncedQuery]),
        authenticated: false
      ) { data in
        let folders = data["folders"].array
        let entries = data["entries"].array

        List {
          if debouncedQuery.isEmpty {
            Section {
              if app.isStudent {
                Button {
                  onCreateNew()
                } label: {
                  Label("新建词条", systemImage: "square.and.pencil")
                    .font(.subheadline.weight(.medium))
                }
              }
              Button {
                Task {
                  do {
                    let value = try await app.api.request("/api/wiki/random", authenticated: false)
                    if value["id"].int > 0 { onSelectEntry(value["id"].int) }
                  } catch {
                    app.notice = error.localizedDescription
                  }
                }
              } label: {
                Label("随便看看", systemImage: "shuffle")
                  .font(.subheadline)
              }
            }

            let rootEntries = entries.filter { $0["folder_id"].isNull }
            if !rootEntries.isEmpty {
              Section {
                ForEach(rootEntries) { item in
                  sidebarEntryRow(item)
                }
              }
            }

            let topFolders = folders.filter { $0["parent_id"].isNull }
            if !topFolders.isEmpty {
              Section("百科分区") {
                ForEach(topFolders) { folder in
                  sidebarFolderBranch(folder, allFolders: folders, allEntries: entries)
                }
              }
            }
          } else {
            Section("“\(debouncedQuery)”的搜索结果") {
              if entries.isEmpty {
                Text("未找到相关词条").font(.footnote).foregroundStyle(.secondary)
              } else {
                ForEach(entries) { entry in
                  Button {
                    onSelectEntry(entry["id"].int)
                  } label: {
                    VStack(alignment: .leading, spacing: 4) {
                      Text(entry["title"].string)
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(.primary)
                      let crumb = entry["path"].array.map { $0["name"].string }.joined(separator: " / ")
                      Text(crumb.isEmpty ? "根目录" : crumb)
                        .font(.caption)
                        .foregroundStyle(.tint)
                    }
                    .padding(.vertical, 2)
                  }
                }
              }
            }
          }
        }
        .listStyle(.sidebar)
        .onAppear {
          guard !didInitExpanded else { return }
          didInitExpanded = true
          if let currentEntryID,
            let current = entries.first(where: { $0["id"].int == currentEntryID })
          {
            for folder in current["path"].array {
              expandedFolders.insert(folder["id"].int)
            }
          }
        }
        .onChange(of: currentEntryID) { _, nextID in
          if let nextID, let current = entries.first(where: { $0["id"].int == nextID }) {
            for folder in current["path"].array {
              expandedFolders.insert(folder["id"].int)
            }
          }
        }
      }
    }
    .background(Color(.systemGroupedBackground))
    .task(id: query) {
      do {
        try await Task.sleep(for: .milliseconds(220))
        debouncedQuery = query.trimmingCharacters(in: .whitespacesAndNewlines)
      } catch {}
    }
  }

  private func sidebarEntryRow(_ item: JSONValue) -> some View {
    let active = item["id"].int == currentEntryID
    return Button {
      onSelectEntry(item["id"].int)
    } label: {
      HStack {
        Text(item["title"].string)
          .font(.subheadline)
          .foregroundStyle(active ? Color.accentColor : Color.primary)
          .fontWeight(active ? .semibold : .regular)
        Spacer()
      }
    }
    .listRowBackground(active ? Color.accentColor.opacity(0.12) : Color.clear)
  }

  private func sidebarFolderBranch(
    _ folder: JSONValue, allFolders: [JSONValue], allEntries: [JSONValue]
  ) -> AnyView {
    let fid = folder["id"].int
    let childEntries = allEntries.filter { $0["folder_id"].int == fid }
    let subFolders = allFolders.filter { $0["parent_id"].int == fid }
    let binding = Binding<Bool>(
      get: { expandedFolders.contains(fid) },
      set: { isOpen in
        if isOpen { expandedFolders.insert(fid) } else { expandedFolders.remove(fid) }
      }
    )
    return AnyView(
      DisclosureGroup(isExpanded: binding) {
        if childEntries.isEmpty && subFolders.isEmpty {
          Text("暂无公开词条").font(.caption).foregroundStyle(.secondary)
        } else {
          ForEach(childEntries) { entry in
            sidebarEntryRow(entry)
          }
          ForEach(subFolders) { sub in
            sidebarFolderBranch(sub, allFolders: allFolders, allEntries: allEntries)
          }
        }
      } label: {
        HStack(spacing: 6) {
          Text(folder["name"].string)
            .font(.subheadline.weight(.medium))
          Spacer()
          Text("\(folder["count"].int)")
            .font(.caption2)
            .foregroundStyle(.secondary)
        }
      }
    )
  }
}

private struct WikiDirectorySheet: View {
  @Environment(AppModel.self) private var app
  @Environment(\.dismiss) private var dismiss
  let currentEntryID: Int?
  var focusSearchOnAppear = false
  let onSelectEntry: (Int) -> Void
  let onCreateNew: () -> Void

  @State private var query = ""
  @State private var debouncedQuery = ""
  @State private var expandedFolders: Set<Int> = []
  @State private var didInitExpanded = false

  var body: some View {
    NavigationStack {
      APIContent(
        path: APIClient.path("/api/wiki", query: debouncedQuery.isEmpty ? [:] : ["q": debouncedQuery]),
        authenticated: false
      ) { data in
        let folders = data["folders"].array
        let entries = data["entries"].array

        List {
          if debouncedQuery.isEmpty {
            Section {
              if app.isStudent {
                Button {
                  onCreateNew()
                } label: {
                  Label("新建词条", systemImage: "square.and.pencil")
                    .font(.body.weight(.medium))
                }
              }
              Button {
                Task {
                  do {
                    let value = try await app.api.request("/api/wiki/random", authenticated: false)
                    if value["id"].int > 0 { onSelectEntry(value["id"].int) }
                  } catch {
                    app.notice = error.localizedDescription
                  }
                }
              } label: {
                Label("随便看看", systemImage: "shuffle")
              }
            }

            let rootEntries = entries.filter { $0["folder_id"].isNull }
            if !rootEntries.isEmpty {
              Section {
                ForEach(rootEntries) { item in
                  directoryEntryRow(item)
                }
              }
            }

            let topFolders = folders.filter { $0["parent_id"].isNull }
            if !topFolders.isEmpty {
              Section("百科分区") {
                ForEach(topFolders) { folder in
                  folderBranch(folder, allFolders: folders, allEntries: entries)
                }
              }
            }
          } else {
            Section("“\(debouncedQuery)”的搜索结果") {
              if entries.isEmpty {
                ContentUnavailableView(
                  "未找到相关词条",
                  systemImage: "magnifyingglass",
                  description: Text("试试其他关键词、别名或拼音首字母。")
                )
              } else {
                ForEach(entries) { entry in
                  Button {
                    onSelectEntry(entry["id"].int)
                  } label: {
                    VStack(alignment: .leading, spacing: 5) {
                      Text(entry["title"].string).font(.headline).foregroundStyle(.primary)
                      let crumb = entry["path"].array.map { $0["name"].string }.joined(separator: " / ")
                      Text(crumb.isEmpty ? "根目录" : crumb).font(.caption).foregroundStyle(.tint)
                      if !entry["snippet"].string.isEmpty {
                        Text(entry["snippet"].string)
                          .font(.subheadline)
                          .foregroundStyle(.secondary)
                          .lineLimit(2)
                      }
                    }
                    .padding(.vertical, 3)
                  }
                }
              }
            }
          }
        }
        .onAppear {
          guard !didInitExpanded else { return }
          didInitExpanded = true
          if let currentEntryID,
            let current = entries.first(where: { $0["id"].int == currentEntryID })
          {
            for folder in current["path"].array {
              expandedFolders.insert(folder["id"].int)
            }
          }
        }
      }
      .navigationTitle("百科目录")
      .navigationBarTitleDisplayMode(.inline)
      .searchable(
        text: $query,
        placement: .navigationBarDrawer(displayMode: .always),
        prompt: "搜索标题、别名、正文或拼音"
      )
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("关闭") { dismiss() }
        }
      }
      .task(id: query) {
        do {
          try await Task.sleep(for: .milliseconds(220))
          debouncedQuery = query.trimmingCharacters(in: .whitespacesAndNewlines)
        } catch {}
      }
    }
  }

  private func directoryEntryRow(_ item: JSONValue) -> some View {
    let active = item["id"].int == currentEntryID
    return Button {
      onSelectEntry(item["id"].int)
    } label: {
      HStack {
        Text(item["title"].string)
          .foregroundStyle(active ? Color.accentColor : Color.primary)
          .fontWeight(active ? .semibold : .regular)
        Spacer()
        if active {
          Image(systemName: "checkmark")
            .font(.caption.weight(.semibold))
            .foregroundStyle(Color.accentColor)
        }
      }
    }
  }

  private func folderBranch(
    _ folder: JSONValue, allFolders: [JSONValue], allEntries: [JSONValue]
  ) -> AnyView {
    let fid = folder["id"].int
    let childEntries = allEntries.filter { $0["folder_id"].int == fid }
    let subFolders = allFolders.filter { $0["parent_id"].int == fid }
    let binding = Binding<Bool>(
      get: { expandedFolders.contains(fid) },
      set: { isOpen in
        if isOpen { expandedFolders.insert(fid) } else { expandedFolders.remove(fid) }
      }
    )
    return AnyView(
      DisclosureGroup(isExpanded: binding) {
        if childEntries.isEmpty && subFolders.isEmpty {
          Text("暂无公开词条").font(.footnote).foregroundStyle(.secondary)
        } else {
          ForEach(childEntries) { entry in
            directoryEntryRow(entry)
          }
          ForEach(subFolders) { sub in
            folderBranch(sub, allFolders: allFolders, allEntries: allEntries)
          }
        }
      } label: {
        HStack(spacing: 8) {
          Image(systemName: "folder")
            .foregroundStyle(.secondary)
          Text(folder["name"].string)
            .fontWeight(.medium)
          Spacer()
          Text("\(folder["count"].int)")
            .font(.caption)
            .foregroundStyle(.secondary)
        }
      }
    )
  }
}

private struct WikiSearchFallbackView: View {
  @Environment(AppModel.self) private var app
  var initialQuery = ""
  let onSelectEntry: (Int) -> Void

  @State private var query = ""
  @State private var search = ""
  @State private var folder = ""
  @State private var editing = false

  var body: some View {
    APIContent(
      path: APIClient.path("/api/wiki", query: ["q": search, "folder": folder]),
      authenticated: false
    ) { data in
      List {
        Section {
          Picker("百科目录", selection: $folder) {
            Text("全部分区（\(data["total"].int)）").tag("")
            ForEach(data["folders"].array) { item in
              Text(
                "\(item["parent_id"].isNull ? "" : "　")\(item["name"].string)（\(item["count"].int)）"
              ).tag(item.id)
            }
          }
        }
        Section(search.isEmpty ? "公开词条" : "搜索结果") {
          if data["entries"].array.isEmpty {
            Text("此处暂无公开词条。可清除搜索或返回全部分区。").foregroundStyle(.secondary)
          }
          ForEach(data["entries"].array) { entry in
            NavigationLink(value: AppRoute.wikiEntry(entry["id"].int)) {
              VStack(alignment: .leading, spacing: 6) {
                Text(entry["title"].string).font(.headline)
                let path = entry["path"].array.map { $0["name"].string }.joined(separator: " › ")
                if !path.isEmpty {
                  Text(path).font(.caption).foregroundStyle(.tint)
                }
                Text(entry["snippet"].string).font(.subheadline).foregroundStyle(.secondary)
                  .lineLimit(3)
              }
              .padding(.vertical, 4)
            }
          }
        }
      }
    }
    .searchable(text: $query, prompt: "标题、别名、内容或拼音")
    .toolbar {
      if app.isStudent {
        Button("新建词条", systemImage: "square.and.pencil") { editing = true }
      }
    }
    .fullScreenCover(isPresented: $editing) { NavigationStack { WikiEditor(entry: .null) } }
    .task {
      query = initialQuery
      search = initialQuery
    }
    .task(id: query) {
      do {
        try await Task.sleep(for: .milliseconds(250))
        search = query
      } catch {}
    }
  }
}

struct WikiEditor: View {
  @Environment(AppModel.self) private var app
  @Environment(\.dismiss) private var dismiss
  @Environment(\.horizontalSizeClass) private var horizontalSizeClass
  let entry: JSONValue

  @State private var title = ""
  @State private var folder = ""
  @State private var markdown = ""
  @State private var aliases = ""
  @State private var summary = ""
  @State private var images: [JSONValue] = []
  @State private var folders: [JSONValue] = []
  @State private var mode = 0
  @State private var regularMode = 0 // 0 = split, 1 = edit, 2 = preview
  @State private var showSettings = false
  @State private var showSubmitSheet = false
  @State private var saving = false
  @State private var uploadingImage = false
  @State private var photoSelection: PhotosPickerItem?
  @State private var discard = false
  @State private var initialized = false
  @State private var error: String?
  @State private var conflictID: Int?
  @State private var baseRevision: JSONValue = .null

  private var isRegular: Bool { horizontalSizeClass == .regular }
  private var isNew: Bool { entry.isNull }
  private var draftKey: String { "wikiDraft:\(app.origin):\(app.user.id):\(isNew ? "new" : entry.id)" }
  private var draft: JSONValue {
    .object([
      "title": .string(title),
      "folder_id": .string(folder),
      "markdown": .string(markdown),
      "aliases": .string(aliases),
      "summary": .string(summary),
      "images": .array(images),
      "base_revision_id": baseRevision,
    ])
  }

  var body: some View {
    VStack(spacing: 0) {
      if isRegular {
        VStack(spacing: 10) {
          HStack(spacing: 12) {
            TextField("输入词条标题…", text: $title)
              .font(.title3.weight(.semibold))
              .padding(.horizontal, 12)
              .padding(.vertical, 8)
              .background(Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: 9))

            Picker("归属位置", selection: $folder) {
              Text("根目录（顶层词条）").tag("")
              ForEach(folders.filter { $0["parent_id"].isNull }) { top in
                Text(top["name"].string).tag(top.id)
                ForEach(folders.filter { $0["parent_id"].int == top["id"].int }) { sub in
                  Text("\(top["name"].string) / \(sub["name"].string)").tag(sub.id)
                }
              }
            }
            .pickerStyle(.menu)
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: 9))

            TextField("别名（逗号分隔，选填）", text: $aliases)
              .font(.subheadline)
              .frame(maxWidth: 220)
              .padding(.horizontal, 10)
              .padding(.vertical, 8)
              .background(Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: 9))

            templateMenu

            Picker("视图模式", selection: $regularMode) {
              Text("分栏").tag(0)
              Text("编辑").tag(1)
              Text("预览").tag(2)
            }
            .pickerStyle(.segmented)
            .frame(maxWidth: 190)
          }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .background(Color(.systemGroupedBackground))
      } else {
        VStack(spacing: 10) {
          TextField("输入词条标题…", text: $title)
            .font(.title3.weight(.semibold))
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .background(Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: 10))

          HStack(spacing: 8) {
            Button {
              withAnimation(.easeInOut(duration: 0.2)) { showSettings.toggle() }
            } label: {
              HStack(spacing: 4) {
                Image(systemName: "folder")
                Text(wikiFolderLabel(folders, folderID: folder))
                  .lineLimit(1)
                Image(systemName: showSettings ? "chevron.up" : "chevron.down")
                  .font(.caption2)
              }
              .font(.caption.weight(.medium))
            }
            .buttonStyle(.bordered)
            .controlSize(.small)

            Spacer()

            templateMenu
          }

          if showSettings {
            VStack(alignment: .leading, spacing: 10) {
              HStack {
                Text("归属位置").font(.subheadline).foregroundStyle(.secondary)
                Spacer()
                Picker("归属位置", selection: $folder) {
                  Text("根目录（顶层词条）").tag("")
                  ForEach(folders.filter { $0["parent_id"].isNull }) { top in
                    Text(top["name"].string).tag(top.id)
                    ForEach(folders.filter { $0["parent_id"].int == top["id"].int }) { sub in
                      Text("\(top["name"].string) / \(sub["name"].string)").tag(sub.id)
                    }
                  }
                }
                .labelsHidden()
              }
              TextField("别名（选填，每行一个或逗号分隔）", text: $aliases, axis: .vertical)
                .font(.subheadline)
                .lineLimit(1...3)
                .padding(8)
                .background(Color(.tertiarySystemGroupedBackground), in: .rect(cornerRadius: 8))
            }
            .padding(12)
            .background(Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: 12))
          }

          Picker("编辑模式", selection: $mode) {
            Text("编辑正文").tag(0)
            Text("实时预览").tag(1)
          }
          .pickerStyle(.segmented)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background(Color(.systemGroupedBackground))
      }

      Divider()

      if let error {
        VStack(alignment: .leading, spacing: 6) {
          Text(error).font(.footnote).foregroundStyle(.red)
          HStack(spacing: 12) {
            if !isNew && baseRevision != entry["current_revision_id"] {
              Button("已对照当前版本完成合并") {
                baseRevision = entry["current_revision_id"]
                self.error = nil
              }
              .font(.footnote.weight(.medium))
            }
            if let conflictID {
              NavigationLink("查看已有词条", value: AppRoute.wikiEntry(conflictID))
                .font(.footnote.weight(.medium))
            }
          }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .background(Color.red.opacity(0.08))
      }

      if isRegular {
        if regularMode != 2 {
          formatToolbar
          Divider()
        }
        HStack(spacing: 0) {
          if regularMode == 0 || regularMode == 1 {
            VStack(spacing: 0) {
              if regularMode == 0 {
                HStack {
                  Text("Markdown 正文")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)
                  Spacer()
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 6)
                .background(Color(.secondarySystemGroupedBackground).opacity(0.6))
                Divider()
              }
              TextEditor(text: $markdown)
                .font(.system(.body, design: .monospaced))
                .padding(.horizontal, 12)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .accessibilityLabel("Markdown 正文")
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
          }
          if regularMode == 0 {
            Divider()
          }
          if regularMode == 0 || regularMode == 2 {
            VStack(spacing: 0) {
              if regularMode == 0 {
                HStack {
                  Text("实时预览")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)
                  Spacer()
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 6)
                .background(Color(.secondarySystemGroupedBackground).opacity(0.6))
                Divider()
              }
              previewScrollView
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
          }
        }
      } else if mode == 0 {
        formatToolbar
        Divider()
        TextEditor(text: $markdown)
          .font(.system(.body, design: .monospaced))
          .padding(.horizontal, 10)
          .frame(maxWidth: .infinity, maxHeight: .infinity)
          .accessibilityLabel("Markdown 正文")
      } else {
        previewScrollView
      }
    }
    .navigationTitle(isNew ? "新建词条" : "编辑词条")
    .navigationBarTitleDisplayMode(.inline)
    .toolbar {
      ToolbarItem(placement: .cancellationAction) {
        Button("关闭") { discard = true }.disabled(saving || uploadingImage)
      }
      ToolbarItem(placement: .confirmationAction) {
        Button(app.isOperator ? "直接发布" : "提交审核") {
          showSubmitSheet = true
        }
        .disabled(saving || uploadingImage || !initialized)
      }
    }
    .interactiveDismissDisabled()
    .confirmationDialog("离开编辑？草稿会保留在当前设备。", isPresented: $discard, titleVisibility: .visible) {
      Button("保留草稿并离开") {
        persist()
        dismiss()
      }
      Button("删除草稿并离开", role: .destructive) {
        UserDefaults.standard.removeObject(forKey: draftKey)
        dismiss()
      }
    }
    .sheet(isPresented: $showSubmitSheet) {
      NavigationStack {
        Form {
          Section("确认提交信息") {
            LabeledContent("词条标题", value: title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "（未填写）" : title)
            LabeledContent("归属位置", value: wikiFolderLabel(folders, folderID: folder))
          }
          Section(isNew ? "编辑摘要（选填）" : "编辑摘要（必填）") {
            TextField(
              isNew ? "简述新建原因或主要内容（选填）" : "请简明说明本次修改内容（必填）",
              text: $summary,
              axis: .vertical
            )
            .lineLimit(2...5)
          }
          Section {
            Text(
              app.isOperator
                ? "你是运营者，提交后更改将立即对外公开并记入修订历史。"
                : "内容审核通过后才会对外公开，审核期间可继续保留本地草稿。"
            )
            .font(.footnote)
            .foregroundStyle(.secondary)
          }
          if let error {
            Section {
              Text(error).foregroundStyle(.red).font(.footnote)
            }
          }
        }
        .navigationTitle(app.isOperator ? "直接发布更改" : "提交审核")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
          ToolbarItem(placement: .cancellationAction) {
            Button("取消") { showSubmitSheet = false }.disabled(saving)
          }
          ToolbarItem(placement: .confirmationAction) {
            Button(saving ? "提交中…" : (app.isOperator ? "确认发布" : "确认提交")) {
              Task { await submit() }
            }
            .disabled(saving)
          }
        }
      }
      .presentationDetents([.medium, .large])
    }
    .task {
      guard !initialized else { return }
      if let data = try? await app.api.request("/api/wiki", authenticated: false) {
        folders = data["folders"].array
      }
      if let data = UserDefaults.standard.data(forKey: draftKey),
        let value = try? JSONDecoder().decode(JSONValue.self, from: data)
      {
        title = value["title"].string
        folder = value["folder_id"].string
        let legacySources = value["sources"].string
          .components(separatedBy: .newlines)
          .map { $0.trimmingCharacters(in: .whitespaces) }
          .filter { !$0.isEmpty }
        let savedMarkdown = value["markdown"].string
        markdown =
          legacySources.isEmpty
          ? savedMarkdown
          : savedMarkdown + "\n\n## 参考资料\n\n" + legacySources.map { "- <\($0)>" }.joined(separator: "\n")
        aliases = value["aliases"].string
        summary = value["summary"].string
        images = value["images"].array
        baseRevision = value["base_revision_id"]
        if !isNew && value["base_revision_id"] != entry["current_revision_id"] {
          error = "草稿基于旧版本，请对照当前词条合并后提交。"
        }
      } else if !isNew {
        title = entry["title"].string
        folder = entry["folder_id"].isNull ? "" : entry["folder_id"].string
        let legacySources = entry["sources"].array.map(\.string).filter { !$0.isEmpty }
        markdown =
          legacySources.isEmpty
          ? entry["markdown"].string
          : entry["markdown"].string + "\n\n## 参考资料\n\n"
            + legacySources.map { "- <\($0)>" }.joined(separator: "\n")
        aliases = entry["aliases"].array.map(\.string).joined(separator: "\n")
        images = entry["images"].array
        baseRevision = entry["current_revision_id"]
      } else {
        markdown = wikiNewEntryTemplate
      }
      initialized = true
    }
    .task(id: photoSelection) {
      guard let photoSelection else { return }
      uploadingImage = true
      defer {
        uploadingImage = false
        self.photoSelection = nil
      }
      do {
        guard let raw = try await photoSelection.loadTransferable(type: Data.self),
          let image = UIImage(data: raw)
        else { throw APIError(status: 0, payload: .strings(["error": "这张图片无法读取，请重新选择"])) }
        let ratio = min(1, 1600 / max(image.size.width, image.size.height))
        let size = CGSize(width: image.size.width * ratio, height: image.size.height * ratio)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let resized = UIGraphicsImageRenderer(size: size, format: format).image { context in
          UIColor.white.setFill()
          context.fill(CGRect(origin: .zero, size: size))
          image.draw(in: CGRect(origin: .zero, size: size))
        }
        guard let jpeg = resized.jpegData(compressionQuality: 0.8), jpeg.count <= 2 * 1024 * 1024
        else { throw APIError(status: 413, payload: .strings(["error": "图片超过 2 MB 限制"])) }
        let value = try await app.api.upload("/api/wiki/images", fields: [:], image: jpeg)
        images.append(value["id"])
        markdown += "\n\n![配图](\(value["url"].string))\n"
        error = nil
      } catch {
        self.error = error.localizedDescription
      }
    }
    .onChange(of: draft) { _, _ in if initialized { persist() } }
  }

  private var templateMenu: some View {
    Menu {
      Section("页面质量维护标记（插入页首）") {
        ForEach(WikiMaintenancePreset.all) { preset in
          Button(preset.label) {
            insertAtTop("::maintenance{type=\"\(preset.type)\"}")
          }
        }
        Button("自定义维护标记块") {
          insertAtTop(":::maintenance{type=\"stub\" title=\"自定义维护说明\"}\n这里填写需要协助补充的具体内容。\n:::")
        }
      }
      Section("常用排版与吐槽") {
        Button("黑幕吐槽（||内容||）") { appendSnippet("||这里填写吐槽内容||") }
        Button("角标注释（行内）") { appendSnippet("^[这里填写角标注释内容]") }
        Button("角标注释（文末引用）") { appendSnippet("[^1]\n\n[^1]: 这里填写角标注释内容。") }
        Button("信息提示块") { appendSnippet("\n:::note{title=\"提示\"}\n这里填写提示内容。\n:::\n") }
        Button("折叠展开块") { appendSnippet("\n:::details{title=\"展开阅读\"}\n这里填写折叠内容。\n:::\n") }
      }
    } label: {
      Label("插入模板", systemImage: "text.badge.plus")
        .font(.caption.weight(.medium))
    }
    .buttonStyle(.bordered)
    .controlSize(.small)
  }

  private var formatToolbar: some View {
    ScrollView(.horizontal, showsIndicators: false) {
      HStack(spacing: 8) {
        formatChip("标题", snippet: "\n## ")
        formatChip("加粗", snippet: "**加粗文字**")
        formatChip("斜体", snippet: "*斜体文字*")
        formatChip("删除线", snippet: "~~删除内容~~")
        formatChip("黑幕", snippet: "||你知道的太多了||")
        formatChip("角标", snippet: "^[注释内容]")
        PhotosPicker(selection: $photoSelection, matching: .images) {
          Label(uploadingImage ? "上传中…" : "插图", systemImage: "photo.badge.plus")
            .font(.caption.weight(.medium))
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(Color(.secondarySystemGroupedBackground), in: Capsule())
        }
        .disabled(uploadingImage || saving)
        formatChip("引用", snippet: "\n> ")
        formatChip("列表", snippet: "\n- ")
        formatChip("代码", snippet: "\n```\n\n```\n")
        formatChip("站内链", snippet: "[[词条名]]")
        formatChip("表格", snippet: "\n| 列1 | 列2 |\n| --- | --- |\n| 内容 | 内容 |\n")
      }
      .padding(.horizontal, 14)
      .padding(.vertical, 8)
    }
    .background(Color(.systemGroupedBackground))
  }

  private var previewScrollView: some View {
    ScrollViewReader { reader in
      ScrollView {
        VStack(alignment: .leading, spacing: 16) {
          if !title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            Text(title).font(.largeTitle.bold())
          }
          NativeMarkdownView(
            source: markdown,
            onScrollToAnchor: { anchor in
              withAnimation(.easeInOut(duration: 0.25)) {
                reader.scrollTo(anchor, anchor: .center)
              }
            }
          )
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
      }
    }
  }

  private func formatChip(_ label: String, snippet: String) -> some View {
    Button {
      appendSnippet(snippet)
    } label: {
      Text(label)
        .font(.caption.weight(.medium))
        .padding(.horizontal, 10)
        .padding(.vertical, 6)
        .background(Color(.secondarySystemGroupedBackground), in: Capsule())
    }
    .buttonStyle(.plain)
  }

  private func appendSnippet(_ snippet: String) {
    markdown += snippet
  }

  private func insertAtTop(_ snippet: String) {
    let trimmed = markdown.trimmingCharacters(in: .whitespacesAndNewlines)
    markdown = trimmed.isEmpty ? "\(snippet)\n" : "\(snippet)\n\n\(markdown)"
  }

  private func persist() {
    if let data = try? JSONEncoder().encode(draft) {
      UserDefaults.standard.set(data, forKey: draftKey)
    }
  }

  private func parseAliases(_ value: String) -> [JSONValue] {
    value.components(separatedBy: CharacterSet(charactersIn: "\n,，"))
      .map { $0.trimmingCharacters(in: .whitespaces) }
      .filter { !$0.isEmpty }
      .map(JSONValue.string)
  }

  private func submit() async {
    let trimmedTitle = title.trimmingCharacters(in: .whitespacesAndNewlines)
    let trimmedBody = markdown.trimmingCharacters(in: .whitespacesAndNewlines)
    let trimmedSummary = summary.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmedTitle.isEmpty, !trimmedBody.isEmpty, isNew || !trimmedSummary.isEmpty else {
      error = isNew ? "请填写词条标题与正文。" : "请填写词条标题、正文与编辑摘要。"
      return
    }
    saving = true
    error = nil
    conflictID = nil
    defer { saving = false }
    do {
      let folderValue: JSONValue =
        if let fid = Int(folder), !folder.isEmpty { .number(Double(fid)) } else { .null }
      let referencedImages = images.filter { markdown.contains("/api/wiki/images/\($0.string)") }
      let body: JSONValue = .object([
        "title": .string(trimmedTitle),
        "folder_id": folderValue,
        "markdown": .string(markdown),
        "aliases": .array(parseAliases(aliases)),
        "sources": .array([]),
        "summary": .string(trimmedSummary),
        "images": .array(referencedImages),
        "base_revision_id": baseRevision,
      ])
      let res = try await app.api.request(
        isNew ? "/api/wiki/entries" : "/api/wiki/entries/\(entry.id)/submissions",
        method: "POST", body: body)
      UserDefaults.standard.removeObject(forKey: draftKey)
      app.notice = res.text("message", isNew ? "词条已提交审核" : "词条修改已提交审核")
      showSubmitSheet = false
      dismiss()
    } catch {
      self.error = error.localizedDescription
      conflictID = (error as? APIError)?.payload["entry_id"].double.map(Int.init)
      persist()
    }
  }
}

struct WikiHistoryView: View {
  let entry: JSONValue
  var body: some View {
    APIContent(path: "/api/wiki/entries/\(entry.id)/history", authenticated: false) { data in
      List {
        ForEach(Array(data["revisions"].array.enumerated()), id: \.element.id) { index, row in
          NavigationLink {
            WikiRevisionView(
              entry: entry, revisionID: row["id"].int,
              previousID: data["revisions"].array.dropFirst(index + 1).first?["id"].int)
          } label: {
            VStack(alignment: .leading, spacing: 8) {
              Text(row["summary"].string).font(.headline)
              PersonLabel(user: row)
              Text(SytimeDate.display(row["created_at"])).font(.caption).foregroundStyle(.secondary)
            }
          }
        }
      }
    }.navigationTitle("修订历史")
  }
}

struct WikiRevisionView: View {
  @Environment(AppModel.self) private var app
  let entry: JSONValue
  let revisionID: Int
  var previousID: Int?
  @State private var diff = false
  @State private var form: FormPresentation?
  var body: some View {
    APIContent(path: "/api/wiki/entries/\(entry.id)/revisions/\(revisionID)", authenticated: false)
    { data in
      ScrollViewReader { reader in
        ScrollView {
          VStack(alignment: .leading, spacing: 20) {
            Text(data["revision"]["title"].string).font(.title.bold())
            Text(data["revision"]["summary"].string).foregroundStyle(.secondary)
            if let previousID {
              Toggle("与上一版比较", isOn: $diff)
              if diff {
                APIContent(
                  path: "/api/wiki/entries/\(entry.id)/revisions/\(previousID)", authenticated: false
                ) { old in
                  NativeTextDiff(
                    before: old["revision"]["markdown"].string,
                    after: data["revision"]["markdown"].string)
                }
              }
            }
            if !diff {
              NativeMarkdownView(
                source: data["revision"]["markdown"].string,
                onScrollToAnchor: { anchor in
                  withAnimation(.easeInOut(duration: 0.25)) {
                    reader.scrollTo(anchor, anchor: .center)
                  }
                }
              )
            }
            if app.isStaff {
              Button("回滚至此版本") {
                form = FormPresentation(
                  title: "回滚词条", path: "/api/admin/wiki/entries/\(entry.id)/rollback",
                  fixed: ["revision_id": .number(Double(revisionID))],
                  confirmation: "确认使用此历史版本作为新的公开版本？")
              }
              if entry["current_revision_id"].int != revisionID {
                Button("隐藏此历史版本", role: .destructive) {
                  form = FormPresentation(
                    title: "隐藏历史版本",
                    path: "/api/admin/wiki/entries/\(entry.id)/revisions/\(revisionID)/hide",
                    confirmation: "确认隐藏这份历史快照？")
                }
              }
            }
          }.padding().frame(maxWidth: 850, alignment: .leading).frame(maxWidth: .infinity)
        }
      }
    }.navigationTitle("版本 #\(revisionID)").sheet(item: $form) { $0.view {} }
  }
}

struct WikiEntryManagement: View {
  @Environment(AppModel.self) private var app
  let entry: JSONValue
  @State private var folder = ""
  @State private var position = "0"
  @State private var reason = ""
  @State private var locked = false
  @State private var deleting = false
  var body: some View {
    Form {
      APIContent(path: "/api/wiki", authenticated: false) { data in
        Picker("归属目录", selection: $folder) {
          Text("根目录（顶层词条）").tag("")
          ForEach(data["folders"].array) { Text($0["name"].string).tag($0.id) }
        }
      }
      TextField("排列顺序", text: $position).keyboardType(.numbersAndPunctuation)
      Toggle("手动锁定", isOn: $locked)
      TextField("锁定说明", text: $reason)
      Button("保存管理设置") {
        Task {
          guard let p = Double(position) else { return }
          let folderValue: JSONValue =
            if let f = Double(folder), !folder.isEmpty { .number(f) } else { .null }
          _ = await app.act(
            "/api/admin/wiki/entries/\(entry.id)", method: "PUT",
            body: .object([
              "folder_id": folderValue, "position": .number(p), "manual_locked": .bool(locked),
              "lock_reason": .string(reason),
            ]))
        }
      }
      Button("删除词条", role: .destructive) { deleting = true }
    }.navigationTitle("管理词条").task {
      folder = entry["folder_id"].isNull ? "" : entry["folder_id"].string
      position = entry["position"].string
      locked = entry["manual_locked"].flag
      reason = entry["lock_reason"].string
    }
    .confirmationDialog("确认删除词条并使待审核申请失效？", isPresented: $deleting, titleVisibility: .visible) {
      Button("删除词条", role: .destructive) {
        Task { _ = await app.act("/api/admin/wiki/entries/\(entry.id)", method: "DELETE") }
      }
    }
  }
}

struct WikiFolderManagement: View {
  @State private var form: FormPresentation?
  @State private var revision = 0
  var body: some View {
    APIContent(path: "/api/wiki", authenticated: false) { data in
      List {
        Button("新建目录", systemImage: "folder.badge.plus") {
          form = folderForm(.null, folders: data["folders"].array)
        }
        ForEach(data["folders"].array) { folder in
          Button("\(folder["parent_id"].isNull ? "" : "　")\(folder["name"].string)") {
            form = folderForm(folder, folders: data["folders"].array)
          }
          .swipeActions {
            Button("删除", role: .destructive) {
              form = FormPresentation(
                title: "删除目录", path: "/api/admin/wiki/folders/\(folder.id)", method: "DELETE",
                confirmation: "确认删除空目录？含有词条或待审核内容的目录无法删除。")
            }
          }
        }
      }
    }.id(revision).navigationTitle("Wiki 目录管理").sheet(item: $form) { $0.view { revision += 1 } }
  }
  private func folderForm(_ folder: JSONValue, folders: [JSONValue]) -> FormPresentation {
    FormPresentation(
      title: folder.isNull ? "新建目录" : "编辑目录",
      path: "/api/admin/wiki/folders" + (folder.isNull ? "" : "/\(folder.id)"),
      method: folder.isNull ? "POST" : "PUT",
      fields: [
        FormField("name", "目录名称", max: 80),
        FormField(
          "parent_id", "上级目录",
          .choice(
            [("0", "一级目录")]
              + folders.filter { $0["parent_id"].isNull && $0.id != folder.id }.map {
                ($0.id, $0["name"].string)
              })), FormField("position", "排列顺序", .integer),
      ],
      initial: [
        "name": folder["name"].string,
        "parent_id": folder["parent_id"].isNull ? "0" : folder["parent_id"].string,
        "position": folder.text("position", "0"),
      ])
  }
}

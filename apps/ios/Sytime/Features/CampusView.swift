import SwiftUI
import UIKit

struct CampusCatalog: Decodable {
  let places: [CampusPlace]
  let sources: [String: Source]
  struct Source: Decodable {
    let label: String
    let url: URL
  }
  static let bundled: CampusCatalog? = {
    guard let url = Bundle.main.url(forResource: "CampusPlaces", withExtension: "json"),
      let data = try? Data(contentsOf: url)
    else { return nil }
    return try? JSONDecoder().decode(CampusCatalog.self, from: data)
  }()
}
struct CampusPlace: Decodable, Identifiable, Hashable {
  let id: String, name: String, category: String, icon: String, area: String, description: String,
    summary: String
  let x: Double, y: Double, size: Double
  let height: Double?
  let groundLabel: Bool?
  let alias: String?
  let sources: [String]?
  var categoryName: String { campusCategories[category] ?? "校园" }
  func matches(_ query: String, category: String) -> Bool {
    (category.isEmpty || self.category == category)
      && (query.isEmpty
        || "\(name) \(alias ?? "") \(description) \(area) \(categoryName)"
          .localizedStandardContains(query))
  }
}
let campusCategories = [
  "study": "教学", "heritage": "人文", "nature": "园林", "life": "生活", "sport": "运动", "gate": "出入口",
]

struct CampusView: View {
  @Environment(\.colorScheme) private var colorScheme
  @State private var query = ""
  @State private var category = ""
  @State private var selected: CampusPlace?
  @State private var directory = false
  @State private var floatingDirectoryOpen = true
  @State private var reset = 0
  @State private var zoomCommand = 0
  @State private var northCommand = 0
  @State private var pitchCommand = 0
  @State private var mode: CampusMapMode = .overview
  private var places: [CampusPlace] {
    CampusCatalog.bundled?.places.filter { $0.matches(query, category: category) } ?? []
  }
  var body: some View {
    GeometryReader { geometry in
      let wide = geometry.size.width >= 760
      let panelWidth = min(340, max(280, geometry.size.width * 0.33))
      ZStack {
        // Map fills the entire content area, including behind the floating left panel on iPad
        CampusAtlas(
          places: places, selected: selected?.id, mode: mode, isDark: colorScheme == .dark,
          reset: reset, zoomCommand: zoomCommand, northCommand: northCommand,
          pitchCommand: pitchCommand
        ) {
          selected = $0
          directory = false
          if wide {
            withAnimation(.spring(duration: 0.28)) {
              floatingDirectoryOpen = true
            }
          }
        }
        .ignoresSafeArea(edges: .bottom)
      }
      .overlay(alignment: .topLeading) {
        if wide {
          if floatingDirectoryOpen {
            floatingWideCard
              .frame(width: panelWidth)
              .frame(maxHeight: max(320, geometry.size.height - 32))
              .padding(.leading, 16)
              .padding(.top, 14)
              .padding(.bottom, 16)
              .transition(.move(edge: .leading).combined(with: .opacity))
          } else {
            Button {
              withAnimation(.spring(duration: 0.28)) {
                floatingDirectoryOpen = true
              }
            } label: {
              Label("地点目录", systemImage: "magnifyingglass")
                .font(.subheadline.weight(.medium))
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
            }
            .buttonStyle(.plain)
            .sytimeGlassSurface(in: Capsule())
            .padding(.leading, 16)
            .padding(.top, 14)
            .transition(.opacity)
          }
        } else {
          modePicker
            .padding()
        }
      }
      .overlay(alignment: .topTrailing) {
        if wide {
          modePicker
            .padding(.trailing, 16)
            .padding(.top, 14)
        }
      }
      .overlay(alignment: .trailing) {
        VStack(spacing: 14) {
          Button("放大地图", systemImage: "plus.magnifyingglass") { zoomCommand += 1 }.labelStyle(
            .iconOnly)
          Button("缩小地图", systemImage: "minus.magnifyingglass") { zoomCommand -= 1 }.labelStyle(
            .iconOnly)
          Button("朝北查看", systemImage: "location.north.line") { northCommand += 1 }
            .labelStyle(.iconOnly)
          if mode != .flat {
            Button("调整地图俯仰", systemImage: "view.3d") { pitchCommand += 1 }
              .labelStyle(.iconOnly)
          }
          Button("回到校园全景", systemImage: "arrow.up.left.and.arrow.down.right") {
            selected = nil
            reset += 1
          }.labelStyle(.iconOnly)
        }.padding().sytimeGlassSurface(in: .capsule).padding()
      }
      .overlay(alignment: wide ? .bottomTrailing : .bottomLeading) {
        Text(mode == .flat ? "单指拖动 · 双指缩放与旋转" : "单指拖动 · 双指缩放、旋转与上下调角度")
          .font(.caption2)
          .padding(.horizontal, 12)
          .padding(.vertical, 10)
          .sytimeGlassSurface(in: .rect(cornerRadius: 16))
          .padding(16)
      }
      .toolbar {
        if !wide {
          ToolbarItem(placement: .topBarTrailing) {
            Button("地点目录", systemImage: "list.bullet") { directory = true }
          }
        }
      }
      .sheet(isPresented: $directory) {
        NavigationStack {
          compactDirectoryList.navigationTitle("地点目录").toolbar {
            ToolbarItem(placement: .confirmationAction) { Button("完成") { directory = false } }
          }
        }.presentationDetents([.medium, .large])
      }
      .sheet(
        item: Binding(
          get: { wide ? nil : selected },
          set: { if !wide { selected = $0 } }
        )
      ) { place in
        NavigationStack {
          placeDetailList(place)
            .navigationTitle(place.name)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
              ToolbarItem(placement: .confirmationAction) { Button("完成") { selected = nil } }
            }
        }
        .presentationDetents([.medium, .large])
        .presentationBackgroundInteraction(.enabled(upThrough: .medium))
      }
    }
    .navigationTitle("校园地图").navigationBarTitleDisplayMode(.inline)
    .onChange(of: query) { _, _ in
      if let selected, !places.contains(where: { $0.id == selected.id }) { self.selected = nil }
    }
    .onChange(of: category) { _, _ in
      if let selected, !places.contains(where: { $0.id == selected.id }) { self.selected = nil }
    }
  }

  private var modePicker: some View {
    Picker("地图显示模式", selection: $mode) {
      ForEach(CampusMapMode.allCases) { Text($0.rawValue).tag($0) }
    }
    .pickerStyle(.segmented)
    .frame(maxWidth: 280)
    .padding(8)
    .sytimeGlassSurface(in: .rect(cornerRadius: 20))
    .accessibilityIdentifier("campus-mode")
  }

  private var floatingWideCard: some View {
    VStack(spacing: 0) {
      if let place = selected {
        HStack(spacing: 8) {
          Button {
            withAnimation(.easeInOut(duration: 0.2)) { selected = nil }
          } label: {
            Label("地点目录", systemImage: "chevron.left")
              .font(.subheadline.weight(.medium))
          }
          .buttonStyle(.plain)
          .foregroundStyle(.tint)
          Spacer()
          Button("关闭地点详情", systemImage: "xmark.circle.fill") {
            withAnimation(.easeInOut(duration: 0.2)) { selected = nil }
          }
          .labelStyle(.iconOnly)
          .font(.title3)
          .foregroundStyle(.secondary)
          .buttonStyle(.plain)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)

        Divider()

        ScrollView {
          VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 6) {
              Text(place.name).font(.title2.bold())
              Label(place.categoryName + " · " + place.area, systemImage: "mappin.and.ellipse")
                .font(.subheadline)
                .foregroundStyle(.secondary)
              if let alias = place.alias {
                Text("又名：\(alias)").font(.footnote).foregroundStyle(.secondary)
              }
            }

            if mode == .experimental, let detail = CampusSceneData.bundled?.details[place.id] {
              VStack(alignment: .leading, spacing: 4) {
                Text("实验性建筑细节").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                if detail.height > 0 {
                  Text("檐高约 \(Int(detail.height)) m").font(.subheadline.weight(.medium))
                }
                Text(detail.text).font(.subheadline)
              }
              .padding(12)
              .frame(maxWidth: .infinity, alignment: .leading)
              .background(.quaternary.opacity(0.6), in: .rect(cornerRadius: 12))
            }

            Text(place.description)
              .font(.subheadline)
              .lineSpacing(4)
              .textSelection(.enabled)

            if let sources = place.sources, !sources.isEmpty {
              Divider()
              VStack(alignment: .leading, spacing: 6) {
                Text("公开资料来源").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                ForEach(sources, id: \.self) { key in
                  if let source = CampusCatalog.bundled?.sources[key] {
                    Link(source.label, destination: source.url).font(.footnote)
                  }
                }
              }
            }

            Text("校园位置示意，不提供实时开放状态或路线规划。实际通行以校方安排为准。")
              .font(.caption)
              .foregroundStyle(.secondary)
          }
          .padding(16)
        }
      } else {
        VStack(spacing: 10) {
          HStack(spacing: 8) {
            HStack(spacing: 6) {
              Image(systemName: "magnifyingglass")
                .font(.subheadline)
                .foregroundStyle(.secondary)
              TextField("寻找校园里的一个地方", text: $query)
                .font(.subheadline)
                .textFieldStyle(.plain)
                .submitLabel(.search)
                .onSubmit {
                  if let first = places.first { selected = first }
                }
              if !query.isEmpty {
                Button("清除搜索", systemImage: "xmark.circle.fill") {
                  query = ""
                }
                .labelStyle(.iconOnly)
                .foregroundStyle(.secondary)
                .buttonStyle(.plain)
              }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
            .background(.quaternary.opacity(0.65), in: .rect(cornerRadius: 11))

            Button("收起地点目录", systemImage: "sidebar.left") {
              withAnimation(.spring(duration: 0.28)) {
                floatingDirectoryOpen = false
              }
            }
            .labelStyle(.iconOnly)
            .font(.body)
            .foregroundStyle(.secondary)
            .padding(8)
            .buttonStyle(.plain)
          }

          ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
              categoryPill(title: "全部", value: "")
              ForEach(["study", "heritage", "nature", "life", "sport", "gate"], id: \.self) { key in
                categoryPill(title: campusCategories[key] ?? key, value: key)
              }
            }
          }

          HStack {
            Text("\(places.count) 个地点 · 本部校园 · 苏州 · 人民路")
              .font(.caption2)
              .foregroundStyle(.secondary)
            Spacer()
          }
        }
        .padding(.horizontal, 14)
        .padding(.top, 14)
        .padding(.bottom, 10)

        Divider()

        ScrollView {
          if places.isEmpty {
            VStack(spacing: 10) {
              ContentUnavailableView.search(text: query)
              Button("查看全部地点") {
                query = ""
                category = ""
              }
              .buttonStyle(.bordered)
              .controlSize(.small)
            }
            .padding(16)
          } else {
            LazyVStack(spacing: 0) {
              ForEach(places) { place in
                Button {
                  withAnimation(.easeInOut(duration: 0.2)) { selected = place }
                } label: {
                  HStack(spacing: 10) {
                    Image(
                      systemName: place.category == "nature"
                        ? "leaf" : place.category == "sport" ? "sportscourt" : "building.2"
                    )
                    .foregroundStyle(.tint)
                    .frame(width: 24)
                    VStack(alignment: .leading, spacing: 3) {
                      Text(place.name)
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(.primary)
                      Text(place.summary)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                    }
                    Spacer()
                    Image(systemName: "chevron.right")
                      .font(.caption2)
                      .foregroundStyle(.tertiary)
                  }
                  .padding(.horizontal, 14)
                  .padding(.vertical, 10)
                  .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                if place.id != places.last?.id {
                  Divider().padding(.leading, 48)
                }
              }
            }
            .padding(.vertical, 4)
          }
        }
      }
    }
    .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
    .sytimeGlassSurface(in: RoundedRectangle(cornerRadius: 24, style: .continuous))
  }

  private func categoryPill(title: String, value: String) -> some View {
    let active = category == value
    return Button {
      category = value
    } label: {
      Text(title)
        .font(.caption.weight(active ? .semibold : .regular))
        .padding(.horizontal, 10)
        .padding(.vertical, 5)
        .background(
          active ? Color.accentColor : Color(.tertiarySystemFill),
          in: Capsule()
        )
        .foregroundStyle(
          active
            ? (colorScheme == .dark ? Color(red: 0, green: 0.22, blue: 0.11) : .white) : .primary)
    }
    .buttonStyle(.plain)
  }

  private func placeDetailList(_ place: CampusPlace) -> some View {
    List {
      Section {
        Text(place.name).font(.largeTitle.bold())
        Label(place.categoryName + " · " + place.area, systemImage: "mappin.and.ellipse").font(
          .subheadline
        ).foregroundStyle(.secondary)
        if let alias = place.alias { Text("又名：\(alias)").font(.footnote) }
      }
      if mode == .experimental, let detail = CampusSceneData.bundled?.details[place.id] {
        Section("实验性建筑细节") {
          if detail.height > 0 { Text("檐高约 \(Int(detail.height)) m").font(.subheadline) }
          Text(detail.text)
        }
      }
      Section { Text(place.description).textSelection(.enabled) }
      if let sources = place.sources {
        Section("公开资料来源") {
          ForEach(sources, id: \.self) { key in
            if let source = CampusCatalog.bundled?.sources[key] {
              Link(source.label, destination: source.url)
            }
          }
        }
      }
      Section {
        Text("校园位置示意，不提供实时开放状态或路线规划。实际通行以校方安排为准。").font(.footnote).foregroundStyle(.secondary)
      }
    }
  }

  private var compactDirectoryList: some View {
    List {
      Section {
        Picker("地点分类", selection: $category) {
          Text("全部").tag("")
          ForEach(["study", "heritage", "nature", "life", "sport", "gate"], id: \.self) {
            Text(campusCategories[$0] ?? $0).tag($0)
          }
        }
        Text("\(places.count) 个地点 · 本部校园 · 苏州 · 人民路").font(.caption).foregroundStyle(.secondary)
      }
      if places.isEmpty {
        ContentUnavailableView.search(text: query)
        Button("查看全部地点") {
          query = ""
          category = ""
        }
      }
      ForEach(places) { place in
        Button {
          directory = false
          DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { selected = place }
        } label: {
          HStack {
            Image(
              systemName: place.category == "nature"
                ? "leaf" : place.category == "sport" ? "sportscourt" : "building.2"
            ).foregroundStyle(.tint).frame(width: 28)
            VStack(alignment: .leading, spacing: 5) {
              Text(place.name).foregroundStyle(.primary)
              Text(place.summary).font(.caption).foregroundStyle(.secondary)
            }
            Spacer()
            Image(systemName: "chevron.right").font(.caption).foregroundStyle(.tertiary)
          }.padding(.vertical, 4)
        }
      }
    }.searchable(text: $query, prompt: "寻找校园里的一个地方")
      .onSubmit(of: .search) {
        if let first = places.first {
          selected = first
          directory = false
        }
      }
  }
}

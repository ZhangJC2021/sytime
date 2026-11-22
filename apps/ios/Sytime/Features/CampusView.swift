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
  @State private var query = ""
  @State private var category = ""
  @State private var selected: CampusPlace?
  @State private var directory = false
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
      HStack(spacing: 0) {
        if wide { directoryList.frame(width: min(340, geometry.size.width * 0.35)) }
        ZStack(alignment: .bottomLeading) {
          CampusAtlas(
            places: places, selected: selected?.id, mode: mode, reset: reset,
            zoomCommand: zoomCommand, northCommand: northCommand, pitchCommand: pitchCommand
          ) {
            selected = $0
            directory = false
          }
          HStack {
            Text(mode == .flat ? "单指拖动 · 双指缩放与旋转" : "单指拖动 · 双指缩放、旋转与上下调角度")
              .font(.caption2)
            Spacer()
          }.padding(12).glassEffect(in: .rect(cornerRadius: 16)).padding()
        }
        .overlay(alignment: .topLeading) {
          Picker("地图显示模式", selection: $mode) {
            ForEach(CampusMapMode.allCases) { Text($0.rawValue).tag($0) }
          }.pickerStyle(.segmented).frame(maxWidth: 300)
            .padding(8).glassEffect(in: .rect(cornerRadius: 20)).padding()
            .accessibilityIdentifier("campus-mode")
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
          }.padding().glassEffect(in: .capsule).padding()
        }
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
          directoryList.navigationTitle("地点目录").toolbar {
            ToolbarItem(placement: .confirmationAction) { Button("完成") { directory = false } }
          }
        }.presentationDetents([.medium, .large])
      }
    }
    .navigationTitle("校园地图").navigationBarTitleDisplayMode(.inline)
    .sheet(item: $selected) { place in
      NavigationStack {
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
        }.navigationTitle(place.name).navigationBarTitleDisplayMode(.inline)
          .toolbar {
            ToolbarItem(placement: .confirmationAction) { Button("完成") { selected = nil } }
          }
      }.presentationDetents([.medium, .large]).presentationBackgroundInteraction(
        .enabled(upThrough: .medium))
    }
  }
  private var directoryList: some View {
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
      .onChange(of: query) { _, _ in
        if let selected, !places.contains(where: { $0.id == selected.id }) { self.selected = nil }
      }
      .onChange(of: category) { _, _ in
        if let selected, !places.contains(where: { $0.id == selected.id }) { self.selected = nil }
      }
  }
}

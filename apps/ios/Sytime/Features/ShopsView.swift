import MapKit
import SwiftUI

struct ShopsView: View {
  @Environment(AppModel.self) private var app
  @State private var query = ""
  @State private var effectiveQuery = ""
  @State private var filters: [String: String] = ["sort": "campus", "order": "asc"]
  @State private var showFilters = false
  @State private var showMap = false
  @State private var floatingListOpen = true
  @State private var showNew = false
  @State private var limit = 20
  @State private var preferenceApplied = false
  @State private var interacted = false
  @State private var resource = Resource()
  @State private var loadedPath = ""
  @State private var mapIndex = ShopMapIndex.empty
  @State private var mapGeneration = 0
  private var path: String {
    APIClient.path("/api/shops", query: filters.merging(["q": effectiveQuery]) { _, new in new })
  }
  var body: some View {
    GeometryReader { geometry in
      let wide = geometry.size.width >= 760
      let panelWidth = min(350, max(290, geometry.size.width * 0.34))
      Group {
        if wide {
          ZStack {
            // Map fills the entire content area, including behind the floating left panel on iPad
            ShopsMap(
              index: mapIndex,
              wideFloatingLayout: true,
              leadingObstruction: floatingListOpen ? panelWidth + 24 : 0
            )
            .ignoresSafeArea(edges: .bottom)
          }
          .overlay(alignment: .topLeading) {
            if floatingListOpen {
              floatingWideCard(resource.value)
                .frame(width: panelWidth)
                .frame(maxHeight: max(320, geometry.size.height - 32))
                .padding(.leading, 16)
                .padding(.top, 14)
                .padding(.bottom, 16)
                .transition(.move(edge: .leading).combined(with: .opacity))
            } else {
              Button {
                withAnimation(.spring(duration: 0.28)) {
                  floatingListOpen = true
                }
              } label: {
                Label("店铺列表", systemImage: "list.bullet")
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
          }
          .navigationBarTitleDisplayMode(.inline)
        } else {
          Group {
            if showMap {
              ShopsMap(index: mapIndex)
                .ignoresSafeArea(edges: .bottom)
            } else {
              shopList(resource.value)
                .searchable(text: $query, prompt: "店名、道路、商场")
            }
          }
          .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
      }
      .toolbar {
        ToolbarItemGroup(placement: .topBarTrailing) {
          Button("筛选", systemImage: "line.3.horizontal.decrease") { showFilters = true }
          if !wide {
            Button(showMap ? "显示列表" : "显示地图", systemImage: showMap ? "list.bullet" : "map") {
              showMap.toggle()
            }
          }
          Button("推荐店铺", systemImage: "plus") {
            if app.requireAccount(student: true) { showNew = true }
          }
        }
      }
    }
    .sheet(isPresented: $showFilters) {
      NavigationStack {
        filterForm(resource.value).navigationTitle("筛选周边美食").toolbar {
          ToolbarItem(placement: .cancellationAction) {
            Button("清除") {
              interacted = true
              filters = ["sort": "campus", "order": "asc"]
              query = ""
              effectiveQuery = ""
              limit = 20
            }
          }
          ToolbarItem(placement: .confirmationAction) { Button("完成") { showFilters = false } }
        }
      }
    }
    .navigationTitle("三元坊必吃榜")
    .task(id: "\(app.sessionRevision):\(path)") { await load() }
    .refreshable { await load() }
    .onChange(of: filters) { _, _ in
      interacted = true
      limit = 20
    }
    .task(id: query) {
      guard query != effectiveQuery else { return }
      interacted = true
      do {
        try await Task.sleep(for: .milliseconds(250))
        effectiveQuery = query
        limit = 20
      } catch {}
    }
    .task(id: app.sessionRevision) {
      guard !preferenceApplied && !interacted else { return }
      await app.refreshAccount()
      guard !Task.isCancelled, !interacted, !app.user.isNull else { return }
      preferenceApplied = true
      let sorting = ShopSorting.normalized(
        app.user.text("shop_default_sort", "campus"), order: app.user["shop_default_order"].string)
      filters["sort"] = sorting.sort
      filters["order"] = sorting.order
      filters["type"] = app.user["shop_default_type"].string
    }
    .sheet(isPresented: $showNew) { NavigationStack { ShopRecommendationView() } }
  }

  private func floatingWideCard(_ data: JSONValue) -> some View {
    let shops = data["shops"].array
    let currentSort = filters["sort"] ?? "campus"
    let currentOrder = filters["order"] ?? ShopSorting.defaultOrder(currentSort)
    return VStack(spacing: 0) {
      VStack(spacing: 10) {
        HStack(spacing: 8) {
          HStack(spacing: 6) {
            Image(systemName: "magnifyingglass")
              .font(.subheadline)
              .foregroundStyle(.secondary)
            TextField("店名、道路、商场", text: $query)
              .font(.subheadline)
              .textFieldStyle(.plain)
              .submitLabel(.search)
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

          Button("收起店铺列表", systemImage: "sidebar.left") {
            withAnimation(.spring(duration: 0.28)) {
              floatingListOpen = false
            }
          }
          .labelStyle(.iconOnly)
          .font(.body)
          .foregroundStyle(.secondary)
          .padding(8)
          .buttonStyle(.plain)
        }

        HStack(spacing: 8) {
          Menu {
            Picker(
              "排序方式",
              selection: Binding(
                get: { currentSort },
                set: { sort in
                  filters["sort"] = sort
                  filters["order"] = ShopSorting.defaultOrder(sort)
                })
            ) {
              ForEach(ShopSorting.methods, id: \.self) {
                Text(shopSorts[$0] ?? $0).tag($0)
              }
            }
          } label: {
            HStack(spacing: 4) {
              Image(systemName: "arrow.up.arrow.down").font(.caption2)
              Text(shopSorts[currentSort] ?? currentSort).font(.caption.weight(.medium))
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(Color(.tertiarySystemFill), in: Capsule())
          }
          .foregroundStyle(.primary)
          .accessibilityLabel("排序方式")
          .accessibilityIdentifier("shopSort")

          if ShopSorting.hasOrder(currentSort) {
            Menu {
              Picker(
                "排序顺序",
                selection: Binding(
                  get: { currentOrder },
                  set: { filters["order"] = $0 })
              ) {
                Text("从低到高").tag("asc")
                Text("从高到低").tag("desc")
              }
            } label: {
              HStack(spacing: 4) {
                Text(currentOrder == "desc" ? "从高到低" : "从低到高").font(.caption.weight(.medium))
                Image(systemName: "chevron.up.chevron.down").font(.caption2)
              }
              .padding(.horizontal, 10)
              .padding(.vertical, 6)
              .background(Color(.tertiarySystemFill), in: Capsule())
            }
            .foregroundStyle(.primary)
            .accessibilityLabel("排序顺序")
            .accessibilityIdentifier("shopSortOrder")
          }

          Spacer()

          if let type = filters["type"], !type.isEmpty {
            Button {
              filters["type"] = nil
            } label: {
              HStack(spacing: 3) {
                Text(type)
                Image(systemName: "xmark").font(.caption2)
              }
              .font(.caption.weight(.medium))
              .padding(.horizontal, 8)
              .padding(.vertical, 5)
              .background(Color.accentColor.opacity(0.16), in: Capsule())
              .foregroundStyle(.tint)
            }
            .buttonStyle(.plain)
          }
        }

        VStack(alignment: .leading, spacing: 2) {
          let areaText = data["area"]["text"].string
          Text(
            areaText.isEmpty
              ? "\(shops.count) 家店铺 · 步行路线距离"
              : "\(shops.count) 家店铺 · \(areaText)"
          )
          .font(.caption2)
          .foregroundStyle(.secondary)
          .lineLimit(2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      }
      .padding(.horizontal, 14)
      .padding(.top, 14)
      .padding(.bottom, 10)

      Divider()

      ScrollView {
        if loadedPath != path {
          ProgressView("正在加载店铺…")
            .frame(maxWidth: .infinity)
            .padding(28)
        } else if let error = resource.error {
          FailureView(message: error) { await load() }
            .padding(16)
        } else if shops.isEmpty {
          VStack(spacing: 10) {
            EmptyView(title: "没有匹配的店铺", description: "试试其他关键词或清除筛选。", icon: "storefront")
            Button("清除筛选") {
              interacted = true
              filters = ["sort": "campus", "order": "asc"]
              query = ""
              effectiveQuery = ""
              limit = 20
            }
            .buttonStyle(.bordered)
            .controlSize(.small)
          }
          .padding(16)
        } else {
          LazyVStack(spacing: 0) {
            let visibleShops = Array(shops.prefix(limit))
            ForEach(visibleShops) { shop in
              NavigationLink(value: AppRoute.shop(shop["id"].int)) {
                HStack(spacing: 8) {
                  ShopRow(shop: shop)
                    .foregroundStyle(.primary)
                  Image(systemName: "chevron.right")
                    .font(.caption2)
                    .foregroundStyle(.tertiary)
                }
                .padding(.horizontal, 14)
                .contentShape(Rectangle())
              }
              .buttonStyle(.plain)
              if shop.id != visibleShops.last?.id {
                Divider().padding(.leading, 14)
              }
            }
            if shops.count > limit {
              Button {
                limit += 20
              } label: {
                Text("加载更多店铺（已显示 \(min(limit, shops.count)) / \(shops.count)）")
                  .font(.footnote.weight(.medium))
                  .frame(maxWidth: .infinity)
                  .padding(.vertical, 10)
              }
              .buttonStyle(.bordered)
              .padding(14)
            }
          }
          .padding(.vertical, 4)
        }
      }
    }
    .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
    .sytimeGlassSurface(in: RoundedRectangle(cornerRadius: 24, style: .continuous))
  }
  private func shopList(_ data: JSONValue) -> some View {
    List {
      Section {
        Text(data["area"]["text"].string).font(.caption).foregroundStyle(.secondary)
        Text("校园与地铁距离为步行路线距离，非直线距离。").font(.caption).foregroundStyle(.secondary)
        Picker(
          "排序方式",
          selection: Binding(
            get: { filters["sort"] ?? "campus" },
            set: { sort in
              filters["sort"] = sort
              filters["order"] = ShopSorting.defaultOrder(sort)
            })
        ) {
          ForEach(ShopSorting.methods, id: \.self) {
            Text(shopSorts[$0] ?? $0).tag($0)
          }
        }
        .accessibilityIdentifier("shopSort")
        if ShopSorting.hasOrder(filters["sort"] ?? "campus") {
          Picker(
            "排序顺序",
            selection: Binding(
              get: { filters["order"] ?? "asc" }, set: { filters["order"] = $0 })
          ) {
            Text("从低到高").tag("asc")
            Text("从高到低").tag("desc")
          }
          .accessibilityIdentifier("shopSortOrder")
        }
      }
      if loadedPath != path {
        ProgressView("正在加载店铺…")
      } else if let error = resource.error {
        FailureView(message: error) { await load() }
      } else if data["shops"].array.isEmpty {
        EmptyView(title: "没有匹配的店铺", description: "试试其他关键词或清除筛选。", icon: "storefront")
      } else {
        ForEach(Array(data["shops"].array.prefix(limit))) { shop in
          NavigationLink(value: AppRoute.shop(shop["id"].int)) { ShopRow(shop: shop) }
        }
        if data["shops"].array.count > limit { Button("加载更多店铺") { limit += 20 } }
      }
    }
  }
  private func load() async {
    let requestedPath = path
    await resource.load(app.api, requestedPath)
    guard !Task.isCancelled, requestedPath == path else { return }
    let rawShops = resource.value["shops"].array
    mapGeneration += 1
    let signature = "\(requestedPath):\(mapGeneration)"
    let built: ShopMapIndex
    if rawShops.count > 200 {
      built = await Task.detached(priority: .userInitiated) {
        ShopMapIndex.build(from: rawShops, signature: signature)
      }.value
    } else {
      built = ShopMapIndex.build(from: rawShops, signature: signature)
    }
    guard !Task.isCancelled, requestedPath == path else { return }
    mapIndex = built
    loadedPath = requestedPath
  }
  private func filterForm(_ data: JSONValue) -> some View {
    Form {
      Section("类型") {
        FormFields(
          fields: [
            FormField(
              "type", "店铺类型",
              .choice([("", "全部类型")] + data["types"]["all"].array.map { ($0.string, $0.string) }),
              required: false)
          ], values: $filters)
      }
      ForEach(
        [
          ("校园步行距离（米）", "distance_min_m", "distance_max_m"), ("校园步行时间（分钟）", "walk_min", "walk_max"),
          ("点赞数", "likes_min", "likes_max"), ("评价数", "reviews_min", "reviews_max"),
          ("评分（1–5）", "rating_min", "rating_max"),
        ], id: \.0
      ) { item in
        Section(item.0) {
          FormFields(
            fields: [
              FormField(item.1, "最小值", .decimal, required: false),
              FormField(item.2, "最大值", .decimal, required: false),
            ], values: $filters)
        }
      }
    }
  }
}

struct ShopRow: View {
  let shop: JSONValue
  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      HStack {
        Text(shop["name"].string).font(.headline)
        Spacer()
        Text(shop["type"].string).font(.caption).foregroundStyle(.tint)
      }
      Text(shop["address"].string).font(.subheadline).foregroundStyle(.secondary)
      Label(
        "从学校步行 \(shop["campus_walk_min"].string) 分钟 · \(shop["campus_distance_m"].string) 米",
        systemImage: "figure.walk"
      ).font(.caption).foregroundStyle(.secondary)
      HStack {
        RatingView(value: shop["rating_avg"], count: shop["reviews_count"].int)
        Spacer()
        Label(shop["likes_count"].string, systemImage: "heart").font(.caption).foregroundStyle(
          .secondary)
      }
      if !shop["metro_station"].string.isEmpty {
        Label(
          "\(shop["metro_station"].string) \(shop["metro_exit"].string) · \(shop["metro_walk_min"].string) 分钟",
          systemImage: "tram"
        ).font(.caption).foregroundStyle(.secondary)
      }
    }.padding(.vertical, 10)
  }
}

struct ShopMapPoint: Identifiable, Hashable, Sendable {
  let shopID: Int
  let key: String
  var id: String { key }
  let name: String
  let type: String
  let address: String
  let walkMin: String
  let distanceM: String
  let ratingAvg: Double?
  let reviewsCount: Int
  let latitude: Double
  let longitude: Double
  let unitX: Double
  let unitY: Double

  var coordinate: CLLocationCoordinate2D {
    CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
  }

  static func mercatorUnit(latitude: Double, longitude: Double) -> (x: Double, y: Double) {
    let clampedLat = min(max(latitude, -85.05112878), 85.05112878)
    let rad = clampedLat * .pi / 180.0
    let x = (longitude + 180.0) / 360.0
    let y = (1.0 - log(tan(rad) + 1.0 / cos(rad)) / .pi) / 2.0
    return (x, y)
  }
}

struct ShopMapIndex: Equatable, Sendable {
  let signature: String
  let points: [ShopMapPoint]
  let minLat: Double
  let maxLat: Double
  let minLng: Double
  let maxLng: Double

  static let empty = ShopMapIndex(signature: "empty", points: [])

  init(signature: String, points: [ShopMapPoint]) {
    self.signature = signature
    self.points = points
    var loLat = Double.greatestFiniteMagnitude
    var hiLat = -Double.greatestFiniteMagnitude
    var loLng = Double.greatestFiniteMagnitude
    var hiLng = -Double.greatestFiniteMagnitude
    for p in points {
      if p.latitude < loLat { loLat = p.latitude }
      if p.latitude > hiLat { hiLat = p.latitude }
      if p.longitude < loLng { loLng = p.longitude }
      if p.longitude > hiLng { hiLng = p.longitude }
    }
    self.minLat = points.isEmpty ? 0 : loLat
    self.maxLat = points.isEmpty ? 0 : hiLat
    self.minLng = points.isEmpty ? 0 : loLng
    self.maxLng = points.isEmpty ? 0 : hiLng
  }

  static func == (lhs: ShopMapIndex, rhs: ShopMapIndex) -> Bool {
    lhs.signature == rhs.signature
  }

  static func build(from shops: [JSONValue], signature: String? = nil) -> ShopMapIndex {
    var points: [ShopMapPoint] = []
    points.reserveCapacity(shops.count)
    for (idx, shop) in shops.enumerated() {
      guard let lat = shop["lat"].double, let lng = shop["lng"].double,
        lat.isFinite, lng.isFinite, (-90...90).contains(lat), (-180...180).contains(lng)
      else { continue }
      let wgs = GCJ02.wgs84(latitude: lat, longitude: lng)
      let unit = ShopMapPoint.mercatorUnit(latitude: wgs.latitude, longitude: wgs.longitude)
      let shopID = shop["id"].int
      let key = shopID > 0 ? "\(shopID)" : "p-\(idx)-\(Int((wgs.latitude * 1e5).rounded()))-\(Int((wgs.longitude * 1e5).rounded()))"
      points.append(
        ShopMapPoint(
          shopID: shopID,
          key: key,
          name: shop["name"].string,
          type: shop["type"].string,
          address: shop["address"].string,
          walkMin: shop["campus_walk_min"].string,
          distanceM: shop["campus_distance_m"].string,
          ratingAvg: shop["rating_avg"].double,
          reviewsCount: shop["reviews_count"].int,
          latitude: wgs.latitude,
          longitude: wgs.longitude,
          unitX: unit.x,
          unitY: unit.y
        ))
    }
    let resolvedSig: String
    if let signature {
      resolvedSig = signature
    } else if points.isEmpty {
      resolvedSig = "empty"
    } else if points.count == 1 {
      let p = points[0]
      resolvedSig = "single:\(p.key):\(p.name):\(p.latitude):\(p.longitude)"
    } else {
      resolvedSig = "list:\(points.count):\(points.first?.key ?? ""):\(points.last?.key ?? "")"
    }
    return ShopMapIndex(signature: resolvedSig, points: points)
  }

  func suggestedRegion() -> MKCoordinateRegion {
    if points.isEmpty {
      return ShopMapClusterer.campusInitialRegion
    }
    if points.count == 1 {
      return MKCoordinateRegion(
        center: points[0].coordinate,
        span: MKCoordinateSpan(latitudeDelta: 0.008, longitudeDelta: 0.008))
    }
    let latSpan = maxLat - minLat
    let lngSpan = maxLng - minLng
    if latSpan <= 0.08 && lngSpan <= 0.08 {
      return MKCoordinateRegion(
        center: CLLocationCoordinate2D(latitude: (minLat + maxLat) * 0.5, longitude: (minLng + maxLng) * 0.5),
        span: MKCoordinateSpan(
          latitudeDelta: max(latSpan * 1.35, 0.008),
          longitudeDelta: max(lngSpan * 1.35, 0.008)))
    }
    return ShopMapClusterer.campusInitialRegion
  }
}

struct ShopMapCluster: Identifiable, Equatable, Sendable {
  let id: String
  let count: Int
  let latitude: Double
  let longitude: Double
  let unitX: Double
  let unitY: Double
  let minLat: Double
  let maxLat: Double
  let minLng: Double
  let maxLng: Double
  let shops: [ShopMapPoint]

  var singleShop: ShopMapPoint? { count == 1 ? shops.first : nil }
  var coordinate: CLLocationCoordinate2D {
    CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
  }

  func isSplittable(currentZoom: Double) -> Bool {
    currentZoom < ShopMapClusterer.maxZoomLevel - 0.35
      && (maxLat - minLat > 0.00025 || maxLng - minLng > 0.00025)
  }

  func zoomTargetRegion(currentSpan: MKCoordinateSpan) -> MKCoordinateRegion {
    let padLat = max((maxLat - minLat) * 1.45, 0.0018)
    let padLng = max((maxLng - minLng) * 1.45, 0.0018)
    let nextLat = max(min(padLat, currentSpan.latitudeDelta * 0.45), 0.0012)
    let nextLng = max(min(padLng, currentSpan.longitudeDelta * 0.45), 0.0012)
    return MKCoordinateRegion(
      center: coordinate,
      span: MKCoordinateSpan(latitudeDelta: nextLat, longitudeDelta: nextLng))
  }
}

struct ShopMapClusterResult: Equatable, Sendable {
  let clusters: [ShopMapCluster]
  let visibleShopCount: Int
  let zoom: Double

  static let empty = ShopMapClusterResult(clusters: [], visibleShopCount: 0, zoom: 14.0)
}

enum ShopMapClusterer {
  static let campusCoordinate = GCJ02.wgs84(latitude: 31.2989, longitude: 120.6227)
  static let gusuCenterCoordinate = GCJ02.wgs84(latitude: 31.317748, longitude: 120.597977)
  static let campusInitialRegion = MKCoordinateRegion(
    center: campusCoordinate,
    span: MKCoordinateSpan(latitudeDelta: 0.042, longitudeDelta: 0.042))
  static let gusuOverviewRegion = MKCoordinateRegion(
    center: gusuCenterCoordinate,
    span: MKCoordinateSpan(latitudeDelta: 0.15, longitudeDelta: 0.15))
  static let gusuSafeBoundsRegion = MKCoordinateRegion(
    center: gusuCenterCoordinate,
    span: MKCoordinateSpan(latitudeDelta: 0.30, longitudeDelta: 0.30))
  static let maxVisibleMarkers = 96
  static let maxZoomLevel = 18.0

  private struct Bucket {
    let col: Int
    let row: Int
    var sumLat: Double = 0
    var sumLng: Double = 0
    var sumUnitX: Double = 0
    var sumUnitY: Double = 0
    var minLat: Double = Double.greatestFiniteMagnitude
    var maxLat: Double = -Double.greatestFiniteMagnitude
    var minLng: Double = Double.greatestFiniteMagnitude
    var maxLng: Double = -Double.greatestFiniteMagnitude
    var shops: [ShopMapPoint] = []

    var count: Int { shops.count }
    var avgUnitX: Double { sumUnitX / Double(max(count, 1)) }
    var avgUnitY: Double { sumUnitY / Double(max(count, 1)) }

    mutating func append(_ p: ShopMapPoint) {
      sumLat += p.latitude
      sumLng += p.longitude
      sumUnitX += p.unitX
      sumUnitY += p.unitY
      if p.latitude < minLat { minLat = p.latitude }
      if p.latitude > maxLat { maxLat = p.latitude }
      if p.longitude < minLng { minLng = p.longitude }
      if p.longitude > maxLng { maxLng = p.longitude }
      shops.append(p)
    }

    mutating func merge(_ other: Bucket) {
      sumLat += other.sumLat
      sumLng += other.sumLng
      sumUnitX += other.sumUnitX
      sumUnitY += other.sumUnitY
      if other.minLat < minLat { minLat = other.minLat }
      if other.maxLat > maxLat { maxLat = other.maxLat }
      if other.minLng < minLng { minLng = other.minLng }
      if other.maxLng > maxLng { maxLng = other.maxLng }
      shops.append(contentsOf: other.shops)
    }
  }

  static func zoomLevel(for region: MKCoordinateRegion, viewportWidth: CGFloat) -> Double {
    let width = max(Double(viewportWidth), 240.0)
    let lngDelta = max(region.span.longitudeDelta, 1e-6)
    let worldWidth = width * 360.0 / lngDelta
    return min(max(log2(max(worldWidth / 256.0, 1.0)), 9.0), 19.0)
  }

  static func cluster(
    points: [ShopMapPoint],
    region: MKCoordinateRegion,
    viewportSize: CGSize
  ) -> ShopMapClusterResult {
    let zoom = zoomLevel(for: region, viewportWidth: viewportSize.width)
    guard !points.isEmpty else {
      return ShopMapClusterResult(clusters: [], visibleShopCount: 0, zoom: zoom)
    }
    if points.count == 1 {
      let p = points[0]
      let single = ShopMapCluster(
        id: "s-\(p.key)", count: 1, latitude: p.latitude, longitude: p.longitude,
        unitX: p.unitX, unitY: p.unitY, minLat: p.latitude, maxLat: p.latitude,
        minLng: p.longitude, maxLng: p.longitude, shops: [p])
      return ShopMapClusterResult(clusters: [single], visibleShopCount: 1, zoom: zoom)
    }

    let strictHalfLat = max(region.span.latitudeDelta * 0.5, 0.0005)
    let strictHalfLng = max(region.span.longitudeDelta * 0.5, 0.0005)
    let strictMinLat = region.center.latitude - strictHalfLat
    let strictMaxLat = region.center.latitude + strictHalfLat
    let strictMinLng = region.center.longitude - strictHalfLng
    let strictMaxLng = region.center.longitude + strictHalfLng

    // 25% margin outside visible viewport keeps panning smooth without blank edges.
    let padMinLat = region.center.latitude - strictHalfLat * 1.5
    let padMaxLat = region.center.latitude + strictHalfLat * 1.5
    let padMinLng = region.center.longitude - strictHalfLng * 1.5
    let padMaxLng = region.center.longitude + strictHalfLng * 1.5

    let qZoom = min(max(floor(zoom * 2.0) / 2.0, 9.0), 18.5)
    let qZoomKey = Int((qZoom * 2.0).rounded())
    let cellPts: Double = zoom < 15.5 ? 60.0 : (zoom < 17.0 ? 48.0 : 36.0)
    let qWorldSize = 256.0 * pow(2.0, qZoom)
    let cellUnit = cellPts / qWorldSize

    var buckets: [Int64: Bucket] = [:]
    buckets.reserveCapacity(128)
    var visibleShopCount = 0

    for p in points {
      guard p.latitude >= padMinLat && p.latitude <= padMaxLat
        && p.longitude >= padMinLng && p.longitude <= padMaxLng
      else { continue }
      if p.latitude >= strictMinLat && p.latitude <= strictMaxLat
        && p.longitude >= strictMinLng && p.longitude <= strictMaxLng
      {
        visibleShopCount += 1
      }
      let col = Int(floor(p.unitX / cellUnit))
      let row = Int(floor(p.unitY / cellUnit))
      let packed = (Int64(col) << 32) | Int64(UInt32(bitPattern: Int32(truncatingIfNeeded: row)))
      if buckets[packed] == nil {
        buckets[packed] = Bucket(col: col, row: row)
      }
      buckets[packed]!.append(p)
    }

    guard !buckets.isEmpty else {
      return ShopMapClusterResult(clusters: [], visibleShopCount: visibleShopCount, zoom: zoom)
    }

    var sorted = buckets.values.sorted {
      $0.col == $1.col ? $0.row < $1.row : $0.col < $1.col
    }

    var minSepUnit = (cellPts * 0.68) / qWorldSize
    for _ in 0..<3 {
      let sepSq = minSepUnit * minSepUnit
      var merged: [Bucket] = []
      merged.reserveCapacity(sorted.count)
      for bucket in sorted {
        let bx = bucket.avgUnitX
        let by = bucket.avgUnitY
        var targetIndex: Int?
        var bestDistSq = sepSq
        for i in merged.indices {
          let dx = bx - merged[i].avgUnitX
          let dy = by - merged[i].avgUnitY
          let dSq = dx * dx + dy * dy
          if dSq <= bestDistSq {
            bestDistSq = dSq
            targetIndex = i
          }
        }
        if let idx = targetIndex {
          merged[idx].merge(bucket)
        } else {
          merged.append(bucket)
        }
      }
      sorted = merged
      if sorted.count <= maxVisibleMarkers { break }
      minSepUnit *= 1.38
    }

    let clusters = sorted.map { b -> ShopMapCluster in
      let n = Double(b.count)
      let id = b.count == 1 ? "s-\(b.shops[0].key)" : "c-\(qZoomKey)-\(b.col)-\(b.row)"
      return ShopMapCluster(
        id: id,
        count: b.count,
        latitude: b.sumLat / n,
        longitude: b.sumLng / n,
        unitX: b.sumUnitX / n,
        unitY: b.sumUnitY / n,
        minLat: b.minLat,
        maxLat: b.maxLat,
        minLng: b.minLng,
        maxLng: b.maxLng,
        shops: b.shops)
    }

    return ShopMapClusterResult(clusters: clusters, visibleShopCount: visibleShopCount, zoom: zoom)
  }

  static func formatCount(_ count: Int) -> String {
    count >= 1000 ? String(format: "%.1fk", Double(count) / 1000.0) : "\(count)"
  }
}

private final class ShopMapCameraTracker {
  var currentRegion: MKCoordinateRegion = ShopMapClusterer.campusInitialRegion
  var lastClusteredRegion: MKCoordinateRegion?
  var lastClusteredZoom: Double = 14.0
  var lastViewportWidth: CGFloat = 390
}

struct ShopsMap: View {
  let index: ShopMapIndex
  var wideFloatingLayout: Bool = false
  var leadingObstruction: CGFloat = 0
  @State private var position: MapCameraPosition
  @State private var clusterResult = ShopMapClusterResult.empty
  @State private var selectedShop: ShopMapPoint?
  @State private var activeCluster: ShopMapCluster?
  @State private var viewportSize = CGSize(width: 390, height: 640)
  @State private var cameraTracker = ShopMapCameraTracker()

  init(
    index: ShopMapIndex,
    wideFloatingLayout: Bool = false,
    leadingObstruction: CGFloat = 0
  ) {
    self.index = index
    self.wideFloatingLayout = wideFloatingLayout
    self.leadingObstruction = leadingObstruction
    let initial = index.suggestedRegion()
    _position = State(initialValue: .region(initial))
  }

  init(shops: [JSONValue]) {
    self.init(index: ShopMapIndex.build(from: shops))
  }

  private var isSingleMode: Bool { index.points.count == 1 }

  private var mapBounds: MapCameraBounds {
    if isSingleMode {
      return MapCameraBounds(minimumDistance: 180, maximumDistance: 80_000)
    }
    return MapCameraBounds(
      centerCoordinateBounds: ShopMapClusterer.gusuSafeBoundsRegion,
      minimumDistance: 180,
      maximumDistance: 45_000)
  }

  var body: some View {
    GeometryReader { proxy in
      Map(position: $position, bounds: mapBounds) {
        if !isSingleMode {
          Annotation("苏州中学本部", coordinate: ShopMapClusterer.campusCoordinate) {
            Image(systemName: "building.columns.fill")
              .font(.caption.bold())
              .foregroundStyle(.white)
              .frame(width: 28, height: 28)
              .background(Color.indigo, in: .circle)
              .overlay(Circle().stroke(.white, lineWidth: 2))
              .shadow(color: .black.opacity(0.2), radius: 3, y: 1)
              .accessibilityLabel("苏州中学本部")
          }
        }
        ForEach(clusterResult.clusters) { cluster in
          if let shop = cluster.singleShop {
            Annotation(isSingleMode ? shop.name : "", coordinate: shop.coordinate) {
              singlePin(shop)
            }
          } else {
            Annotation("", coordinate: cluster.coordinate) {
              clusterBadge(cluster)
            }
          }
        }
      }
      .mapControls {
        MapCompass()
        MapScaleView()
      }
      .onMapCameraChange(frequency: .continuous) { context in
        cameraTracker.currentRegion = context.region
        reclusterIfNeeded(region: context.region, force: false)
      }
      .onMapCameraChange(frequency: .onEnd) { context in
        cameraTracker.currentRegion = context.region
        reclusterIfNeeded(region: context.region, force: true)
      }
      .onAppear {
        viewportSize = proxy.size
        let initial = index.suggestedRegion()
        cameraTracker.currentRegion = initial
        position = .region(initial)
        reclusterIfNeeded(region: initial, force: true)
      }
      .onChange(of: proxy.size) { _, newSize in
        guard newSize.width > 1 && newSize.height > 1 else { return }
        viewportSize = newSize
        reclusterIfNeeded(region: cameraTracker.currentRegion, force: true)
      }
      .onChange(of: index) { _, newIndex in
        selectedShop = nil
        activeCluster = nil
        let target = newIndex.suggestedRegion()
        cameraTracker.currentRegion = target
        cameraTracker.lastClusteredRegion = nil
        position = .region(target)
        reclusterIfNeeded(region: target, force: true)
      }
      .overlay(alignment: wideFloatingLayout ? .topTrailing : .topLeading) {
        if !isSingleMode && !index.points.isEmpty {
          Text("视野内 \(clusterResult.visibleShopCount) 家 · 共 \(index.points.count) 家")
            .font(.caption.weight(.medium))
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .sytimeGlassSurface(in: Capsule())
            .padding(.horizontal, wideFloatingLayout ? 16 : 12)
            .padding(.top, wideFloatingLayout ? 14 : 12)
            .accessibilityLabel("当前视野内有 \(clusterResult.visibleShopCount) 家店铺，共 \(index.points.count) 家")
        }
      }
      .overlay(alignment: isSingleMode ? .bottomTrailing : .trailing) {
        if isSingleMode {
          Button("回到店铺位置", systemImage: "scope") {
            let target = index.suggestedRegion()
            withAnimation(.easeInOut(duration: 0.25)) {
              position = .region(target)
            }
          }
          .labelStyle(.iconOnly)
          .padding(10)
          .sytimeGlassSurface()
          .padding(12)
        } else {
          VStack(spacing: 14) {
            Button("放大地图", systemImage: "plus.magnifyingglass") { zoomBy(factor: 0.5) }
            Button("缩小地图", systemImage: "minus.magnifyingglass") { zoomBy(factor: 2.0) }
            Button("回到姑苏区全域", systemImage: "arrow.up.left.and.arrow.down.right") {
              selectedShop = nil
              withAnimation(.easeInOut(duration: 0.3)) {
                position = .region(ShopMapClusterer.gusuOverviewRegion)
              }
            }
          }
          .labelStyle(.iconOnly)
          .padding()
          .sytimeGlassSurface(in: .capsule)
          .padding(wideFloatingLayout ? 16 : 12)
        }
      }
      .overlay(alignment: wideFloatingLayout ? .bottomTrailing : .bottom) {
        if let shop = selectedShop, !isSingleMode {
          selectedShopCard(shop)
            .frame(maxWidth: wideFloatingLayout ? 420 : .infinity)
            .padding(.leading, wideFloatingLayout ? max(16, leadingObstruction + 8) : 12)
            .padding(.trailing, wideFloatingLayout ? 16 : 12)
            .padding(.bottom, wideFloatingLayout ? 16 : 12)
            .transition(.move(edge: .bottom).combined(with: .opacity))
        }
      }
      .sheet(item: $activeCluster) { cluster in
        NavigationStack {
          List(cluster.shops) { shop in
            if shop.shopID > 0 {
              NavigationLink(value: AppRoute.shop(shop.shopID)) {
                clusterShopRow(shop)
              }
            } else {
              clusterShopRow(shop)
            }
          }
          .navigationTitle("此处有 \(cluster.count) 家店铺")
          .navigationBarTitleDisplayMode(.inline)
          .navigationDestination(for: AppRoute.self) { RouteView(route: $0) }
          .toolbar {
            ToolbarItem(placement: .cancellationAction) {
              Button("关闭") { activeCluster = nil }
            }
          }
        }
        .presentationDetents([.medium, .large])
      }
      .accessibilityLabel("周边店铺分布地图")
    }
  }

  @ViewBuilder private func singlePin(_ shop: ShopMapPoint) -> some View {
    let isSelected = selectedShop?.key == shop.key
    Button {
      if !isSingleMode {
        withAnimation(.easeInOut(duration: 0.2)) {
          selectedShop = shop
        }
      }
    } label: {
      Image(systemName: "fork.knife")
        .font(isSelected ? .callout.bold() : .caption.bold())
        .foregroundStyle(.white)
        .frame(width: isSelected ? 38 : 32, height: isSelected ? 38 : 32)
        .background(isSelected ? Color.orange : Color.accentColor, in: .circle)
        .overlay(Circle().stroke(.white, lineWidth: isSelected ? 2.5 : 2))
        .shadow(color: .black.opacity(0.22), radius: 3, y: 1.5)
    }
    .buttonStyle(.plain)
    .accessibilityLabel("查看\(shop.name)")
  }

  @ViewBuilder private func clusterBadge(_ cluster: ShopMapCluster) -> some View {
    let diameter: CGFloat =
      cluster.count >= 1000 ? 50 : cluster.count >= 100 ? 46 : cluster.count >= 10 ? 42 : 36
    Button {
      let currentZoom = ShopMapClusterer.zoomLevel(
        for: cameraTracker.currentRegion, viewportWidth: viewportSize.width)
      if cluster.isSplittable(currentZoom: currentZoom) {
        selectedShop = nil
        let target = cluster.zoomTargetRegion(currentSpan: cameraTracker.currentRegion.span)
        withAnimation(.easeInOut(duration: 0.28)) {
          position = .region(target)
        }
      } else {
        activeCluster = cluster
      }
    } label: {
      Text(ShopMapClusterer.formatCount(cluster.count))
        .font(.system(size: cluster.count >= 100 ? 12 : 13, weight: .bold, design: .rounded))
        .foregroundStyle(.white)
        .frame(width: diameter, height: diameter)
        .background(Color.accentColor, in: .circle)
        .overlay(Circle().stroke(.white, lineWidth: 2))
        .padding(4)
        .background(Color.accentColor.opacity(0.22), in: .circle)
        .shadow(color: .black.opacity(0.18), radius: 3, y: 1.5)
    }
    .buttonStyle(.plain)
    .accessibilityLabel("\(cluster.count) 家店铺，点击展开")
  }

  private func selectedShopCard(_ shop: ShopMapPoint) -> some View {
    HStack(spacing: 12) {
      VStack(alignment: .leading, spacing: 4) {
        Text(shop.name).font(.headline).lineLimit(1)
        HStack(spacing: 6) {
          if !shop.type.isEmpty {
            Text(shop.type).foregroundStyle(.tint)
          }
          if !shop.walkMin.isEmpty {
            Text("· 步行 \(shop.walkMin) 分钟").foregroundStyle(.secondary)
          }
          if let rating = shop.ratingAvg {
            Text(String(format: "· %.1f★", rating)).foregroundStyle(.orange)
          }
        }
        .font(.caption)
        .lineLimit(1)
        if !shop.address.isEmpty {
          Text(shop.address).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
        }
      }
      Spacer(minLength: 4)
      if shop.shopID > 0 {
        NavigationLink("查看详情", value: AppRoute.shop(shop.shopID))
          .sytimeProminentButtonStyle()
          .controlSize(.small)
      }
      Button {
        withAnimation(.easeInOut(duration: 0.18)) { selectedShop = nil }
      } label: {
        Image(systemName: "xmark.circle.fill")
          .font(.title3)
          .foregroundStyle(.secondary)
      }
      .buttonStyle(.plain)
      .accessibilityLabel("关闭店铺卡片")
    }
    .padding(14)
    .sytimeGlassSurface(in: RoundedRectangle(cornerRadius: 20, style: .continuous))
  }

  private func clusterShopRow(_ shop: ShopMapPoint) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      HStack {
        Text(shop.name).font(.headline)
        Spacer()
        if !shop.type.isEmpty {
          Text(shop.type).font(.caption).foregroundStyle(.tint)
        }
      }
      if !shop.address.isEmpty {
        Text(shop.address).font(.caption).foregroundStyle(.secondary).lineLimit(1)
      }
      HStack(spacing: 8) {
        if !shop.walkMin.isEmpty {
          Label("步行 \(shop.walkMin) 分钟", systemImage: "figure.walk")
        }
        if let rating = shop.ratingAvg {
          Label(String(format: "%.1f", rating), systemImage: "star.fill").foregroundStyle(.orange)
        } else {
          Text("暂无评分")
        }
      }
      .font(.caption2)
      .foregroundStyle(.secondary)
    }
    .padding(.vertical, 2)
  }

  private func zoomBy(factor: Double) {
    let cur = cameraTracker.currentRegion
    let nextLat = min(max(cur.span.latitudeDelta * factor, 0.0012), 0.28)
    let nextLng = min(max(cur.span.longitudeDelta * factor, 0.0012), 0.28)
    withAnimation(.easeInOut(duration: 0.25)) {
      position = .region(
        MKCoordinateRegion(
          center: cur.center,
          span: MKCoordinateSpan(latitudeDelta: nextLat, longitudeDelta: nextLng)))
    }
  }

  private func reclusterIfNeeded(region: MKCoordinateRegion, force: Bool) {
    let currentZoom = ShopMapClusterer.zoomLevel(for: region, viewportWidth: viewportSize.width)
    if !force, let prev = cameraTracker.lastClusteredRegion {
      let latShift = abs(region.center.latitude - prev.center.latitude)
      let lngShift = abs(region.center.longitude - prev.center.longitude)
      let zoomShift = abs(currentZoom - cameraTracker.lastClusteredZoom)
      let panThresholdLat = prev.span.latitudeDelta * 0.22
      let panThresholdLng = prev.span.longitudeDelta * 0.22
      if latShift < panThresholdLat && lngShift < panThresholdLng && zoomShift < 0.65 {
        return
      }
    }
    cameraTracker.lastClusteredRegion = region
    cameraTracker.lastClusteredZoom = currentZoom
    cameraTracker.lastViewportWidth = viewportSize.width
    let next = ShopMapClusterer.cluster(
      points: index.points, region: region, viewportSize: viewportSize)
    if next != clusterResult {
      clusterResult = next
    }
  }
}

/// The server uses AMap GCJ-02 coordinates; MapKit's public coordinate model uses WGS-84.
enum GCJ02 {
  static func wgs84(latitude lat: Double, longitude lng: Double) -> CLLocationCoordinate2D {
    guard (72.004...137.8347).contains(lng), (0.8293...55.8271).contains(lat) else {
      return .init(latitude: lat, longitude: lng)
    }
    let x = lng - 105
    let y = lat - 35
    let pi = Double.pi
    var dLat = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * sqrt(abs(x))
    dLat += (20 * sin(6 * x * pi) + 20 * sin(2 * x * pi)) * 2 / 3
    dLat += (20 * sin(y * pi) + 40 * sin(y / 3 * pi)) * 2 / 3
    dLat += (160 * sin(y / 12 * pi) + 320 * sin(y * pi / 30)) * 2 / 3
    var dLng = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * sqrt(abs(x))
    dLng += (20 * sin(6 * x * pi) + 20 * sin(2 * x * pi)) * 2 / 3
    dLng += (20 * sin(x * pi) + 40 * sin(x / 3 * pi)) * 2 / 3
    dLng += (150 * sin(x / 12 * pi) + 300 * sin(x / 30 * pi)) * 2 / 3
    let rad = lat / 180 * pi
    let magic = 1 - 0.00669342162296594323 * pow(sin(rad), 2)
    dLat = dLat * 180 / ((6_378_245 * (1 - 0.00669342162296594323)) / (magic * sqrt(magic)) * pi)
    dLng = dLng * 180 / (6_378_245 / sqrt(magic) * cos(rad) * pi)
    return .init(latitude: lat - dLat, longitude: lng - dLng)
  }
}

struct ShopDetailView: View {
  @Environment(AppModel.self) private var app
  let id: Int
  @State private var detail = Resource()
  @State private var mine: JSONValue = .null
  @State private var writing = false
  @State private var collecting = false
  @State private var deleting = false
  @State private var busy = false
  @State private var reviewRevision = 0
  var body: some View {
    Group {
      if detail.value.isNull {
        if let error = detail.error {
          FailureView(message: error) { await load() }
        } else {
          ProgressView()
        }
      } else {
        let shop = detail.value["shop"]
        GeometryReader { geometry in
          let split =
            geometry.size.width >= 760
            && (app.user["shop_layout_mode"].string != "manual"
              || app.user["shop_layout"].string == "split")
          HStack(spacing: 0) {
            List {
              information(shop)
              if !split { opinions() }
              if let error = detail.error {
                Section {
                  Text(error).foregroundStyle(.red)
                  Button("重试") { Task { await load() } }
                }
              }
            }.refreshable { await load() }
            if split {
              Divider()
              List { opinions() }.frame(maxWidth: .infinity).refreshable { await load() }
            }
          }
        }
        .sheet(isPresented: $writing) {
          NavigationStack {
            ReviewEditor(
              kind: .shop(id, shop["name"].string, mine),
              onSaved: {
                reviewRevision += 1
                Task { await load() }
              })
          }
        }
        .sheet(isPresented: $collecting) { NavigationStack { CollectionPicker(shopID: id) } }
      }
    }
    .navigationTitle("店铺详情").navigationBarTitleDisplayMode(.inline)
    .task(id: app.sessionRevision) { await load() }
    .confirmationDialog(
      "删除自己的评价？删除后无法恢复，并撤回相关待审修改。", isPresented: $deleting, titleVisibility: .visible
    ) {
      Button("删除评价", role: .destructive) {
        Task {
          if await app.act("/api/shops/\(id)/reviews/me", method: "DELETE", success: "评价已删除") {
            reviewRevision += 1
            await load()
          }
        }
      }
    }
  }
  @ViewBuilder private func information(_ shop: JSONValue) -> some View {
    Section {
      Text(shop["name"].string).font(.largeTitle.bold())
      RatingView(value: shop["rating_avg"], count: shop["reviews_count"].int)
      Text("\(shop["type"].string) · \(shop["ratings_count"].string) 人评分").font(.subheadline)
        .foregroundStyle(.secondary)
      HStack(spacing: 12) { actions(shop) }.sytimeGlassButtonStyle().fixedSize(
        horizontal: false, vertical: true
      ).padding(.vertical, 4)
    }
    Section("找到这家店") {
      Text(shop["address"].string).textSelection(.enabled)
      if !shop["location_note"].string.isEmpty {
        Text(shop["location_note"].string).foregroundStyle(.secondary)
      }
      LabeledContent(
        "校园步行",
        value: "\(shop["campus_distance_m"].string) 米 · \(shop["campus_walk_min"].string) 分钟")
      LabeledContent(
        "地铁步行",
        value:
          "\(shop["metro_station"].string) \(shop["metro_exit"].string) · \(shop["metro_distance_m"].string) 米 · \(shop["metro_walk_min"].string) 分钟"
      )
      ShopsMap(shops: [shop]).frame(height: 260).listRowInsets(EdgeInsets())
      if let url = URL(
        string:
          "https://uri.amap.com/marker?position=\(shop["lng"].string),\(shop["lat"].string)&coordinate=gaode"
      ) {
        Link("在高德地图打开", destination: url)
      }
      if let url = URL(string: shop["dianping_url"].string), url.scheme == "https",
        let host = url.host, host == "dianping.com" || host.hasSuffix(".dianping.com")
      {
        Link("在大众点评查看", destination: url)
      }
    }
    Section("店铺菜品") {
      if shop["dishes"].array.isEmpty { Text("暂无菜品目录").foregroundStyle(.secondary) }
      ForEach(shop["dishes"].array, id: \.self) {
        LabeledContent($0["name"].string, value: money($0["price"]))
      }
    }
  }
  @ViewBuilder private func opinions() -> some View {
    if !mine.isNull {
      Section("我的评价") {
        RatingView(value: mine["rating"])
        Text(mine["content"].string)
        Button("修改评价") { writing = true }
        Button("删除评价", role: .destructive) { deleting = true }
      }
    }
    Section("同学们的评价") { PagedReviews(path: "/api/shops/\(id)/reviews").id(reviewRevision) }
  }
  @ViewBuilder private func actions(_ shop: JSONValue) -> some View {
    Button {
      Task {
        guard app.requireAccount(student: true), !busy else { return }
        busy = true
        defer { busy = false }
        do {
          _ = try await app.api.request("/api/shops/\(id)/like", method: "POST")
          await load()
        } catch { app.notice = error.localizedDescription }
      }
    } label: {
      Label(
        "\(shop["likes_count"].string) 点赞",
        systemImage: shop["user_liked"].flag ? "heart.fill" : "heart")
    }.disabled(busy)
    Button {
      if app.requireAccount(student: true) { writing = true }
    } label: {
      Label("写评价", systemImage: "square.and.pencil")
    }
    Button {
      if app.requireAccount() { collecting = true }
    } label: {
      Label("收藏", systemImage: "bookmark")
    }
  }
  private func load() async {
    await detail.load(app.api, "/api/shops/\(id)")
    do { mine = try await app.api.request("/api/shops/\(id)/reviews?limit=1")["my_review"] } catch {
      // Review list exposes its own retry state.
    }
  }
}

struct ShopRecommendationView: View {
  @Environment(AppModel.self) private var app
  var body: some View {
    APIContent(path: "/api/shops/meta") { data in
      NativeForm(
        title: "推荐新店铺", path: "/api/shops",
        fields: [
          FormField("name", "店铺名称", max: 80), FormField("address", "道路、门牌号", max: 200),
          FormField(
            "type", "类型（最多八字）", max: 8,
            help: "已有类型：" + data["types"]["all"].array.map(\.string).joined(separator: "、")),
          FormField("lat", "高德纬度 GCJ-02", .decimal), FormField("lng", "高德经度 GCJ-02", .decimal),
          FormField("campus_distance_m", "校园步行距离（米）", .decimal),
          FormField("campus_walk_min", "校园步行时间（分钟）", .decimal),
          FormField("metro_station", "地铁站"), FormField("metro_exit", "地铁出口"),
          FormField("metro_distance_m", "地铁步行距离（米）", .decimal),
          FormField("metro_walk_min", "地铁步行时间（分钟）", .decimal),
          FormField("location_note", "位置补充（可选）", .multiline, required: false, max: 500),
          FormField("dianping_url", "大众点评链接（可选）", required: false),
        ], explanation: "收录范围：\(data["area"]["text"].string)。请从高德地图核对坐标与步行路线，学生每天最多推荐 10 家。",
        success: "店铺推荐已提交审核，通过后收录", coordinatePreview: true)
    }
  }
}

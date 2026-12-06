import SceneKit
import SwiftUI
import UIKit
import UIKit.UIGestureRecognizerSubclass

// Each mode uses the same survey and local coordinates as the website.
enum CampusMapMode: String, CaseIterable, Identifiable {
  case overview = "2.5D"
  case flat = "2D"
  case experimental = "实验性"
  var id: String { rawValue }
  var initialPitch: Double { self == .flat ? 0 : self == .experimental ? 42 : 32 }
  var maximumPitch: Double { self == .flat ? 0 : self == .experimental ? 60 : 55 }
  var initialBearing: Double { self == .experimental ? -18 : -22 }
}

struct CampusSceneData: Decodable {
  struct Shape: Decodable {
    let rings: [[[Double]]]
    let line: Bool
    let width: Double
    let color: String
    let place: String?
    let building: Bool
    let height: Double
    let base: Double
  }
  struct Mesh: Decodable {
    let place: String?
    let color: String
    let vertices: [Float]
  }
  struct Detail: Decodable {
    let text: String
    let height: Double
  }
  let overview: [Shape]
  let experimental: [Shape]
  let meshes: [Mesh]
  let details: [String: Detail]
  static let bundled: CampusSceneData? = {
    guard let url = Bundle.main.url(forResource: "CampusScene", withExtension: "json"),
      let data = try? Data(contentsOf: url)
    else { return nil }
    return try? JSONDecoder().decode(Self.self, from: data)
  }()
}

struct CampusCamera: Equatable {
  var x: Double = 0
  var z: Double = 0
  var scale: Double = 850
  var bearing: Double = -22
  var pitch: Double = 32
  var compassBearing: Int {
    Int((atan2(sin(bearing * .pi / 180), cos(bearing * .pi / 180)) * 180 / .pi).rounded())
  }
  mutating func faceNorth() { bearing = (bearing / 360).rounded() * 360 }
  mutating func constrain(mode: CampusMapMode, fit: Double) {
    x = min(600, max(-600, x))
    z = min(870, max(-870, z))
    scale = min(fit * 1.5, max(fit / 10, scale))
    pitch = min(mode.maximumPitch, max(0, pitch))
  }
}

struct CampusAtlas: UIViewRepresentable {
  let places: [CampusPlace]
  let selected: String?
  let mode: CampusMapMode
  var isDark: Bool = false
  let reset: Int
  let zoomCommand: Int
  let northCommand: Int
  let pitchCommand: Int
  let onSelect: (CampusPlace) -> Void
  func makeUIView(context: Context) -> AtlasMapView { AtlasMapView() }
  func updateUIView(_ view: AtlasMapView, context: Context) {
    view.onSelect = onSelect
    view.configure(
      places, selected: selected, mode: mode, isDark: isDark, reset: reset,
      zoom: zoomCommand, north: northCommand, pitch: pitchCommand)
  }
  static func dismantleUIView(_ view: AtlasMapView, coordinator: ()) { view.stopMotion() }
}

enum CampusMapPalette {
  static let lightBackground = UIColor(campusHex: "#f0eee5")
  static let darkBackground = UIColor(campusHex: "#141916")
  private static let darkHexMap: [String: String] = [
    "#f0eee5": "#141916",
    "#e3dfd6": "#1c231f",
    "#e4e9d4": "#1a241e",
    "#e5ddc8": "#252c28",
    "#d5d6c7": "#252c28",
    "#e2daca": "#232925",
    "#c1d7ac": "#243829",
    "#cbdcb8": "#29402e",
    "#a3d2d8": "#1d3c47",
    "#82b3ac": "#234542",
    "#d8a185": "#5b4136",
    "#cb927e": "#5c3932",
    "#bb675b": "#633630",
    "#8cae8d": "#253f2a",
    "#a0bb81": "#2c472c",
    "#84b078": "#26422a",
    "#a9c696": "#325236",
    "#91b980": "#2e4e32",
    "#fffdf4": "#343e38",
    "#fffbed": "#8fa195",
    "#b2ada0": "#474e48",
    "#ede3cc": "#4a483f",
    "#dfb58e": "#664c38",
    "#e8c990": "#695637",
    "#c5cddb": "#434e61",
    "#e4b89e": "#684b3e",
    "#d6d8cf": "#474d49",
    "#eee8da": "#524f46",
    "#cfbea5": "#594c3d",
    "#e9deca": "#595143",
    "#c58566": "#6b4333",
    "#9f6e54": "#5a3b2c",
  ]
  static func darkColor(for hex: String) -> UIColor {
    if let mapped = darkHexMap[hex.lowercased()] {
      return UIColor(campusHex: mapped)
    }
    let rgb = UInt32(hex.dropFirst(), radix: 16) ?? 0x808080
    let r = Double((rgb >> 16) & 255) / 255
    let g = Double((rgb >> 8) & 255) / 255
    let b = Double(rgb & 255) / 255
    let luma = 0.299 * r + 0.587 * g + 0.114 * b
    let dr = min(1, max(0, (luma + (r - luma) * 0.85) * 0.45 + 0.05))
    let dg = min(1, max(0, (luma + (g - luma) * 0.85) * 0.47 + 0.06))
    let db = min(1, max(0, (luma + (b - luma) * 0.85) * 0.48 + 0.06))
    return UIColor(red: dr, green: dg, blue: db, alpha: 1)
  }
  static func selectionEmission(dark: Bool) -> UIColor {
    dark
      ? UIColor(red: 0.18, green: 0.34, blue: 0.22, alpha: 1)
      : UIColor(red: 0.12, green: 0.20, blue: 0.08, alpha: 1)
  }
  static func labelText(dark: Bool) -> UIColor {
    dark ? UIColor(campusHex: "#e4ece6") : UIColor(campusHex: "#465348")
  }
  static func labelBackground(dark: Bool) -> UIColor {
    dark
      ? UIColor(campusHex: "#1b231e").withAlphaComponent(0.90)
      : UIColor(campusHex: "#fffdf4").withAlphaComponent(0.88)
  }
}

final class AtlasMapView: UIView, UIGestureRecognizerDelegate {
  private let sceneView = SCNView()
  private let cameraNode = SCNNode()
  private let ambientLight = SCNLight()
  private let sunLight = SCNLight()
  private let overview = SCNNode()
  private let experimental = SCNNode()
  private var themedMaterials: [(material: SCNMaterial, light: UIColor, dark: UIColor)] = []
  private var buildings: [(SCNNode, Double)] = []
  private var placeNodes: [String: [SCNNode]] = [:]
  private var buttons: [String: CampusPlaceLabel] = [:]
  private var places: [CampusPlace] = []
  private(set) var camera = CampusCamera()
  private(set) var mode: CampusMapMode = .overview
  private(set) var isDark: Bool = false
  private var selectedID: String?
  private var commands = [0, 0, 0, 0]
  private var previousSize = CGSize.zero
  private var isOverview = true
  private var displayLink: CADisplayLink?
  private var animation:
    (from: CampusCamera, to: CampusCamera, start: CFTimeInterval, duration: Double)?
  private var velocity = CGPoint.zero
  private var lastTick: CFTimeInterval = 0
  private var panAnchor: CGPoint?
  private var fitScale: Double = 850
  var onSelect: ((CampusPlace) -> Void)?
  private lazy var pan = UIPanGestureRecognizer(target: self, action: #selector(handlePan))
  private lazy var twoFingerPan = UIPanGestureRecognizer(
    target: self, action: #selector(handleTwoFingerPan))
  private lazy var pinch = UIPinchGestureRecognizer(target: self, action: #selector(handlePinch))
  private lazy var rotation = UIRotationGestureRecognizer(
    target: self, action: #selector(handleRotation))
  private lazy var tilt = CampusTiltGestureRecognizer(target: self, action: #selector(handleTilt))
  private lazy var doubleTap = UITapGestureRecognizer(
    target: self, action: #selector(handleDoubleTap))
  private lazy var twoFingerTap = UITapGestureRecognizer(
    target: self, action: #selector(handleTwoFingerTap))
  private lazy var tap = UITapGestureRecognizer(target: self, action: #selector(handleTap))

  override init(frame: CGRect) {
    super.init(frame: frame)
    clipsToBounds = true
    isMultipleTouchEnabled = true
    accessibilityIdentifier = "campus-atlas"
    let scene = SCNScene()
    scene.background.contents = CampusMapPalette.lightBackground
    sceneView.scene = scene
    sceneView.antialiasingMode = .multisampling4X
    sceneView.isUserInteractionEnabled = false
    sceneView.isAccessibilityElement = false
    sceneView.accessibilityElementsHidden = true
    addSubview(sceneView)
    cameraNode.camera = SCNCamera()
    cameraNode.camera?.usesOrthographicProjection = true
    cameraNode.camera?.zNear = 1
    cameraNode.camera?.zFar = 10000
    scene.rootNode.addChildNode(cameraNode)
    sceneView.pointOfView = cameraNode
    let ambient = SCNNode()
    ambientLight.type = .ambient
    ambientLight.intensity = 750
    ambient.light = ambientLight
    scene.rootNode.addChildNode(ambient)
    let sun = SCNNode()
    sunLight.type = .directional
    sunLight.intensity = 450
    sun.light = sunLight
    sun.eulerAngles = SCNVector3(-0.7, -0.5, 0)
    scene.rootNode.addChildNode(sun)
    scene.rootNode.addChildNode(overview)
    scene.rootNode.addChildNode(experimental)
    if let data = CampusSceneData.bundled {
      buildShapes(data.overview, into: overview, simple: true)
      buildShapes(data.experimental, into: experimental, simple: false)
      for mesh in data.meshes { buildMesh(mesh) }
    } else {
      let message = UILabel()
      message.text = "地图加载失败，请重新打开校园地图"
      message.textColor = .secondaryLabel
      message.numberOfLines = 0
      message.textAlignment = .center
      message.frame = bounds
      message.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      addSubview(message)
    }
    pan.maximumNumberOfTouches = 1
    twoFingerPan.minimumNumberOfTouches = 2
    twoFingerPan.maximumNumberOfTouches = 2
    doubleTap.numberOfTapsRequired = 2
    twoFingerTap.numberOfTouchesRequired = 2
    tap.require(toFail: doubleTap)
    tap.require(toFail: twoFingerTap)
    for gesture in [pan, twoFingerPan, pinch, rotation, tilt, doubleTap, twoFingerTap, tap] {
      gesture.delegate = self
      addGestureRecognizer(gesture)
    }
    accessibilityCustomActions = [
      UIAccessibilityCustomAction(
        name: "放大地图",
        actionHandler: { [weak self] _ in
          self?.zoom(1.5)
          return true
        }),
      UIAccessibilityCustomAction(
        name: "缩小地图",
        actionHandler: { [weak self] _ in
          self?.zoom(1 / 1.5)
          return true
        }),
      UIAccessibilityCustomAction(
        name: "朝北查看",
        actionHandler: { [weak self] _ in
          self?.north()
          return true
        }),
      UIAccessibilityCustomAction(
        name: "调整地图俯仰",
        actionHandler: { [weak self] _ in
          self?.changePitch()
          return true
        }),
    ]
  }
  required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

  private func material(_ color: String, flat: Bool) -> SCNMaterial {
    let material = SCNMaterial()
    let light = UIColor(campusHex: color)
    let dark = CampusMapPalette.darkColor(for: color)
    material.diffuse.contents = isDark ? dark : light
    material.lightingModel = flat ? .constant : .lambert
    material.isDoubleSided = true
    themedMaterials.append((material, light, dark))
    return material
  }
  private func styleLabel(_ button: CampusPlaceLabel, selected: Bool) {
    button.textColor = CampusMapPalette.labelText(dark: isDark)
    button.backgroundColor = CampusMapPalette.labelBackground(dark: isDark)
    if selected {
      button.layer.borderWidth = 2
      button.layer.borderColor =
        isDark ? UIColor(campusHex: "#7ed69a").cgColor : tintColor.cgColor
    } else {
      button.layer.borderWidth = isDark ? 0.5 : 0
      button.layer.borderColor = UIColor.white.withAlphaComponent(0.16).cgColor
    }
  }
  private func applySelectionEmission() {
    let highlight = CampusMapPalette.selectionEmission(dark: isDark)
    for (id, nodes) in placeNodes {
      for node in nodes {
        node.geometry?.firstMaterial?.emission.contents =
          id == selectedID ? highlight : UIColor.black
      }
    }
  }
  private func applyAppearance(isDark: Bool) {
    self.isDark = isDark
    SCNTransaction.begin()
    SCNTransaction.disableActions = true
    sceneView.scene?.background.contents =
      isDark ? CampusMapPalette.darkBackground : CampusMapPalette.lightBackground
    ambientLight.intensity = isDark ? 680 : 750
    ambientLight.color =
      isDark ? UIColor(red: 0.90, green: 0.94, blue: 0.98, alpha: 1) : UIColor.white
    sunLight.intensity = isDark ? 520 : 450
    sunLight.color = isDark ? UIColor(red: 0.88, green: 0.93, blue: 1.0, alpha: 1) : UIColor.white
    for entry in themedMaterials {
      entry.material.diffuse.contents = isDark ? entry.dark : entry.light
    }
    applySelectionEmission()
    SCNTransaction.commit()
    for (id, button) in buttons {
      styleLabel(button, selected: id == selectedID)
    }
    sceneView.setNeedsDisplay()
  }
  private func register(_ node: SCNNode, place: String?) {
    node.name = place
    if let place { placeNodes[place, default: []].append(node) }
  }
  private func buildShapes(_ shapes: [CampusSceneData.Shape], into root: SCNNode, simple: Bool) {
    for shape in shapes {
      let path = UIBezierPath()
      path.usesEvenOddFillRule = true
      for ring in shape.rings {
        for (i, p) in ring.enumerated() {
          let point = CGPoint(x: p[0] - 500, y: 770 - p[1])
          if i == 0 { path.move(to: point) } else { path.addLine(to: point) }
        }
        if !shape.line { path.close() }
      }
      let outline =
        shape.line
        ? UIBezierPath(
          cgPath: path.cgPath.copy(
            strokingWithWidth: shape.width,
            lineCap: .round, lineJoin: .round, miterLimit: 2)) : path
      let geometry = SCNShape(path: outline, extrusionDepth: shape.height)
      geometry.materials = [material(shape.color, flat: !shape.building)]
      let node = SCNNode(geometry: geometry)
      node.eulerAngles.x = -.pi / 2
      // SCNShape extrudes symmetrically around its local Z origin.
      node.position.y = Float(shape.base + shape.height / 2)
      root.addChildNode(node)
      register(node, place: shape.place)
      if simple && shape.building { buildings.append((node, shape.height)) }
    }
  }
  private func buildMesh(_ mesh: CampusSceneData.Mesh) {
    var vertices: [SCNVector3] = []
    for i in stride(from: 0, to: mesh.vertices.count, by: 3) {
      vertices.append(
        SCNVector3(mesh.vertices[i] - 500, mesh.vertices[i + 1], mesh.vertices[i + 2] - 770))
    }
    var normals: [SCNVector3] = []
    for i in stride(from: 0, to: vertices.count, by: 3) {
      let a = vertices[i]
      let b = vertices[i + 1]
      let c = vertices[i + 2]
      let u = SIMD3<Float>(b.x - a.x, b.y - a.y, b.z - a.z)
      let v = SIMD3<Float>(c.x - a.x, c.y - a.y, c.z - a.z)
      let cross = simd_cross(u, v)
      let normal = simd_length(cross) > 0.00001 ? simd_normalize(cross) : SIMD3<Float>(0, 1, 0)
      normals.append(contentsOf: Array(repeating: SCNVector3(normal), count: 3))
    }
    let indices = Array(0..<Int32(vertices.count))
    let geometry = SCNGeometry(
      sources: [SCNGeometrySource(vertices: vertices), SCNGeometrySource(normals: normals)],
      elements: [SCNGeometryElement(indices: indices, primitiveType: .triangles)])
    geometry.materials = [material(mesh.color, flat: false)]
    let node = SCNNode(geometry: geometry)
    experimental.addChildNode(node)
    register(node, place: mesh.place)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    sceneView.frame = bounds
    guard bounds.size != previousSize, bounds.width > 0, bounds.height > 0 else { return }
    previousSize = bounds.size
    // Fit all four corners at the initial bearing, allowing space for controls.
    let bearing = mode.initialBearing * .pi / 180
    let w = abs(cos(bearing)) * 1000 + abs(sin(bearing)) * 1540
    let h =
      (abs(sin(bearing)) * 1000 + abs(cos(bearing)) * 1540) * cos(mode.initialPitch * .pi / 180)
    fitScale = max(h, w * Double(bounds.height / bounds.width)) * 0.58
    if isOverview { camera.scale = fitScale }
    render()
  }

  func configure(
    _ places: [CampusPlace], selected: String?, mode: CampusMapMode, isDark: Bool = false,
    reset: Int, zoom: Int, north: Int, pitch: Int
  ) {
    if self.isDark != isDark {
      applyAppearance(isDark: isDark)
    }
    if self.places != places {
      for button in buttons.values { button.removeFromSuperview() }
      buttons.removeAll()
      self.places = places
      for place in places {
        let button = CampusPlaceLabel()
        button.isAccessibilityElement = true
        button.text = place.name
        button.textAlignment = .center
        button.font = .systemFont(ofSize: 11, weight: .semibold)
        button.layer.cornerRadius = 6
        button.clipsToBounds = true
        styleLabel(button, selected: place.id == selected)
        button.accessibilityLabel = "\(place.name)，\(place.categoryName)，\(place.summary)"
        button.onActivate = { [weak self] in self?.onSelect?(place) }
        addSubview(button)
        buttons[place.id] = button
      }
    }
    let modeChanged = self.mode != mode
    if modeChanged {
      stopMotion()
      self.mode = mode
      camera.pitch = mode.initialPitch
      isOverview = false
    }
    overview.isHidden = mode == .experimental
    experimental.isHidden = mode != .experimental
    tilt.isEnabled = mode != .flat
    if modeChanged {
      for (node, height) in buildings {
        (node.geometry as? SCNShape)?.extrusionDepth = mode == .flat ? 0 : height
        node.position.y = mode == .flat ? 1 : Float(height / 2 + 1)
      }
    }
    if selectedID != selected {
      selectedID = selected
      applySelectionEmission()
      if let place = places.first(where: { $0.id == selected }) { focus(place) }
    }
    let next = [reset, zoom, north, pitch]
    if commands[0] != reset {
      isOverview = true
      var target = CampusCamera()
      target.bearing = mode.initialBearing
      target.pitch = mode.initialPitch
      target.scale = fitScale
      animate(to: target)
    }
    if commands[1] != zoom { self.zoom(zoom > commands[1] ? 1.35 : 1 / 1.35) }
    if commands[2] != north { self.north() }
    if commands[3] != pitch { changePitch() }
    commands = next
    render()
  }

  private func render() {
    guard bounds.height > 0 else { return }
    camera.constrain(mode: mode, fit: fitScale)
    SCNTransaction.begin()
    SCNTransaction.disableActions = true
    cameraNode.eulerAngles = SCNVector3(
      Float((camera.pitch - 90) * .pi / 180), Float(-camera.bearing * .pi / 180), 0)
    let offset = cameraNode.simdOrientation.act(SIMD3<Float>(0, 0, 4000))
    cameraNode.simdPosition = SIMD3<Float>(Float(camera.x), 0, Float(camera.z)) + offset
    // Use an explicit vertical frustum shared with label projection and ground picking.
    let halfWidth = camera.scale * Double(bounds.width / bounds.height)
    var projection = SCNMatrix4Identity
    projection.m11 = Float(1 / halfWidth)
    projection.m22 = Float(1 / camera.scale)
    projection.m33 = -1.0 / 9999.0
    projection.m43 = -1.0 / 9999.0
    cameraNode.camera?.projectionTransform = projection
    SCNTransaction.commit()
    sceneView.setNeedsDisplay()
    updateLabels()
    accessibilityValue =
      "\(mode.rawValue)，方位 \(camera.compassBearing)°，俯仰 \(Int(camera.pitch.rounded()))°，缩放 \(String(format: "%.2f", fitScale / camera.scale))"
  }
  private func updateLabels() {
    var occupied: [CGRect] = []
    func priority(_ place: CampusPlace) -> Int {
      if place.id == selectedID { return 0 }
      return mode != .experimental && place.groundLabel == true ? 1 : 2
    }
    let sorted = places.sorted { priority($0) < priority($1) }
    for place in sorted {
      guard let button = buttons[place.id] else { continue }
      let atGround = mode == .flat || (mode == .overview && place.groundLabel == true)
      let labelHeight: Float = atGround ? 2 : 35
      let point = project(
        SIMD3<Float>(Float(place.x - 500), labelHeight, Float(place.y - 770)))
      let size = button.sizeThatFits(CGSize(width: 200, height: 30))
      let frame = CGRect(
        x: CGFloat(point.x) - (size.width + 12) / 2,
        y: CGFloat(point.y) - 14, width: size.width + 12, height: 28)
      let visible =
        bounds.intersects(frame)
        && !occupied.contains(where: { $0.intersects(frame.insetBy(dx: -4, dy: -3)) })
      button.isHidden = !visible
      button.frame = frame
      button.accessibilityTraits = place.id == selectedID ? [.button, .selected] : [.button]
      styleLabel(button, selected: place.id == selectedID)
      if visible { occupied.append(frame) }
    }
  }
  // Compute against the camera model, so gestures and labels do not lag a rendered frame.
  func project(_ world: SIMD3<Float>) -> CGPoint {
    let relative = world - SIMD3<Float>(Float(camera.x), 0, Float(camera.z))
    let local = cameraNode.simdOrientation.inverse.act(relative)
    let pixels = Double(bounds.height) / (2 * camera.scale)
    return CGPoint(
      x: bounds.midX + Double(local.x) * pixels,
      y: bounds.midY - Double(local.y) * pixels)
  }
  func ground(_ point: CGPoint) -> SIMD3<Float> {
    let units = Float(2 * camera.scale / Double(max(1, bounds.height)))
    let offset = SIMD3<Float>(
      Float(point.x - bounds.midX) * units,
      Float(bounds.midY - point.y) * units, 0)
    let origin = cameraNode.simdPosition + cameraNode.simdOrientation.act(offset)
    let direction = cameraNode.simdOrientation.act(SIMD3<Float>(0, 0, -1))
    return origin - direction * (origin.y / direction.y)
  }
  private var viewportCenter: CGPoint { CGPoint(x: bounds.midX, y: bounds.midY) }
  func transform(around pivot: CGPoint, scale: Double = 1, turn: Double = 0) {
    let before = ground(pivot)
    camera.scale /= scale
    camera.bearing += turn
    render()
    let after = ground(pivot)
    camera.x += Double(before.x - after.x)
    camera.z += Double(before.z - after.z)
    isOverview = false
    render()
  }
  private func move(by delta: CGPoint) {
    let before = ground(viewportCenter)
    let after = ground(CGPoint(x: viewportCenter.x + delta.x, y: viewportCenter.y + delta.y))
    camera.x += Double(before.x - after.x)
    camera.z += Double(before.z - after.z)
    isOverview = false
    render()
  }
  private func zoom(_ factor: Double) {
    stopMotion()
    var target = camera
    target.scale /= factor
    isOverview = false
    animate(to: target, duration: 0.26)
  }
  private func north() {
    var target = camera
    target.faceNorth()
    isOverview = false
    animate(to: target, duration: 0.4)
  }
  private func changePitch() {
    guard mode != .flat else { return }
    var target = camera
    target.pitch = camera.pitch < 20 ? mode.initialPitch : camera.pitch < 45 ? mode.maximumPitch : 0
    isOverview = false
    animate(to: target, duration: 0.4)
  }
  private func focus(_ place: CampusPlace) {
    var target = camera
    target.x = place.x - 500
    target.z = place.y - 770
    let bearing = camera.bearing * .pi / 180
    let w =
      abs(cos(bearing)) * (place.size + 120) + abs(sin(bearing)) * ((place.height ?? 40) + 120)
    let h =
      abs(sin(bearing)) * (place.size + 120) + abs(cos(bearing)) * ((place.height ?? 40) + 120)
    target.scale = max(
      fitScale / 3.5, max(h, w * Double(bounds.height / max(1, bounds.width))) * 0.75)
    // The medium detail sheet covers the lower part of the map.
    let offset = target.scale * 0.28 / cos(target.pitch * .pi / 180)
    target.x -= sin(bearing) * offset
    target.z += cos(bearing) * offset
    isOverview = false
    animate(to: target)
  }

  func stopMotion() {
    displayLink?.invalidate()
    displayLink = nil
    animation = nil
    velocity = .zero
  }
  private func animate(to target: CampusCamera, duration: Double = 0.65) {
    stopMotion()
    if UIAccessibility.isReduceMotionEnabled {
      camera = target
      render()
      return
    }
    animation = (camera, target, CACurrentMediaTime(), duration)
    startTicks()
  }
  private func startTicks() {
    guard displayLink == nil else { return }
    lastTick = CACurrentMediaTime()
    let link = CADisplayLink(target: self, selector: #selector(tick))
    link.add(to: .main, forMode: .common)
    displayLink = link
  }
  @objc private func tick(_ link: CADisplayLink) {
    if let animation {
      let t = min(1, (CACurrentMediaTime() - animation.start) / animation.duration)
      let eased = t * t * (3 - 2 * t)
      func blend(_ a: Double, _ b: Double) -> Double { a + (b - a) * eased }
      camera = CampusCamera(
        x: blend(animation.from.x, animation.to.x), z: blend(animation.from.z, animation.to.z),
        scale: blend(animation.from.scale, animation.to.scale),
        bearing: blend(animation.from.bearing, animation.to.bearing),
        pitch: blend(animation.from.pitch, animation.to.pitch))
      render()
      if t == 1 { stopMotion() }
    } else {
      let dt = min(0.05, max(0, link.timestamp - lastTick))
      lastTick = link.timestamp
      move(by: CGPoint(x: velocity.x * dt, y: velocity.y * dt))
      let decay = pow(0.05, dt)
      velocity.x *= decay
      velocity.y *= decay
      if hypot(velocity.x, velocity.y) < 8 { stopMotion() }
    }
  }
  @objc private func handlePan(_ gesture: UIPanGestureRecognizer) {
    switch gesture.state {
    case .began:
      stopMotion()
      panAnchor = gesture.location(in: self)
    case .changed:
      let point = gesture.location(in: self)
      if let anchor = panAnchor { move(by: CGPoint(x: point.x - anchor.x, y: point.y - anchor.y)) }
      panAnchor = point
    case .ended:
      panAnchor = nil
      if !UIAccessibility.isReduceMotionEnabled {
        velocity = gesture.velocity(in: self)
        startTicks()
      }
    case .cancelled, .failed: panAnchor = nil
    default: break
    }
  }
  @objc private func handleTwoFingerPan(_ gesture: UIPanGestureRecognizer) {
    if gesture.state == .began { stopMotion() }
    guard gesture.state == .changed else { return }
    let delta = gesture.translation(in: self)
    gesture.setTranslation(.zero, in: self)
    move(by: delta)
  }
  @objc private func handlePinch(_ gesture: UIPinchGestureRecognizer) {
    if gesture.state == .began { stopMotion() }
    guard gesture.state == .changed else { return }
    transform(around: gesture.location(in: self), scale: Double(gesture.scale))
    gesture.scale = 1
  }
  @objc private func handleRotation(_ gesture: UIRotationGestureRecognizer) {
    if gesture.state == .began { stopMotion() }
    guard gesture.state == .changed else { return }
    transform(around: gesture.location(in: self), turn: -Double(gesture.rotation) * 180 / .pi)
    gesture.rotation = 0
  }
  @objc private func handleTilt(_ gesture: CampusTiltGestureRecognizer) {
    if gesture.state == .began { stopMotion() }
    guard gesture.state == .changed else { return }
    camera.pitch -= Double(gesture.deltaY) * 0.25
    isOverview = false
    render()
  }
  @objc private func handleDoubleTap(_ gesture: UITapGestureRecognizer) {
    stopMotion()
    transform(around: gesture.location(in: self), scale: 1.7)
  }
  @objc private func handleTwoFingerTap(_ gesture: UITapGestureRecognizer) {
    stopMotion()
    transform(around: gesture.location(in: self), scale: 1 / 1.7)
  }
  @objc private func handleTap(_ gesture: UITapGestureRecognizer) {
    stopMotion()
    let point = gesture.location(in: self)
    if let place = places.first(where: { place in
      guard let button = buttons[place.id], !button.isHidden else { return false }
      return button.frame.contains(point)
    }) {
      onSelect?(place)
      return
    }
    let hits = sceneView.hitTest(
      gesture.location(in: self), options: [.searchMode: SCNHitTestSearchMode.all.rawValue])
    if let place = hits.compactMap({ hit in places.first(where: { $0.id == hit.node.name }) }).first
    {
      onSelect?(place)
    }
  }
  func gestureRecognizer(
    _ gestureRecognizer: UIGestureRecognizer,
    shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
  ) -> Bool {
    let multi = [twoFingerPan, pinch, rotation]
    return multi.contains(where: { $0 === gestureRecognizer })
      && multi.contains(where: { $0 === otherGestureRecognizer })
  }
  override func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
    if gestureRecognizer === twoFingerPan && mode != .flat {
      let velocity = twoFingerPan.velocity(in: self)
      return abs(velocity.y) <= abs(velocity.x) * 1.5
    }
    return true
  }

}

// Touch selection goes through the map recognizers, including double-tap failure rules.
// VoiceOver keeps direct activation of the same place labels.
private final class CampusPlaceLabel: UILabel {
  var onActivate: (() -> Void)?
  override func accessibilityActivate() -> Bool {
    onActivate?()
    return onActivate != nil
  }
}

// Recognize parallel two-finger motion separately from a pinch or twist.
final class CampusTiltGestureRecognizer: UIGestureRecognizer {
  private var tracked: [UITouch] = []
  private var origins: [CGPoint] = []
  private var previousY: CGFloat = 0
  private(set) var deltaY: CGFloat = 0
  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
    tracked.append(contentsOf: touches)
    if tracked.count > 2 {
      state = .failed
      return
    }
    if tracked.count == 2 {
      origins = tracked.map { $0.location(in: view) }
      previousY = (origins[0].y + origins[1].y) / 2
    }
  }
  enum Intent { case pending, tilt, other }
  static func intent(_ a: CGPoint, _ b: CGPoint) -> Intent {
    if hypot(a.x - b.x, a.y - b.y) > 12 { return .other }
    guard min(abs(a.y), abs(b.y)) > 7 else { return .pending }
    guard a.y * b.y > 0, abs(a.y + b.y) > abs(a.x + b.x) * 1.5 else { return .other }
    return .tilt
  }
  override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
    guard tracked.count == 2, origins.count == 2 else { return }
    let points = tracked.map { $0.location(in: view) }
    let a = CGPoint(x: points[0].x - origins[0].x, y: points[0].y - origins[0].y)
    let b = CGPoint(x: points[1].x - origins[1].x, y: points[1].y - origins[1].y)
    let y = (points[0].y + points[1].y) / 2
    if state == .possible {
      switch Self.intent(a, b) {
      case .pending: return
      case .other:
        state = .failed
        return
      case .tilt: state = .began
      }
    } else {
      deltaY = y - previousY
      state = .changed
    }
    previousY = y
  }
  override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
    state = state == .began || state == .changed ? .ended : .failed
  }
  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
    state = .cancelled
  }
  override func reset() {
    tracked = []
    origins = []
    deltaY = 0
  }
}

extension UIColor {
  fileprivate convenience init(campusHex: String) {
    let rgb = UInt32(campusHex.dropFirst(), radix: 16) ?? 0
    self.init(
      red: CGFloat((rgb >> 16) & 255) / 255, green: CGFloat((rgb >> 8) & 255) / 255,
      blue: CGFloat(rgb & 255) / 255, alpha: 1)
  }
}

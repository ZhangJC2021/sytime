import SceneKit
import UIKit
import XCTest

@testable import Sytime

final class CampusMapTests: XCTestCase {
  func testOfflineSceneIncludesSharedBuildingsAndReconstruction() throws {
    let scene = try XCTUnwrap(CampusSceneData.bundled)
    let catalog = try XCTUnwrap(CampusCatalog.bundled)
    let ids = Set(catalog.places.map(\.id))
    XCTAssertGreaterThan(scene.overview.filter(\.building).count, 20)
    XCTAssertGreaterThan(scene.meshes.reduce(0) { $0 + $1.vertices.count / 9 }, 80000)
    for shape in scene.overview + scene.experimental {
      XCTAssertFalse(shape.rings.isEmpty)
      XCTAssertTrue(
        shape.rings.flatMap { $0 }.allSatisfy { $0.count == 2 && $0.allSatisfy(\.isFinite) })
      if let id = shape.place { XCTAssertTrue(ids.contains(id), id) }
    }
    for mesh in scene.meshes {
      XCTAssertEqual(mesh.vertices.count % 9, 0)
      XCTAssertTrue(mesh.vertices.allSatisfy(\.isFinite))
      if let id = mesh.place { XCTAssertTrue(ids.contains(id), id) }
    }
    XCTAssertNotNil(scene.details["zhide"])
  }

  func testNorthUsesShortestTurnAfterRepeatedRotations() {
    for bearing in [-1110.0, -350, -185, 185, 350, 1110] {
      var camera = CampusCamera(bearing: bearing)
      camera.faceNorth()
      XCTAssertLessThanOrEqual(abs(camera.bearing - bearing), 180)
      XCTAssertEqual(camera.compassBearing, 0)
    }
  }
  func testTiltSeparatesParallelMotionFromPinchingAndTwisting() {
    XCTAssertEqual(
      CampusTiltGestureRecognizer.intent(CGPoint(x: 1, y: -20), CGPoint(x: 2, y: -22)), .tilt)
    XCTAssertEqual(
      CampusTiltGestureRecognizer.intent(CGPoint(x: 0, y: 20), CGPoint(x: 0, y: 21)), .tilt)
    XCTAssertEqual(
      CampusTiltGestureRecognizer.intent(CGPoint(x: 0, y: -20), CGPoint(x: 0, y: 20)), .other)
    XCTAssertEqual(
      CampusTiltGestureRecognizer.intent(CGPoint(x: -15, y: 5), CGPoint(x: 15, y: -5)), .other)
    XCTAssertEqual(
      CampusTiltGestureRecognizer.intent(CGPoint(x: 20, y: 8), CGPoint(x: 20, y: 8)), .other)
    XCTAssertEqual(
      CampusTiltGestureRecognizer.intent(CGPoint(x: 0, y: 2), CGPoint(x: 0, y: 3)), .pending)
  }

  @MainActor func testEveryModeRendersGeometryAlongsideProjectedLabels() throws {
    let view = AtlasMapView(frame: CGRect(x: 0, y: 0, width: 400, height: 700))
    view.layoutIfNeeded()
    let renderer = try XCTUnwrap(view.subviews.compactMap { $0 as? SCNView }.first)
    let places = try XCTUnwrap(CampusCatalog.bundled).places
    for mode in CampusMapMode.allCases {
      view.configure(places, selected: nil, mode: mode, reset: 0, zoom: 0, north: 0, pitch: 0)
      if mode == .experimental {
        view.transform(around: CGPoint(x: 170, y: 310), scale: 1.4, turn: 30)
      }
      let image = renderer.snapshot()
      let attachment = XCTAttachment(image: image)
      attachment.name = "原生场景渲染-\(mode.rawValue)"
      attachment.lifetime = .keepAlways
      add(attachment)
      let bitmap = try XCTUnwrap(image.cgImage)
      var bytes = [UInt8](repeating: 0, count: bitmap.width * bitmap.height * 4)
      let context = try XCTUnwrap(
        CGContext(
          data: &bytes, width: bitmap.width, height: bitmap.height,
          bitsPerComponent: 8, bytesPerRow: bitmap.width * 4, space: CGColorSpaceCreateDeviceRGB(),
          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
      context.draw(bitmap, in: CGRect(x: 0, y: 0, width: bitmap.width, height: bitmap.height))
      var colors = Set<UInt32>()
      for i in stride(from: 0, to: bytes.count, by: 32) {
        colors.insert(
          UInt32(bytes[i] / 8) << 16 | UInt32(bytes[i + 1] / 8) << 8 | UInt32(bytes[i + 2] / 8))
      }
      XCTAssertGreaterThan(
        colors.count, 10, "\(mode.rawValue) must render campus geometry, not just its background")
      let point = SIMD3<Float>(0, 0, 0)
      let actual = renderer.projectPoint(SCNVector3(point))
      let label = view.project(point)
      XCTAssertEqual(Double(actual.x), Double(label.x), accuracy: 0.5)
      XCTAssertEqual(Double(actual.y), Double(label.y), accuracy: 0.5)
    }
    view.stopMotion()
  }

  func testCameraLimitsKeepEveryModeReachable() {
    var camera = CampusCamera(x: 5000, z: -5000, scale: 0.01, pitch: 90)
    camera.constrain(mode: .experimental, fit: 1000)
    XCTAssertEqual(camera.pitch, 60)
    XCTAssertEqual(camera.scale, 100)
    XCTAssertEqual(camera.x, 600)
    XCTAssertEqual(camera.z, -870)
    camera.constrain(mode: .overview, fit: 1000)
    XCTAssertEqual(camera.pitch, 55)
    camera.constrain(mode: .flat, fit: 1000)
    XCTAssertEqual(camera.pitch, 0)
  }

  @MainActor func testCombinedPinchAndRotationKeepGroundAnchorAndModeKeepsViewport() throws {
    let view = AtlasMapView(frame: CGRect(x: 0, y: 0, width: 400, height: 700))
    view.layoutIfNeeded()
    let places = try XCTUnwrap(CampusCatalog.bundled).places
    func configure(_ mode: CampusMapMode) {
      view.configure(places, selected: nil, mode: mode, reset: 0, zoom: 0, north: 0, pitch: 0)
    }
    configure(.overview)
    let pivot = CGPoint(x: 170, y: 310)
    let before = view.ground(pivot)
    view.transform(around: pivot, scale: 1.5, turn: 25)
    let after = view.ground(pivot)
    XCTAssertEqual(before.x, after.x, accuracy: 0.02)
    XCTAssertEqual(before.z, after.z, accuracy: 0.02)
    let screen = view.project(after)
    XCTAssertEqual(screen.x, pivot.x, accuracy: 0.02)
    XCTAssertEqual(screen.y, pivot.y, accuracy: 0.02)
    let camera = view.camera
    for mode in [CampusMapMode.flat, .experimental, .overview] {
      configure(mode)
      XCTAssertEqual(view.camera.x, camera.x)
      XCTAssertEqual(view.camera.z, camera.z)
      XCTAssertEqual(view.camera.scale, camera.scale)
      XCTAssertEqual(view.camera.bearing, camera.bearing)
      XCTAssertEqual(view.camera.pitch, mode.initialPitch)
    }
    view.stopMotion()
  }

  @MainActor func testDarkModeRendersDarkSceneAndPreservesViewport() throws {
    let view = AtlasMapView(frame: CGRect(x: 0, y: 0, width: 400, height: 700))
    view.layoutIfNeeded()
    let renderer = try XCTUnwrap(view.subviews.compactMap { $0 as? SCNView }.first)
    let places = try XCTUnwrap(CampusCatalog.bundled).places
    func meanLuminance(_ image: UIImage) throws -> Double {
      let bitmap = try XCTUnwrap(image.cgImage)
      var bytes = [UInt8](repeating: 0, count: bitmap.width * bitmap.height * 4)
      let context = try XCTUnwrap(
        CGContext(
          data: &bytes, width: bitmap.width, height: bitmap.height,
          bitsPerComponent: 8, bytesPerRow: bitmap.width * 4, space: CGColorSpaceCreateDeviceRGB(),
          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
      context.draw(bitmap, in: CGRect(x: 0, y: 0, width: bitmap.width, height: bitmap.height))
      var sum = 0.0
      var samples = 0
      for i in stride(from: 0, to: bytes.count, by: 32) {
        sum += 0.299 * Double(bytes[i]) + 0.587 * Double(bytes[i + 1]) + 0.114 * Double(bytes[i + 2])
        samples += 1
      }
      return sum / Double(max(1, samples))
    }
    view.configure(
      places, selected: nil, mode: .overview, isDark: false, reset: 0, zoom: 0, north: 0, pitch: 0)
    let lightLuma = try meanLuminance(renderer.snapshot())
    view.transform(around: CGPoint(x: 170, y: 310), scale: 1.35, turn: 20)
    let savedCamera = view.camera
    for mode in CampusMapMode.allCases {
      view.configure(
        places, selected: nil, mode: mode, isDark: true, reset: 0, zoom: 0, north: 0, pitch: 0)
      let image = renderer.snapshot()
      let attachment = XCTAttachment(image: image)
      attachment.name = "原生场景渲染-深色-\(mode.rawValue)"
      attachment.lifetime = .keepAlways
      add(attachment)
      let darkLuma = try meanLuminance(image)
      XCTAssertLessThan(darkLuma, 95, "\(mode.rawValue) dark mode must use a dark palette")
      XCTAssertLessThan(darkLuma, lightLuma * 0.55)
      if mode == .overview {
        XCTAssertEqual(view.camera.x, savedCamera.x, accuracy: 0.01)
        XCTAssertEqual(view.camera.z, savedCamera.z, accuracy: 0.01)
        XCTAssertEqual(view.camera.scale, savedCamera.scale, accuracy: 0.01)
        XCTAssertEqual(view.camera.bearing, savedCamera.bearing, accuracy: 0.01)
      }
    }
    view.stopMotion()
  }
}

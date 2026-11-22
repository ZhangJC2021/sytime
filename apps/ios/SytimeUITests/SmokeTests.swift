import XCTest

final class SmokeTests: XCTestCase {
  @MainActor override func setUpWithError() throws {
    continueAfterFailure = false
    XCUIDevice.shared.orientation = .portrait
  }

  @MainActor func testNativeNavigationCampusAndAppearance() throws {
    let app = XCUIApplication()
    app.launch()
    XCTAssertTrue(app.staticTexts["拾起校园\n每一寸时光"].waitForExistence(timeout: 15))
    let campus = app.buttons["走进苏中"]
    XCTAssertTrue(campus.exists)
    campus.tap()
    XCTAssertTrue(app.navigationBars["校园地图"].waitForExistence(timeout: 10))
    let directory = app.buttons["地点目录"]
    if directory.exists { directory.tap() }
    XCTAssertTrue(
      app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "伟长门")).firstMatch
        .waitForExistence(timeout: 10))
    let shot = XCTAttachment(screenshot: app.screenshot())
    shot.name = "校园导览"
    shot.lifetime = .keepAlways
    add(shot)
  }

  @MainActor func testCampusMapPinchesAndRotates() throws {
    let app = XCUIApplication()
    app.launch()
    XCTAssertTrue(app.buttons["走进苏中"].waitForExistence(timeout: 15))
    app.buttons["走进苏中"].tap()
    let atlas = app.otherElements["campus-atlas"]
    XCTAssertTrue(atlas.waitForExistence(timeout: 10))
    func expectCamera(_ text: String) {
      let expectation = XCTNSPredicateExpectation(
        predicate: NSPredicate(format: "value CONTAINS %@", text), object: atlas)
      XCTAssertEqual(XCTWaiter.wait(for: [expectation], timeout: 3), .completed)
    }
    XCTAssertGreaterThan(atlas.buttons.count, 5)
    let initial = XCTAttachment(screenshot: app.screenshot())
    initial.name = "校园地图初始视角"
    initial.lifetime = .keepAlways
    add(initial)
    expectCamera("俯仰 32°")
    atlas.pinch(withScale: 1.6, velocity: 1)
    XCTAssertFalse((atlas.value as? String ?? "").contains("缩放 1.00"))
    let zoomed = atlas.value as? String
    atlas.rotate(.pi / 5, withVelocity: 1)
    XCTAssertNotEqual(atlas.value as? String, zoomed)
    app.buttons["朝北查看"].tap()
    expectCamera("方位 0°")
    app.buttons["调整地图俯仰"].tap()
    expectCamera("俯仰 55°")
    app.segmentedControls["campus-mode"].buttons["2D"].tap()
    expectCamera("俯仰 0°")
    XCTAssertFalse(app.buttons["调整地图俯仰"].exists)
    app.segmentedControls["campus-mode"].buttons["实验性"].tap()
    expectCamera("俯仰 42°")
    let experimental = XCTAttachment(screenshot: app.screenshot())
    experimental.name = "实验性校园地图"
    experimental.lifetime = .keepAlways
    add(experimental)
    atlas.coordinate(withNormalizedOffset: CGVector(dx: 0.25, dy: 0.25))
      .press(
        forDuration: 0.05,
        thenDragTo: atlas.coordinate(withNormalizedOffset: CGVector(dx: 0.45, dy: 0.25)))
    app.buttons["回到校园全景"].tap()
    expectCamera("方位 -18°")
    expectCamera("缩放 1.00")
    app.segmentedControls["campus-mode"].buttons["2.5D"].tap()
    app.buttons["回到校园全景"].tap()
    expectCamera("方位 -22°")
    expectCamera("俯仰 32°")
    let overview = XCTAttachment(screenshot: app.screenshot())
    overview.name = "立体校园地图"
    overview.lifetime = .keepAlways
    add(overview)
    atlas.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.25)).doubleTap()
    expectCamera("缩放 1.70")
    atlas.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "操场"))
      .firstMatch.twoFingerTap()
    expectCamera("缩放 1.00")
    let gestures = XCTAttachment(screenshot: app.screenshot())
    gestures.name = "双指交互后地图"
    gestures.lifetime = .keepAlways
    add(gestures)
    let gate = atlas.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "智德之门")).firstMatch
    XCTAssertTrue(gate.isHittable)
    gate.tap()
    XCTAssertTrue(app.navigationBars["智德之门"].waitForExistence(timeout: 5))
    app.segmentedControls["campus-mode"].buttons["实验性"].tap()
    expectCamera("实验性")
    XCTAssertTrue(app.navigationBars["智德之门"].exists)
    let detail = XCTAttachment(screenshot: app.screenshot())
    detail.name = "地图地点详情与模式切换"
    detail.lifetime = .keepAlways
    add(detail)
    app.buttons["完成"].tap()
  }

  @MainActor func testRotationDoesNotLoseCampus() throws {
    let app = XCUIApplication()
    app.launch()
    XCTAssertTrue(app.buttons["走进苏中"].waitForExistence(timeout: 15))
    app.buttons["走进苏中"].tap()
    XCUIDevice.shared.orientation = .landscapeLeft
    XCTAssertTrue(app.navigationBars["校园地图"].waitForExistence(timeout: 10))
    let directory = app.buttons["地点目录"]
    if directory.exists && directory.isHittable { directory.tap() }
    XCTAssertTrue(
      app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "伟长门")).firstMatch
        .waitForExistence(timeout: 10))
    let shot = XCTAttachment(screenshot: app.screenshot())
    shot.name = "校园横屏"
    shot.lifetime = .keepAlways
    add(shot)
    XCUIDevice.shared.orientation = .portrait
  }

  @MainActor func testLoginRequiresConsentForEveryEntryAndKeyboardSubmit() throws {
    let app = XCUIApplication()
    app.launchArguments = ["-serverURL", "http://127.0.0.1:1"]
    app.launch()
    let mine = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", "我的"))
      .firstMatch
    XCTAssertTrue(mine.waitForExistence(timeout: 10))
    mine.tap()
    app.buttons["登录"].tap()
    let consent = app.buttons["loginConsent"]
    XCTAssertTrue(consent.waitForExistence(timeout: 5))
    XCTAssertEqual(consent.value as? String, "未勾选")
    XCTAssertTrue(app.links["loginTerms"].exists)
    XCTAssertTrue(app.links["loginPrivacy"].exists)
    app.buttons["通过社盟账号登录"].tap()
    XCTAssertTrue(app.staticTexts["loginConsentHint"].exists)
    app.buttons["使用账号密码登录"].tap()
    XCTAssertFalse(app.textFields["loginUsername"].exists)
    consent.tap()
    app.buttons["使用账号密码登录"].tap()
    XCTAssertTrue(app.textFields["loginUsername"].waitForExistence(timeout: 5))
    XCTAssertEqual(consent.value as? String, "未勾选")
    app.textFields["loginUsername"].tap()
    app.textFields["loginUsername"].typeText("consent-test")
    app.secureTextFields["loginPassword"].tap()
    app.secureTextFields["loginPassword"].typeText("InvalidPassword1\n")
    XCTAssertTrue(app.staticTexts["loginConsentHint"].waitForExistence(timeout: 3))
    XCTAssertFalse(app.staticTexts["loginError"].waitForExistence(timeout: 2))
    app.buttons["submitLogin"].tap()
    XCTAssertFalse(app.staticTexts["loginError"].waitForExistence(timeout: 2))
    let shot = XCTAttachment(screenshot: app.screenshot())
    shot.name = "协议未勾选时阻止登录"
    shot.lifetime = .keepAlways
    add(shot)
    consent.tap()
    XCTAssertEqual(consent.value as? String, "已勾选")
    XCTAssertFalse(app.staticTexts["loginConsentHint"].exists)
    XCTAssertEqual(app.textFields["loginUsername"].value as? String, "consent-test")
  }

  @MainActor func testLiveFoodAndLoginForms() throws {
    guard ProcessInfo.processInfo.environment["SYTIME_LIVE_TESTS"] == "1" else {
      throw XCTSkip("Requires disposable local API fixture")
    }
    let app = XCUIApplication()
    app.launchArguments = ["-serverURL", "http://127.0.0.1:4387"]
    app.launch()
    XCTAssertTrue(app.buttons["走进苏中"].waitForExistence(timeout: 15))
    if !app.buttons["下一餐吃什么"].isHittable { app.swipeUp(velocity: .slow) }
    XCTAssertTrue(app.buttons["下一餐吃什么"].waitForExistence(timeout: 15))
    app.buttons["下一餐吃什么"].tap()
    XCTAssertTrue(app.navigationBars["菜品与食谱"].waitForExistence(timeout: 10))
    XCTAssertTrue(app.staticTexts["今天我吃了…"].waitForExistence(timeout: 15))
    let shot = XCTAttachment(screenshot: app.screenshot())
    shot.name = "原生食谱"
    shot.lifetime = .keepAlways
    add(shot)
    let mine = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", "我的"))
      .firstMatch
    XCTAssertTrue(mine.waitForExistence(timeout: 5))
    mine.tap()
    let login = app.buttons["登录"]
    if login.waitForExistence(timeout: 5) {
      login.tap()
      app.buttons["loginConsent"].tap()
      app.buttons["使用账号密码登录"].tap()
      app.buttons["loginConsent"].tap()
      let username = app.textFields["loginUsername"]
      XCTAssertTrue(username.waitForExistence(timeout: 10))
      username.tap()
      username.typeText("ios_student")
      let password = app.secureTextFields["loginPassword"]
      password.tap()
      password.typeText("CampusTest2026\n")
      let collections = app.descendants(matching: .any).matching(identifier: "我的收藏").firstMatch
      let loggedIn = collections.waitForExistence(timeout: 15)
      let accountShot = XCTAttachment(screenshot: app.screenshot())
      accountShot.name = "登录结果"
      accountShot.lifetime = .keepAlways
      add(accountShot)
      if !loggedIn {
        XCTContext.runActivity(named: "登录状态") { activity in
          let hierarchy = XCTAttachment(string: app.debugDescription)
          hierarchy.lifetime = .keepAlways
          activity.add(hierarchy)
        }
      }
      XCTAssertTrue(loggedIn)
    }
  }
  @MainActor func testLiveWikiReadingAndOutline() throws {
    guard ProcessInfo.processInfo.environment["SYTIME_LIVE_TESTS"] == "1" else {
      throw XCTSkip("Requires disposable API fixture")
    }
    let app = XCUIApplication()
    app.launchArguments = ["-serverURL", "http://127.0.0.1:4387"]
    app.launch()
    XCTAssertTrue(app.buttons["走进苏中"].waitForExistence(timeout: 15))
    app.swipeUp()
    let wiki = app.descendants(matching: .any).matching(identifier: "校园 Wiki").firstMatch
    XCTAssertTrue(wiki.waitForExistence(timeout: 10))
    wiki.tap()
    XCTAssertTrue(app.navigationBars["校园 Wiki"].waitForExistence(timeout: 10))
    let guide = app.staticTexts["原生校园指南"].firstMatch
    XCTAssertTrue(guide.waitForExistence(timeout: 15))
    guide.tap()
    XCTAssertTrue(app.staticTexts["欢迎来到校园"].waitForExistence(timeout: 10))
    let shot = XCTAttachment(screenshot: app.screenshot())
    shot.name = "原生 Wiki"
    shot.lifetime = .keepAlways
    add(shot)
  }
  @MainActor func testLiveShopDetailAndMap() throws {
    guard ProcessInfo.processInfo.environment["SYTIME_LIVE_TESTS"] == "1" else {
      throw XCTSkip("Requires disposable API fixture")
    }
    let app = XCUIApplication()
    app.launchArguments = ["-serverURL", "http://127.0.0.1:4387"]
    app.launch()
    XCTAssertTrue(app.buttons["走进苏中"].waitForExistence(timeout: 15))
    if !app.buttons["三元坊必吃榜"].isHittable { app.swipeUp(velocity: .slow) }
    app.buttons["三元坊必吃榜"].tap()
    let shop = app.staticTexts["原生联调面馆"].firstMatch
    XCTAssertTrue(shop.waitForExistence(timeout: 15))
    shop.tap()
    XCTAssertTrue(app.navigationBars["店铺详情"].waitForExistence(timeout: 10))
    XCTAssertTrue(app.staticTexts["找到这家店"].exists)
    let shot = XCTAttachment(screenshot: app.screenshot())
    shot.name = "原生店铺详情"
    shot.lifetime = .keepAlways
    add(shot)
  }
}

import XCTest

/// Maestro sends two taps as two separate commands, too far apart for a double tap, and has no second finger. The system's own test can do both.
final class Fingers: XCTestCase {
  func testPhotoIsEnlarged() throws {
    continueAfterFailure = false
    let app = XCUIApplication(bundleIdentifier: "com.eai.retrocamera")
    app.launchArguments = ["-AppleLanguages", "(ru)", "-AppleLocale", "ru_RU"]
    app.launch()
    func find(_ label: String) -> XCUIElement { app.descendants(matching: .any)[label].firstMatch }
    func keep(_ name: String) { try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "/tmp/fingers-\(name).png")) }
    func see(_ label: String, _ why: String) { 
      if find(label).waitForExistence(timeout: 60) { return }
      keep("lost")
      XCTFail("\(why): \(label)\n\(app.debugDescription.prefix(6000))")
    }
    // The walk before may have left the app in the video mode, where this button is called otherwise.
    see("Полка камер", "start"); find("Фото").tap()
    see("Лаборатория", "photo mode"); find("Лаборатория").tap()
    let print = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", "Снимок, ")).firstMatch
    XCTAssertTrue(print.waitForExistence(timeout: 30), "no prints"); print.tap()
    see("Снимок на весь экран", "viewer")
    let spot = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.4))
    spot.doubleTap()
    see("Снимок увеличен", "double tap"); keep("double")
    spot.doubleTap()
    see("Снимок на весь экран", "double tap back")
    find("Снимок на весь экран").pinch(withScale: 3, velocity: 3)
    see("Снимок увеличен", "two fingers"); keep("pinch")
    // One finger moves an enlarged picture and must not turn the page.
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.5)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.5)))
    see("Снимок увеличен", "moved"); keep("moved")
    spot.doubleTap()
    see("Снимок на весь экран", "back")
    spot.tap()
    XCTAssertTrue(find("Закрыть снимок").waitForNonExistence(timeout: 10), "one tap must hide the buttons"); keep("bare")
  }
}

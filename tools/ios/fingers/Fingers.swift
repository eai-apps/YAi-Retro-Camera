import XCTest

/// Maestro sends two taps as two separate commands, too far apart for a double tap, and has no second finger. The system's own test can do both.
final class Fingers: XCTestCase {
  private let app = XCUIApplication(bundleIdentifier: "com.eai.retrocamera")
  private func find(_ label: String) -> XCUIElement { app.descendants(matching: .any)[label].firstMatch }
  private func keep(_ name: String) { try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "/tmp/fingers-\(name).png")) }
  private func see(_ label: String, _ why: String) {
    if find(label).waitForExistence(timeout: 60) { return }
    keep("lost")
    XCTFail("\(why): \(label)\n\(app.debugDescription.prefix(6000))")
  }
  /// Opens the first print of the album on the whole screen.
  private func openPrint() {
    continueAfterFailure = false
    app.launchArguments = ["-AppleLanguages", "(ru)", "-AppleLocale", "ru_RU"]
    app.launch()
    // The walk before may have left the app in the video mode, where this button is called otherwise.
    see("Полка камер", "start"); find("Фото").tap()
    see("Лаборатория", "photo mode"); find("Лаборатория").tap()
    let print = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Снимок, ")).firstMatch
    XCTAssertTrue(print.waitForExistence(timeout: 30), "no prints"); print.tap()
    see("Снимок на весь экран", "viewer")
  }
  /// The photo with its text goes out through the system sheet. On an iPad the sheet needs a place to grow from, otherwise the app falls.
  func testPhotoGoesToAi() throws {
    openPrint()
    find("Изменить").tap()
    see("Другая эпоха в ChatGPT или Gemini", "print page"); find("Другая эпоха в ChatGPT или Gemini").tap()
    see("Промпт 1850-е, дагеротип", "list"); find("Промпт 1850-е, дагеротип").tap()
    see("Открыть сайт Gemini", "sites"); keep("ai")
    find("Отправить в приложение").tap()
    let sheet = app.descendants(matching: .any).matching(NSPredicate(format: "identifier CONTAINS 'ActivityListView' OR label IN {'Скопировать', 'Copy', 'Сохранить изображение', 'Save Image'}")).firstMatch
    if !sheet.waitForExistence(timeout: 60) { keep("lost"); XCTFail("no sheet\n\(app.debugDescription.prefix(9000))") }
    sleep(2); keep("sheet")
    // Leaving the sheet is not a mistake: no message, the page is still there.
    // On an iPad a touch beside the bubble is enough; on an iPhone the sheet is pulled down.
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.04, dy: 0.3)).tap()
    if !sheet.waitForNonExistence(timeout: 6) {
      app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.62)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.99)))
    }
    if !sheet.waitForNonExistence(timeout: 20) { keep("lost"); XCTFail("the sheet must close\n\(sheet.debugDescription.prefix(3000))\n\(app.debugDescription.prefix(6000))") }
    XCTAssertFalse(find("Не получилось").waitForExistence(timeout: 3), "closing is not a mistake")
    see("Отправить в приложение", "page after the sheet"); keep("after")
  }
  func testPhotoIsEnlarged() throws {
    openPrint()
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

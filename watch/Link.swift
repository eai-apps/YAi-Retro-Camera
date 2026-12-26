import SwiftUI
import WatchConnectivity
import WatchKit

/// What the iPhone says about its camera. Same names as WatchState in modules/retro-export/index.ts.
struct Finder: Equatable {
  var ready = false, video = false, recording = false, busy = false, front = false, pair = false
  var since: Date?
  var timer = 0, countdown = 0, pieces = 0
  var camera = "", accent = Color.orange

  init() {}
  init(_ m: [String: Any]) {
    func number(_ key: String) -> Double { (m[key] as? NSNumber)?.doubleValue ?? 0 }
    func flag(_ key: String) -> Bool { (m[key] as? NSNumber)?.boolValue ?? false }
    ready = flag("ready"); recording = flag("recording"); busy = flag("busy"); front = flag("front"); pair = flag("duo")
    video = m["mode"] as? String == "video"
    timer = Int(number("timer")); countdown = Int(number("countdown")); pieces = Int(number("pieces"))
    camera = m["camera"] as? String ?? ""
    if recording { since = Date().addingTimeInterval(-max(0, number("seconds"))) }
    if let hex = (m["accent"] as? String)?.dropFirst(), let v = UInt32(hex.prefix(6), radix: 16) {
      accent = Color(red: Double(v >> 16 & 255) / 255, green: Double(v >> 8 & 255) / 255, blue: Double(v & 255) / 255)
    }
  }
}

final class Link: NSObject, ObservableObject, WCSessionDelegate {
  @Published var finder = Finder()
  /// The iPhone app is on the screen and answers.
  @Published var near = false
  private let arguments = ProcessInfo.processInfo.arguments
  private var rehearsed = false
  private var demo: Bool { arguments.contains("-demo") }
  private var search: Timer?

  override init() {
    super.init()
    // For pictures of the watch screen on the build server.
    if arguments.contains("-demo") {
      finder = Finder(["ready": true, "mode": "video", "recording": arguments.contains("-rolling"), "seconds": 12, "timer": 3, "camera": "Супер 8", "accent": "#FF9D4D", "pieces": 3, "duo": true] as [String: Any])
      near = true
      return
    }
    WCSession.default.delegate = self
    WCSession.default.activate()
    // The person may open the iPhone app later than the watch app: keep looking, quietly.
    search = Timer.scheduledTimer(withTimeInterval: 3, repeats: true) { [weak self] _ in if let self = self, !self.near { self.press("sync") } }
  }
  func press(_ key: String) {
    if demo { return }
    if key != "sync" { WKInterfaceDevice.current().play(key == "shutter" ? .start : .click) }
    guard WCSession.default.isReachable else { near = false; return }
    WCSession.default.sendMessage(["press": key], replyHandler: { answer in
      let awake = (answer["awake"] as? NSNumber)?.boolValue ?? false
      DispatchQueue.main.async { self.near = awake; if awake { self.rehearse() } }
    }, errorHandler: { _ in DispatchQueue.main.async { self.near = false } })
  }
  private func take(_ message: [String: Any]) {
    DispatchQueue.main.async {
      let fresh = Finder(message), old = self.finder
      if fresh.countdown > 0, fresh.countdown != old.countdown { WKInterfaceDevice.current().play(.click) }
      if old.recording, !fresh.recording { WKInterfaceDevice.current().play(.stop) }
      self.finder = fresh
    }
  }
  /// On the build server: one real press travels to the iPhone and comes back as a new state.
  private func rehearse() {
    guard !rehearsed, let i = arguments.firstIndex(of: "-press"), i + 1 < arguments.count else { return }
    rehearsed = true
    press(arguments[i + 1])
  }
  func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
    if !session.receivedApplicationContext.isEmpty { take(session.receivedApplicationContext) }
    DispatchQueue.main.async { self.press("sync") }
  }
  func sessionReachabilityDidChange(_ session: WCSession) { DispatchQueue.main.async { self.press("sync") } }
  func session(_ session: WCSession, didReceiveMessage message: [String: Any]) { DispatchQueue.main.async { self.near = true }; take(message) }
  func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) { take(context) }
}

import UIKit
import WatchConnectivity

/// Talks to the Apple Watch app: buttons come in, the state of the camera goes out.
final class WatchLink: NSObject, WCSessionDelegate {
  static let keys: Set<String> = ["shutter", "turn", "next", "prev", "timer", "mode", "swap", "sync"]
  private var press: ((String) -> Void)?
  private var last: [String: Any] = [:]

  func start(_ press: @escaping (String) -> Void) {
    self.press = press
    // An iPad has no watch.
    guard WCSession.isSupported() else { return }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }
  func tell(_ state: [String: Any]) {
    var fresh = state
    fresh["at"] = Date().timeIntervalSince1970
    last = fresh
    send()
  }
  private func send() {
    guard WCSession.isSupported(), !last.isEmpty else { return }
    let session = WCSession.default
    guard session.activationState == .activated else { return }
    if session.isReachable { session.sendMessage(last, replyHandler: nil, errorHandler: nil) }
    else if session.isPaired, session.isWatchAppInstalled { try? session.updateApplicationContext(last) }
  }
  func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) { DispatchQueue.main.async { self.send() } }
  func sessionDidBecomeInactive(_ session: WCSession) {}
  func sessionDidDeactivate(_ session: WCSession) { session.activate() }
  func sessionReachabilityDidChange(_ session: WCSession) { DispatchQueue.main.async { self.send() } }
  func session(_ session: WCSession, didReceiveMessage message: [String: Any]) { receive(message) }
  func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
    // A camera cannot be opened from the background, so the watch must know whether the app is on the screen.
    DispatchQueue.main.async {
      let awake = UIApplication.shared.applicationState == .active
      replyHandler(["awake": awake])
      if awake { self.receive(message) }
    }
  }
  private func receive(_ message: [String: Any]) {
    guard let key = message["press"] as? String, WatchLink.keys.contains(key) else { return }
    DispatchQueue.main.async { self.press?(key) }
  }
}

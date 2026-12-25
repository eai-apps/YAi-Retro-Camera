import AVKit
import UIKit

/// Volume keys, Bluetooth remotes and the Camera Control button press our shutter (iOS 17.2 and newer).
/// The Apple Watch has its own app, see WatchLink.
final class ShutterKeys {
  private var interaction: UIInteraction?
  private weak var view: UIView?
  /// Main thread only.
  func listen(_ on: Bool, press: @escaping (String) -> Void) {
    guard #available(iOS 17.2, *) else { return }
    // The window itself: pages and dialogs come and go, the window stays.
    let window = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap(\.windows).first { $0.isKeyWindow }
    if let window = window, window !== view {
      if let old = interaction { view?.removeInteraction(old) }
      let made = AVCaptureEventInteraction { event in if event.phase == .began { press("shutter") } }
      window.addInteraction(made)
      interaction = made
      view = window
    }
    (interaction as? AVCaptureEventInteraction)?.isEnabled = on
  }
}

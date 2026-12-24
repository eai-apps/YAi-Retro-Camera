import AVKit
import UIKit

/// Volume keys, Bluetooth remotes and the Camera Control button press our shutter (iOS 17.2 and newer).
/// The Apple Watch app is a separate target and is not made yet.
final class ShutterKeys {
  private var interaction: UIInteraction?
  private weak var view: UIView?
  /// Main thread only.
  func listen(_ on: Bool, in screen: UIViewController?, press: @escaping (String) -> Void) {
    guard #available(iOS 17.2, *) else { return }
    if interaction == nil, let target = screen?.view {
      let made = AVCaptureEventInteraction { event in if event.phase == .began { press("shutter") } }
      target.addInteraction(made)
      interaction = made
      view = target
    }
    (interaction as? AVCaptureEventInteraction)?.isEnabled = on
  }
}

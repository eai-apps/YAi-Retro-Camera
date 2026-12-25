import ExpoModulesCore
import UIKit

/// Apple's Liquid Glass (iOS 26 and newer). Older Xcode or older system: an empty view, and the app draws its own glass.
final class SystemGlassView: ExpoView {
  private let pane = UIVisualEffectView(effect: nil)
  var radius: CGFloat = 22 { didSet { if radius != oldValue { shape() } } }
  var dark = false { didSet { if dark != oldValue { shape() } } }

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    backgroundColor = .clear
    // The app is dark everywhere; without this the glass would turn white like in a light app.
    pane.overrideUserInterfaceStyle = .dark
    pane.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    pane.frame = bounds
    addSubview(pane)
    shape()
  }
  override func layoutSubviews() {
    super.layoutSubviews()
    pane.frame = bounds
  }
  private func shape() {
    #if compiler(>=6.2)
    if #available(iOS 26.0, *) {
      let glass = UIGlassEffect(style: .regular)
      glass.tintColor = dark ? UIColor(white: 0.04, alpha: 0.35) : nil
      pane.effect = glass
      pane.cornerConfiguration = .corners(radius: .fixed(radius))
    }
    #endif
  }
}

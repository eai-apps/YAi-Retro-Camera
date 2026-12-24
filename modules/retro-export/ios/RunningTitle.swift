import CoreGraphics
import CoreImage
import Foundation
import ImageIO

/// Date, place and tape counter over a clip. The digits named in `ticks` change while the film runs.
final class RunningTitle {
  private struct Slot { let x: Int, y: Int, base: Double, div: Double, mod: Double, sub: Double }
  private let still: CIImage
  private let context: CGContext?
  private var digits: [CGImage] = []
  private var slots: [Slot] = []
  private var shown: [Int] = []
  private var cell = CGSize.zero
  private var ready: CIImage?

  init(picture: URL, atlas: URL?, ticks: [String: Any]?) throws {
    guard let image = CIImage(contentsOf: picture, options: [.colorSpace: NSNull()]) else { throw RetroError("Не удалось прочитать титры") }
    still = image
    guard let ticks = ticks, let atlas = atlas, let list = ticks["slots"] as? [[String: Any]], !list.isEmpty else { context = nil; return }
    func number(_ map: [String: Any], _ key: String) throws -> Double {
      guard let value = (map[key] as? NSNumber)?.doubleValue, value.isFinite else { throw RetroError("Некорректные часы") }
      return value
    }
    func load(_ url: URL) throws -> CGImage {
      guard let source = CGImageSourceCreateWithURL(url as CFURL, nil), let made = CGImageSourceCreateImageAtIndex(source, 0, nil) else { throw RetroError("Не удалось прочитать часы") }
      return made
    }
    let base = try load(picture), row = try load(atlas)
    let size = CGSize(width: try number(ticks, "cellW"), height: try number(ticks, "cellH"))
    guard size.width > 0, size.height > 0, row.width >= Int(size.width) * 10, list.count <= 24 else { throw RetroError("Некорректные часы") }
    slots = try list.map { Slot(x: Int(try number($0, "x")), y: Int(try number($0, "y")), base: try number($0, "base"), div: try number($0, "div"), mod: try number($0, "mod"), sub: try number($0, "sub")) }
    digits = (0..<10).compactMap { row.cropping(to: CGRect(x: CGFloat($0) * size.width, y: 0, width: size.width, height: size.height)) }
    cell = size
    shown = Array(repeating: -1, count: slots.count)
    context = CGContext(data: nil, width: base.width, height: base.height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
    context?.draw(base, in: CGRect(x: 0, y: 0, width: base.width, height: base.height))
  }
  /// The title as it looks at this second of the source.
  func image(at seconds: Double) -> CIImage {
    guard let context = context, digits.count == 10 else { return still }
    var changed = ready == nil
    for (i, slot) in slots.enumerated() {
      let units = ((slot.base + seconds) / slot.div).rounded(.down).truncatingRemainder(dividingBy: slot.mod)
      let digit = min(9, max(0, Int((units / slot.sub).rounded(.down)) % 10))
      if digit == shown[i] { continue }
      // Core Graphics counts from the bottom.
      let area = CGRect(x: CGFloat(slot.x), y: CGFloat(context.height - slot.y) - cell.height, width: cell.width, height: cell.height)
      context.clear(area)
      context.draw(digits[digit], in: area)
      shown[i] = digit
      changed = true
    }
    if changed, let made = context.makeImage() { ready = CIImage(cgImage: made, options: [.colorSpace: NSNull()]) }
    return ready ?? still
  }
}

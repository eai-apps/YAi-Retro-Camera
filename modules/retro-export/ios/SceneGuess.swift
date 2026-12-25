import CoreGraphics
import Foundation
import ImageIO
import Vision

/// Tells what is on a picture. The system's own model works on the phone itself, nothing is sent anywhere.
/// The app speaks in the class numbers of the Android model (see scene.ts), so every word of Vision gets one of them.
enum SceneGuess {
  /// class number: words of Vision, and how much each group is trusted.
  static let words: [(kind: Int, trust: Double, names: [String])] = [
    (925, 1, ["food", "fruit", "vegetable", "dessert", "cake", "bread", "pizza", "salad", "drink", "coffee", "meat", "seafood", "tableware", "cup", "mug", "bowl", "plate", "bottle", "drinking_glass"]),
    (208, 1, ["animal", "dog", "cat", "bird", "fish", "horse", "insect", "mammal", "reptile", "rodent", "butterfly"]),
    (986, 1, ["flower", "blossom", "rose", "tulip", "sunflower", "daisy", "flower_arrangement", "bouquet"]),
    (979, 0.9, ["ocean", "beach", "shore", "lake", "river", "waterfall", "water_body", "pool", "boat", "sailboat", "watercraft", "cruise_ship", "yacht", "underwater", "surfing"]),
    (979, 0.45, ["sky", "blue_sky", "cloudy"]),
    (971, 0.8, ["mountain", "hill", "forest", "tree", "grass", "foliage", "plant", "garden", "vegetation", "wheat", "sand_dune", "park", "snow", "canyon", "desert"]),
    (437, 1, ["automobile", "car", "bus", "train", "streetcar", "helicopter", "motorcycle", "bicycle", "truck", "airplane", "tractor", "scooter"]),
    (499, 0.9, ["building", "skyscraper", "cityscape", "street", "bridge", "house_single", "tower", "apartment", "belltower", "castle", "monument"]),
    (984, 0.9, ["people", "adult", "child", "baby", "crowd", "teen"]),
  ]
  static func look(_ url: URL) throws -> [String: Any] {
    guard let file = CGImageSourceCreateWithURL(url as CFURL, nil),
          let picture = CGImageSourceCreateThumbnailAtIndex(file, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 640] as CFDictionary) else { throw RetroError("Не удалось прочитать снимок") }
    let seen = VNClassifyImageRequest(), faces = VNDetectFaceRectanglesRequest()
    #if targetEnvironment(simulator)
    seen.usesCPUOnly = true; faces.usesCPUOnly = true
    #endif
    let handler = VNImageRequestHandler(cgImage: picture, options: [:])
    try handler.perform([seen])
    // Without the search for faces the rest of the answer is still good.
    try? handler.perform([faces])
    var sure: [String: Double] = [:]
    for one in seen.results ?? [] { sure[one.identifier] = Double(one.confidence) }
    var best: [Int: Double] = [:]
    for group in SceneGuess.words { for name in group.names { if let score = sure[name] { best[group.kind] = max(best[group.kind] ?? 0, score * group.trust) } } }
    let face = (faces.results ?? []).map { Double($0.boundingBox.width * $0.boundingBox.height) }.max() ?? 0
    // A face that fills a part of the frame is what the picture is about.
    if face > 0.015 { best[984] = max(best[984] ?? 0, min(1, 0.7 + face * 3)) }
    var (light, warm, green, blue) = try colours(picture)
    let sunset = sure["sunset_sunrise"] ?? 0, night = sure["night_sky"] ?? 0
    if face <= 0.015, max(sunset, night) > 0.5 { best = [:]; if sunset >= night { warm = max(warm, 0.3); light = min(max(light, 0.3), 0.6) } else { light = min(light, 0.1) } }
    let top = best.sorted { $0.value > $1.value }.prefix(5)
    return ["classes": top.map { $0.key }, "scores": top.map { $0.value }, "light": light, "warm": warm, "green": green, "blue": blue]
  }
  /// The same simple light as on Android: mean brightness, warmth, part of green and of blue points.
  private static func colours(_ picture: CGImage) throws -> (Double, Double, Double, Double) {
    let side = 96
    var pixels = [UInt8](repeating: 0, count: side * side * 4)
    let drawn: Bool = pixels.withUnsafeMutableBytes { bytes in
      guard let space = CGColorSpace(name: CGColorSpace.sRGB), let sheet = CGContext(data: bytes.baseAddress, width: side, height: side, bitsPerComponent: 8, bytesPerRow: side * 4, space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return false }
      let scale = CGFloat(side) / CGFloat(min(picture.width, picture.height)), w = CGFloat(picture.width) * scale, h = CGFloat(picture.height) * scale
      sheet.draw(picture, in: CGRect(x: (CGFloat(side) - w) / 2, y: (CGFloat(side) - h) / 2, width: w, height: h))
      return true
    }
    guard drawn else { throw RetroError("Не удалось прочитать снимок") }
    var light = 0.0, warm = 0.0, green = 0.0, blue = 0.0
    for i in stride(from: 0, to: pixels.count, by: 4) {
      let r = Double(pixels[i]) / 255, g = Double(pixels[i + 1]) / 255, b = Double(pixels[i + 2]) / 255
      light += r * 0.3 + g * 0.59 + b * 0.11; warm += r - b
      if g > r * 1.06, g > b * 1.08 { green += 1 }
      if b > r * 1.12, b > g * 1.02 { blue += 1 }
    }
    let n = Double(side * side)
    return (light / n, warm / n, green / n, blue / n)
  }
}

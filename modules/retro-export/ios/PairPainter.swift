import AVFoundation
import CoreImage
import ImageIO
import Metal

/// Two pictures in one frame. The same places live in duo.ts and in DuoPlaces (Kotlin).
struct PairPlaces {
  let big: CGRect, small: CGRect
  /// Corner radius and white rim of the small picture in pixels; 0 where the frame is simply divided.
  let radius: CGFloat, rim: CGFloat
  /// Core Image counts from the lower left corner.
  init(layout: String, corner: Int, size: CGSize) {
    let w = size.width, h = size.height
    switch layout {
    case "rows":
      big = CGRect(x: 0, y: h / 2, width: w, height: h / 2); small = CGRect(x: 0, y: 0, width: w, height: h / 2); radius = 0; rim = 0
    case "sides":
      big = CGRect(x: 0, y: 0, width: w / 2, height: h); small = CGRect(x: w / 2, y: 0, width: w / 2, height: h); radius = 0; rim = 0
    default:
      let round = layout == "round", short = min(w, h), gap = short * 0.045
      let bw = short * (round ? 0.36 : 0.32), bh = short * (round ? 0.36 : 0.32 * 4 / 3)
      big = CGRect(origin: .zero, size: size)
      // 0..3 are the corners, 100 and more is a place chosen by the finger: see duoSpot in src/engine/duo.ts.
      let u = corner < 100 ? CGFloat(corner % 2) : CGFloat((corner - 100) % 101) / 100
      let v = corner < 100 ? (corner < 2 ? 0 : 1) : CGFloat((corner - 100) / 101) / 100
      // v runs from the top down. Room is left for the date line below.
      let top = h - gap - bh, low = gap + h * 0.1
      small = CGRect(x: gap + (w - 2 * gap - bw) * u, y: top + (low - top) * v, width: bw, height: bh).integral
      radius = round ? small.width / 2 : short * 0.03
      rim = short * 0.006
    }
  }
}

final class PairPainter {
  let size: CGSize
  /// Null colour space: values stay as they are on the screen, like in the film engine.
  let context: CIContext
  private var shape: (key: String, places: PairPlaces, rim: CIImage?, hole: CIImage?)?
  init(size: CGSize) {
    self.size = size
    let options: [CIContextOption: Any] = [.workingColorSpace: NSNull(), .outputColorSpace: NSNull(), .cacheIntermediates: false]
    context = MTLCreateSystemDefaultDevice().map { CIContext(mtlDevice: $0, options: options) } ?? CIContext(options: options)
  }
  func paint(_ first: CIImage, _ second: CIImage, layout: String, corner: Int) -> CIImage {
    let key = "\(layout)\(corner)"
    if shape?.key != key {
      let places = PairPlaces(layout: layout, corner: corner, size: size)
      shape = (key, places, places.radius > 0 ? rounded(places.small, places.radius) : nil, places.radius > 0 ? rounded(places.small.insetBy(dx: places.rim, dy: places.rim), places.radius - places.rim) : nil)
    }
    let now = shape!, big = fill(first, now.places.big), small = fill(second, now.places.small), area = CGRect(origin: .zero, size: size)
    guard let rim = now.rim, let hole = now.hole else { return small.composited(over: big).cropped(to: area) }
    let base = rim.composited(over: big)
    return small.applyingFilter("CIBlendWithAlphaMask", parameters: [kCIInputBackgroundImageKey: base, kCIInputMaskImageKey: hole]).cropped(to: area)
  }
  func render(_ image: CIImage, to buffer: CVPixelBuffer) { context.render(image, to: buffer, bounds: CGRect(origin: .zero, size: size), colorSpace: nil) }
  func jpeg(_ image: CIImage) -> Data? {
    guard let space = CGColorSpace(name: CGColorSpace.sRGB), let still = context.createCGImage(image, from: CGRect(origin: .zero, size: size), format: .RGBA8, colorSpace: space) else { return nil }
    let data = NSMutableData()
    guard let file = CGImageDestinationCreateWithData(data, "public.jpeg" as CFString, 1, nil) else { return nil }
    CGImageDestinationAddImage(file, still, [kCGImageDestinationLossyCompressionQuality: 0.96] as CFDictionary)
    return CGImageDestinationFinalize(file) ? data as Data : nil
  }
  /// Fills its place without stretching.
  private func fill(_ image: CIImage, _ place: CGRect) -> CIImage {
    let own = image.extent, scale = max(place.width / own.width, place.height / own.height)
    return image.clampedToExtent().transformed(by: CGAffineTransform(translationX: -own.midX, y: -own.midY).concatenating(CGAffineTransform(scaleX: scale, y: scale)).concatenating(CGAffineTransform(translationX: place.midX, y: place.midY))).cropped(to: place)
  }
  private func rounded(_ place: CGRect, _ radius: CGFloat) -> CIImage? {
    CIFilter(name: "CIRoundedRectangleGenerator", parameters: ["inputExtent": CIVector(cgRect: place), "inputRadius": radius, "inputColor": CIColor.white])?.outputImage
  }
}

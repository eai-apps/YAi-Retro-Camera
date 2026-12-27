import CoreGraphics
import CoreImage
import ImageIO
import Vision

/// Pupils of people on a photo, found by the phone itself. Same answer as EyeFinder on Android.
enum EyeFinder {
  static let side = 2048
  static func look(_ url: URL) throws -> [String: Any] {
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil), let facts = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
          let wide = (facts[kCGImagePropertyPixelWidth] as? NSNumber)?.intValue, let high = (facts[kCGImagePropertyPixelHeight] as? NSNumber)?.intValue else { throw RetroError("Не удалось прочитать снимок") }
    // A photo may lie on its side with a note how to turn it; the small copy already stands upright.
    let lying = ((facts[kCGImagePropertyOrientation] as? NSNumber)?.intValue ?? 1) >= 5
    let options: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: min(side, max(wide, high))]
    guard let picture = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { throw RetroError("Не удалось открыть снимок") }
    let request = VNDetectFaceLandmarksRequest()
    #if targetEnvironment(simulator)
    // The simulator has no neural engine and silently finds nobody.
    request.usesCPUOnly = true
    #endif
    try VNImageRequestHandler(cgImage: picture, orientation: .up, options: [:]).perform([request])
    let size = CGSize(width: picture.width, height: picture.height)
    var eyes: [[String: Double]] = []
    for face in (request.results ?? []).prefix(8) {
      guard face.confidence >= 0.4, let marks = face.landmarks, let left = marks.leftPupil?.pointsInImage(imageSize: size).first, let right = marks.rightPupil?.pointsInImage(imageSize: size).first else { continue }
      let gap = hypot(left.x - right.x, left.y - right.y)
      if gap < 8 { continue }
      for (pupil, lid) in [(left, marks.leftEye), (right, marks.rightEye)] {
        // A closed eye does not answer the flash.
        if let lid = lid, !open(lid.pointsInImage(imageSize: size)) { continue }
        eyes.append(["x": Double(pupil.x / size.width), "y": Double(1 - pupil.y / size.height), "r": Double(gap * 0.085 / min(size.width, size.height))])
      }
    }
    if (request.results ?? []).isEmpty { eyes = search(picture) }
    return ["width": lying ? high : wide, "height": lying ? wide : high, "eyes": eyes]
  }
  /// The older face search of the system. It needs no neural engine and helps where Vision sees nobody.
  static func search(_ picture: CGImage) -> [[String: Double]] {
    let k = min(1, 1024 / CGFloat(max(picture.width, picture.height))), w = max(2, Int(CGFloat(picture.width) * k)), h = max(2, Int(CGFloat(picture.height) * k))
    var grey = [UInt8](repeating: 0, count: w * h)
    let drawn = grey.withUnsafeMutableBytes { bytes -> Bool in
      guard let sheet = CGContext(data: bytes.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return false }
      sheet.interpolationQuality = .high
      sheet.draw(picture, in: CGRect(x: 0, y: 0, width: w, height: h))
      return true
    }
    guard drawn, let detector = CIDetector(ofType: CIDetectorTypeFace, context: nil, options: [CIDetectorAccuracy: CIDetectorAccuracyHigh]) else { return [] }
    var eyes: [[String: Double]] = []
    for case let face as CIFaceFeature in detector.features(in: CIImage(cgImage: picture), options: [CIDetectorEyeBlink: true]).prefix(8) where face.hasLeftEyePosition && face.hasRightEyePosition {
      let gap = hypot(face.leftEyePosition.x - face.rightEyePosition.x, face.leftEyePosition.y - face.rightEyePosition.y) * k
      if gap < 8 { continue }
      for (place, closed) in [(face.leftEyePosition, face.leftEyeClosed), (face.rightEyePosition, face.rightEyeClosed)] where !closed {
        let (x, y) = pupil(grey, w, h, place.x * k, CGFloat(h) - place.y * k, gap)
        eyes.append(["x": Double(x / CGFloat(w)), "y": Double(y / CGFloat(h)), "r": Double(gap * 0.085 / CGFloat(min(w, h)))])
      }
    }
    return eyes
  }
  /// The darkest round place near the guess, with a slight pull towards the guess, as on Android.
  private static func pupil(_ grey: [UInt8], _ w: Int, _ h: Int, _ gx: CGFloat, _ gy: CGFloat, _ gap: CGFloat) -> (CGFloat, CGFloat) {
    let r = max(1, Int(gap * 0.07)), reach = max(2, Int(gap * 0.17))
    var best = Double.infinity, found = (gx, gy)
    for dy in -reach...reach { for dx in -reach...reach {
      let cx = Int(gx) + dx, cy = Int(gy) + dy
      var sum = 0, n = 0
      for v in -r...r { for u in -r...r where u * u + v * v <= r * r {
        let px = cx + u, py = cy + v
        if px >= 0, py >= 0, px < w, py < h { sum += Int(grey[py * w + px]); n += 1 }
      } }
      if n < r * r { continue }
      // Lashes and brows lie above the pupil, so going up costs more.
      let away = Double(dx * dx + dy * dy) / Double(reach * reach) * 26 + (dy < 0 ? Double(-dy) * 10 / Double(reach) : 0), cost = Double(sum) / Double(n) + away
      if cost < best { best = cost; found = (CGFloat(cx) + 0.5, CGFloat(cy) + 0.5) }
    } }
    return found
  }
  /// The outline of an open eye is much more than a line, however the head is tilted.
  private static func open(_ line: [CGPoint]) -> Bool {
    guard line.count > 3 else { return true }
    var area: CGFloat = 0, longest: CGFloat = 0
    for (i, a) in line.enumerated() {
      let b = line[(i + 1) % line.count]
      area += a.x * b.y - b.x * a.y
      for c in line { longest = max(longest, hypot(a.x - c.x, a.y - c.y)) }
    }
    return longest > 0 && abs(area) / 2 / (longest * longest) > 0.08
  }
}

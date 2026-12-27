import CoreGraphics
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
    return ["width": lying ? high : wide, "height": lying ? wide : high, "eyes": eyes]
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

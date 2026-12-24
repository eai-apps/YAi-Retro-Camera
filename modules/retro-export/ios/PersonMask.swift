import CoreImage
import UIKit
import Vision

/// People cut out by the system's own on-device model. Same answer as PersonMask on Android.
final class PersonMask {
  private let files: MediaFiles
  init(files: MediaFiles) { self.files = files }

  func create(_ uri: String) throws -> [String: Any] {
    let request = VNGeneratePersonSegmentationRequest()
    request.qualityLevel = .accurate
    request.outputPixelFormat = kCVPixelFormatType_OneComponent8
    try VNImageRequestHandler(url: files.privateFile(uri), options: [:]).perform([request])
    guard let buffer = request.results?.first?.pixelBuffer else { return ["uri": "", "coverage": 0] }
    CVPixelBufferLockBaseAddress(buffer, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
    let width = CVPixelBufferGetWidth(buffer), height = CVPixelBufferGetHeight(buffer), stride = CVPixelBufferGetBytesPerRow(buffer)
    guard let base = CVPixelBufferGetBaseAddress(buffer)?.assumingMemoryBound(to: UInt8.self) else { throw RetroError("Не удалось выделить человека") }
    // Premultiplied white: the colour equals the transparency.
    var pixels = [UInt8](repeating: 0, count: width * height * 4)
    var sum = 0
    for y in 0..<height { for x in 0..<width {
      let a = base[y * stride + x], i = (y * width + x) * 4
      pixels[i] = a; pixels[i + 1] = a; pixels[i + 2] = a; pixels[i + 3] = a
      sum += Int(a)
    } }
    let image: CGImage? = pixels.withUnsafeMutableBytes { bytes in
      CGContext(data: bytes.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)?.makeImage()
    }
    guard let image = image, let data = UIImage(cgImage: image).pngData() else { throw RetroError("Не удалось выделить человека") }
    let target = try files.folder("prints").appendingPathComponent(UUID().uuidString + ".png")
    try data.write(to: target, options: .atomic)
    return ["uri": target.absoluteString, "coverage": Double(sum) / 255 / Double(max(1, width * height))]
  }
}

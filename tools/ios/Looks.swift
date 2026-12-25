// Draws every camera with Metal and compares it with the picture the Android engine made of the same photo (assets/looks).
import AVFoundation
import CoreImage
import ImageIO
import Vision

func checkCameras(list: URL, root: URL, sheet: URL) throws -> (count: Int, worst: String, difference: Double) {
  struct Camera: Decodable { let id: String, photo: String, uniforms: [String: Double] }
  let cameras = try JSONDecoder().decode([Camera].self, from: Data(contentsOf: list)), renderer = try FilmRenderer(source: FilmShaderSource.metal)
  let width = 440, height = 550, small = (w: 22, h: 27)
  let context = CIContext(options: [.workingColorSpace: NSNull(), .outputColorSpace: NSNull()])
  func picture(_ url: URL) throws -> CIImage { guard let image = CIImage(contentsOf: url, options: [.colorSpace: NSNull()]) else { throw RetroError("no picture \(url.lastPathComponent)") }; return image }
  // Grain falls differently on every chip, so the pictures are compared as soft patches of colour.
  func patches(_ image: CIImage) -> [Double] {
    let soft = image.transformed(by: CGAffineTransform(translationX: -image.extent.minX, y: -image.extent.minY))
    var pixels = [UInt8](repeating: 0, count: 4), all: [Double] = []
    for y in 0..<small.h { for x in 0..<small.w {
      let cell = CGRect(x: soft.extent.width * CGFloat(x) / CGFloat(small.w), y: soft.extent.height * CGFloat(y) / CGFloat(small.h), width: soft.extent.width / CGFloat(small.w), height: soft.extent.height / CGFloat(small.h))
      context.render(soft.applyingFilter("CIAreaAverage", parameters: [kCIInputExtentKey: CIVector(cgRect: cell)]), toBitmap: &pixels, rowBytes: 4, bounds: CGRect(x: 0, y: 0, width: 1, height: 1), format: .RGBA8, colorSpace: nil)
      all += pixels.prefix(3).map(Double.init)
    } }
    return all
  }
  let across = 10, tile = (w: 176, h: 220)
  let board = CGContext(data: nil, width: across * tile.w, height: (cameras.count + across - 1) / across * tile.h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
  var worst = ("", 0.0)
  for (i, camera) in cameras.enumerated() { try autoreleasepool {
    var image = try picture(root.appendingPathComponent("assets/samples/\(camera.photo).jpg"))
    let scale = max(CGFloat(width) / image.extent.width, CGFloat(height) / image.extent.height)
    image = image.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
    image = image.transformed(by: CGAffineTransform(translationX: (CGFloat(width) - image.extent.width) / 2, y: (CGFloat(height) - image.extent.height) / 2))
    var made: CVPixelBuffer?
    CVPixelBufferCreate(nil, width, height, kCVPixelFormatType_32BGRA, [kCVPixelBufferMetalCompatibilityKey: true, kCVPixelBufferIOSurfacePropertiesKey: [:] as [String: Any]] as CFDictionary, &made)
    try renderer.render(image.cropped(to: CGRect(x: 0, y: 0, width: width, height: height)), look: FilmLook(camera.uniforms.mapValues { NSNumber(value: $0) }), time: 4.4, to: made!)
    let ours = CIImage(cvPixelBuffer: made!, options: [.colorSpace: NSNull()]), theirs = try picture(root.appendingPathComponent("assets/looks/\(camera.id).webp"))
    let a = patches(ours), b = patches(theirs), difference = zip(a, b).reduce(0) { $0 + abs($1.0 - $1.1) } / Double(a.count)
    print("camera", camera.id, String(format: "%.1f", difference))
    if difference > worst.1 { worst = (camera.id, difference) }
    board.draw(context.createCGImage(ours, from: ours.extent)!, in: CGRect(x: i % across * tile.w, y: board.height - (i / across + 1) * tile.h, width: tile.w, height: tile.h))
  } }
  let file = CGImageDestinationCreateWithURL(sheet as CFURL, "public.png" as CFString, 1, nil)!
  CGImageDestinationAddImage(file, board.makeImage()!, nil)
  CGImageDestinationFinalize(file)
  return (cameras.count, worst.0, worst.1)
}
/// The advice "which camera fits": Vision must find the plain subject of a photo.
func checkScenes(root: URL) throws -> [String] {
  let known = Set(try VNClassifyImageRequest().supportedIdentifiers())
  print("words of Vision:", known.sorted().joined(separator: " "))
  print("unknown words:", SceneGuess.words.flatMap { $0.names }.filter { !known.contains($0) })
  var wrong: [String] = []
  for (file, kind) in [("assets/samples/cat.jpg", 208), ("assets/samples/raccoon.jpg", 208), ("assets/samples/cup.jpg", 925), ("modules/retro-export/android/src/androidTest/assets/person.jpg", 984)] {
    let seen = try SceneGuess.look(root.appendingPathComponent(file))
    print("scene", file, seen)
    if (seen["classes"] as? [Int])?.first != kind { wrong.append(file) }
  }
  return wrong
}

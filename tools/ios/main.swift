// Draws one frame through the real compositor code and checks orientation, date layer and effect.
import AVFoundation
import CoreImage
import ImageIO
import UniformTypeIdentifiers
import Vision

setvbuf(stdout, nil, _IONBF, 0)
/// Optimised builds swallow the text of a precondition; this one always speaks.
func demand(_ truth: Bool, _ text: String) { if !truth { print("FAILED:", text); exit(1) } }
let folder = URL(fileURLWithPath: CommandLine.arguments[1])
try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
let width = 540, height = 960
let renderer = try FilmRenderer(source: FilmShaderSource.metal)
// Bottom-left origin: red in the top half, blue in the bottom half.
let area = CGRect(x: 0, y: 0, width: width, height: height)
let picture = CIImage(color: CIColor(red: 0.8, green: 0.1, blue: 0.1)).cropped(to: CGRect(x: 0, y: height / 2, width: width, height: height / 2))
  .composited(over: CIImage(color: CIColor(red: 0.1, green: 0.1, blue: 0.8)).cropped(to: area))
func draw(_ uniforms: [String: Any], _ name: String) throws -> (Int, Int) -> [Int] {
  var target: CVPixelBuffer?
  CVPixelBufferCreate(nil, width, height, kCVPixelFormatType_32BGRA, [kCVPixelBufferMetalCompatibilityKey: true, kCVPixelBufferIOSurfacePropertiesKey: [:] as [String: Any]] as CFDictionary, &target)
  guard let buffer = target else { throw RetroError("no buffer") }
  try renderer.render(picture, look: FilmLook(uniforms), time: 3.4, to: buffer)
  let image = CIImage(cvPixelBuffer: buffer), context = CIContext()
  let file = CGImageDestinationCreateWithURL(folder.appendingPathComponent(name + ".png") as CFURL, UTType.png.identifier as CFString, 1, nil)!
  CGImageDestinationAddImage(file, context.createCGImage(image, from: image.extent)!, nil)
  CGImageDestinationFinalize(file)
  CVPixelBufferLockBaseAddress(buffer, .readOnly)
  let base = CVPixelBufferGetBaseAddress(buffer)!.assumingMemoryBound(to: UInt8.self), stride = CVPixelBufferGetBytesPerRow(buffer)
  return { x, y in let p = base + y * stride + x * 4; return [Int(p[2]), Int(p[1]), Int(p[0])] }
}
let plain = try draw([:], "neutral")
print("top", plain(270, 200), "bottom", plain(270, 760))
demand(plain(270, 200)[0] > 180 && plain(270, 200)[2] < 60, "the top of the picture must stay on top")
demand(plain(270, 760)[2] > 180, "the bottom must stay at the bottom")
let film = try draw(["uGate": 1, "uGrain": 0.5, "uWarmth": 0.4, "uHalation": 0.5, "uWeave": 0.7, "uDust": 1, "uScratches": 1, "uLeak": 0.4, "uChroma": 0.6, "uScanlines": 0.4], "film")
demand(film(3, 3).reduce(0, +) < 90, "projector gate must cover the corner")
print("iPhone film engine draws correctly")

// The clock of a recording: digit 7 must stand where the slot says, counted from the top, and change a second later.
func save(_ width: Int, _ height: Int, _ name: String, _ paint: (CGContext) -> Void) -> URL {
  let sheet = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  paint(sheet)
  let url = folder.appendingPathComponent(name)
  let file = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil)!
  CGImageDestinationAddImage(file, sheet.makeImage()!, nil)
  CGImageDestinationFinalize(file)
  return url
}
let blank = save(200, 400, "title.png") { _ in }
let digits = save(400, 40, "digits.png") { sheet in
  for d in 0..<10 { sheet.setFillColor(CGColor(colorSpace: CGColorSpaceCreateDeviceRGB(), components: [CGFloat(d) / 10, CGFloat(d) / 10, CGFloat(d) / 10, 1])!); sheet.fill(CGRect(x: d * 40, y: 0, width: 40, height: 40)) }
}
print("clock files", blank.lastPathComponent, digits.lastPathComponent)
let clock: RunningTitle
do { clock = try RunningTitle(picture: blank, atlas: digits, ticks: ["cellW": 40, "cellH": 40, "slots": [["x": 100, "y": 50, "base": 7, "div": 1, "mod": 60, "sub": 1]]]) } catch { print("FAILED:", error); exit(1) }
func shade(_ seconds: Double, _ x: Int, _ top: Int) -> [UInt8] {
  var pixel = [UInt8](repeating: 0, count: 4)
  CIContext(options: [.workingColorSpace: NSNull()]).render(clock.image(at: seconds), toBitmap: &pixel, rowBytes: 4, bounds: CGRect(x: x, y: 399 - top, width: 1, height: 1), format: .RGBA8, colorSpace: nil)
  return pixel
}
let seven = shade(0.4, 120, 70), eight = shade(1.4, 120, 70), empty = shade(1.4, 120, 330)
print("clock", seven, eight, empty)
demand(abs(Int(seven[0]) - 178) < 14 && abs(Int(eight[0]) - 204) < 14 && empty[3] == 0, "the clock on the recording must run in its place")
print("iPhone clock runs correctly")

// Red eyes stand on the pupils.
do { if let wrong = try checkEyes(root: URL(fileURLWithPath: CommandLine.arguments[2]), folder: folder) { demand(false, wrong) } } catch { print("FAILED:", error); exit(1) }
print("red eyes work")

// All cameras of the shelf, and the advice which of them fits.
do {
  let root = URL(fileURLWithPath: CommandLine.arguments[2])
  let all = try checkCameras(list: URL(fileURLWithPath: CommandLine.arguments[3]), root: root, sheet: folder.appendingPathComponent("cameras.png"))
  print("cameras", all.count, "furthest from Android:", all.worst, all.difference)
  demand(all.count == 94 && all.difference < 16, "a camera looks different from Android")
  let wrong = try checkScenes(root: root)
  demand(wrong.isEmpty, "not recognised: \(wrong)")
} catch { print("FAILED:", error); exit(1) }
print("every camera looks like on Android")

// Living light: the viewfinder and photos are drawn by Skia, finished films by Metal. The sun must stand in the same place at the same second.
do {
  let root = URL(fileURLWithPath: CommandLine.arguments[2]), drawn = URL(fileURLWithPath: CommandLine.arguments[4])
  let light = try checkCameras(list: drawn.appendingPathComponent("light.json"), root: root, sheet: folder.appendingPathComponent("light.png"), drawn: drawn)
  print("living light", light.count, "furthest from the viewfinder:", light.worst, light.difference)
  demand(light.count == 16 && light.difference < 6, "a film has another light than its viewfinder")
} catch { print("FAILED:", error); exit(1) }
print("living light works")

// Cinema effect: behind a person the wall melts, the person stays; without people nothing changes.
do {
  let root = URL(fileURLWithPath: CommandLine.arguments[2]), size = CGSize(width: 1080, height: 1440)
  func fit(_ image: CIImage) -> CIImage {
    let k = max(size.width / image.extent.width, size.height / image.extent.height), big = image.transformed(by: CGAffineTransform(scaleX: k, y: k))
    return big.transformed(by: CGAffineTransform(translationX: (size.width - big.extent.width) / 2 - big.extent.minX, y: (size.height - big.extent.height) / 2 - big.extent.minY)).cropped(to: CGRect(origin: .zero, size: size))
  }
  func open(_ name: String) throws -> CIImage { guard let image = CIImage(contentsOf: root.appendingPathComponent(name), options: [.colorSpace: NSNull()]) else { throw RetroError(name) }; return image }
  let paper = CIContext(options: [.workingColorSpace: NSNull(), .outputColorSpace: NSNull()])
  func keep(_ image: CIImage, _ name: String) { let file = CGImageDestinationCreateWithURL(folder.appendingPathComponent(name) as CFURL, "public.png" as CFString, 1, nil)!; CGImageDestinationAddImage(file, paper.createCGImage(image, from: CGRect(origin: .zero, size: size))!, nil); CGImageDestinationFinalize(file) }
  /// How much two pictures differ in a part of the frame, and how much fine detail one has there.
  func mean(_ image: CIImage, _ part: CGRect) -> Double {
    var p = [UInt8](repeating: 0, count: 4)
    paper.render(image.applyingFilter("CIAreaAverage", parameters: [kCIInputExtentKey: CIVector(cgRect: part)]), toBitmap: &p, rowBytes: 4, bounds: CGRect(x: 0, y: 0, width: 1, height: 1), format: .RGBA8, colorSpace: nil)
    return Double(Int(p[0]) + Int(p[1]) + Int(p[2])) / 3
  }
  func change(_ a: CIImage, _ b: CIImage, _ part: CGRect) -> Double { mean(a.applyingFilter("CIDifferenceBlendMode", parameters: [kCIInputBackgroundImageKey: b]), part) }
  // A chequered wall stands behind the person of the test photo, so that the melting can be measured.
  let person = fit(try open("modules/retro-export/android/src/androidTest/assets/person.jpg")), cine = try Portrait(renderer: renderer, size: size, strength: 0.7)
  var out = person
  for _ in 0..<6 { out = try cine.develop(person) }
  keep(person, "cine-before.png"); keep(out, "cine-after.png")
  let whole = CGRect(origin: .zero, size: size)
  print("cinema: people", cine.coverage, "blind", cine.blind, "change", change(out, person, whole))
  demand(cine.blind == 0 && cine.coverage > 0.05, "the person was not found")
  let city = fit(try open("assets/samples/canal.jpg")), empty = try Portrait(renderer: renderer, size: size, strength: 0.7)
  var same = city
  for _ in 0..<4 { same = try empty.develop(city) }
  print("cinema without people:", empty.coverage, "change", change(same, city, whole))
  demand(change(same, city, whole) < 1, "without people the picture must stay sharp")
  // The person is moved over the city: sharp inside, melted outside.
  let request = VNGeneratePersonSegmentationRequest()
  request.qualityLevel = .accurate
  request.outputPixelFormat = kCVPixelFormatType_OneComponent8
  try VNImageRequestHandler(ciImage: person, options: [:]).perform([request])
  let shape = CIImage(cvPixelBuffer: request.results!.first!.pixelBuffer), mask = shape.transformed(by: CGAffineTransform(scaleX: size.width / shape.extent.width, y: size.height / shape.extent.height))
  let staged = person.applyingFilter("CIBlendWithMask", parameters: [kCIInputBackgroundImageKey: city, kCIInputMaskImageKey: mask]).cropped(to: whole), stage = try Portrait(renderer: renderer, size: size, strength: 0.7)
  var film = staged
  for _ in 0..<6 { film = try stage.develop(staged) }
  keep(staged, "cine-city-before.png"); keep(film, "cine-city-after.png")
  // Weighted by the mask: how much changed on the person and around.
  let gone = film.applyingFilter("CIDifferenceBlendMode", parameters: [kCIInputBackgroundImageKey: staged]), black = CIImage(color: .black).cropped(to: whole)
  let part = mean(mask, whole) / 255, on = mean(gone.applyingFilter("CIBlendWithMask", parameters: [kCIInputBackgroundImageKey: black, kCIInputMaskImageKey: mask]), whole) / part
  let around = mean(black.applyingFilter("CIBlendWithMask", parameters: [kCIInputBackgroundImageKey: gone, kCIInputMaskImageKey: mask]), whole) / (1 - part)
  print("cinema over the city: person changed by", on, "background by", around)
  demand(around > 3 && around > on * 3, "the background must melt and the person must not")
} catch { print("FAILED:", error); exit(1) }
print("cinema effect works")

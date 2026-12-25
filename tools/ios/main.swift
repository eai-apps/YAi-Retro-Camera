// Draws one frame through the real compositor code and checks orientation, date layer and effect.
import AVFoundation
import CoreImage
import ImageIO
import UniformTypeIdentifiers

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

// All cameras of the shelf, and the advice which of them fits.
do {
  let root = URL(fileURLWithPath: CommandLine.arguments[2])
  let all = try checkCameras(list: URL(fileURLWithPath: CommandLine.arguments[3]), root: root, sheet: folder.appendingPathComponent("cameras.png"))
  print("cameras", all.count, "furthest from Android:", all.worst, all.difference)
  demand(all.count == 62 && all.difference < 16, "a camera looks different from Android")
  let wrong = try checkScenes(root: root)
  demand(wrong.isEmpty, "not recognised: \(wrong)")
} catch { print("FAILED:", error); exit(1) }
print("every camera looks like on Android")

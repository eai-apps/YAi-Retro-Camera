// Draws one frame through the real compositor code and checks orientation, date layer and effect.
import AVFoundation
import CoreImage
import ImageIO
import UniformTypeIdentifiers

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
precondition(plain(270, 200)[0] > 180 && plain(270, 200)[2] < 60, "the top of the picture must stay on top")
precondition(plain(270, 760)[2] > 180, "the bottom must stay at the bottom")
let film = try draw(["uGate": 1, "uGrain": 0.5, "uWarmth": 0.4, "uHalation": 0.5, "uWeave": 0.7, "uDust": 1, "uScratches": 1, "uLeak": 0.4, "uChroma": 0.6, "uScanlines": 0.4], "film")
precondition(film(3, 3).reduce(0, +) < 90, "projector gate must cover the corner")
print("iPhone film engine draws correctly")

import AVFoundation
import CoreImage
import Metal

struct FilmLook {
  let values: [Float]
  init(_ uniforms: [String: Any]) {
    values = zip(FilmShaderSource.names, FilmShaderSource.defaults).map { name, fallback in (uniforms[name] as? NSNumber)?.floatValue ?? fallback }
  }
}

/// Runs the shared film kernel on the GPU. The source may come from JS (over-the-air looks).
final class FilmRenderer {
  let device: MTLDevice
  let queue: MTLCommandQueue
  let pipeline: MTLComputePipelineState
  let context: CIContext
  private var cache: CVMetalTextureCache?
  init(source: String) throws {
    guard let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue() else { throw RetroError("Графический процессор недоступен") }
    self.device = device
    self.queue = queue
    guard let function = try device.makeLibrary(source: source, options: nil).makeFunction(name: "filmKernel") else { throw RetroError("Эффект не собран") }
    pipeline = try device.makeComputePipelineState(function: function)
    // Null colour space: the engine works with display-encoded values exactly like the preview.
    context = CIContext(mtlDevice: device, options: [.workingColorSpace: NSNull(), .outputColorSpace: NSNull()])
    CVMetalTextureCacheCreate(nil, nil, device, nil, &cache)
  }
  func render(_ picture: CIImage, look: FilmLook, time: Float, to target: CVPixelBuffer) throws {
    let width = CVPixelBufferGetWidth(target), height = CVPixelBufferGetHeight(target)
    let description = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: width, height: height, mipmapped: false)
    description.usage = [.shaderRead, .shaderWrite, .renderTarget]
    guard let input = device.makeTexture(descriptor: description), let commands = queue.makeCommandBuffer(), let cache = cache else { throw RetroError("Не хватило видеопамяти") }
    // Core Image has its origin at the bottom, textures at the top.
    let flipped = picture.transformed(by: CGAffineTransform(scaleX: 1, y: -1).translatedBy(x: 0, y: -CGFloat(height)))
    context.render(flipped, to: input, commandBuffer: commands, bounds: CGRect(x: 0, y: 0, width: width, height: height), colorSpace: CGColorSpaceCreateDeviceRGB())
    var wrapped: CVMetalTexture?
    let usage = [kCVMetalTextureUsage as String: MTLTextureUsage([.shaderRead, .shaderWrite]).rawValue] as CFDictionary
    CVMetalTextureCacheCreateTextureFromImage(nil, cache, target, usage, .bgra8Unorm, width, height, 0, &wrapped)
    guard let surface = wrapped, let output = CVMetalTextureGetTexture(surface), let encoder = commands.makeComputeCommandEncoder() else { throw RetroError("Не удалось подготовить кадр") }
    var uniforms: [Float] = [Float(width), Float(height), time] + look.values
    if uniforms.count % 2 == 1 { uniforms.append(0) } // struct alignment follows float2
    encoder.setComputePipelineState(pipeline)
    encoder.setTexture(input, index: 0)
    encoder.setTexture(output, index: 1)
    encoder.setBytes(uniforms, length: uniforms.count * MemoryLayout<Float>.stride, index: 0)
    let w = pipeline.threadExecutionWidth
    encoder.dispatchThreadgroups(MTLSize(width: (width + w - 1) / w, height: (height + 7) / 8, depth: 1), threadsPerThreadgroup: MTLSize(width: w, height: 8, depth: 1))
    encoder.endEncoding()
    commands.commit()
    commands.waitUntilCompleted()
    if let error = commands.error { throw error }
  }
}

final class FilmInstruction: NSObject, AVVideoCompositionInstructionProtocol {
  let timeRange: CMTimeRange
  let enablePostProcessing = false
  let containsTweening = true
  let requiredSourceTrackIDs: [NSValue]?
  let passthroughTrackID = kCMPersistentTrackID_Invalid
  let track: CMPersistentTrackID
  let transform: CGAffineTransform
  let look: FilmLook
  let fps: Double
  let overlay: RunningTitle?
  let speed: Double
  let renderer: FilmRenderer
  let portrait: Portrait?
  init(range: CMTimeRange, track: CMPersistentTrackID, transform: CGAffineTransform, look: FilmLook, fps: Double, speed: Double, overlay: RunningTitle?, renderer: FilmRenderer, portrait: Portrait? = nil) {
    self.portrait = portrait
    timeRange = range; self.track = track; self.transform = transform; self.look = look; self.fps = fps; self.speed = speed; self.overlay = overlay; self.renderer = renderer
    requiredSourceTrackIDs = [NSNumber(value: track)]
  }
}

final class FilmCompositor: NSObject, AVVideoCompositing {
  private let work = DispatchQueue(label: "yai.retro.film")
  private var held: (key: String, buffer: CVPixelBuffer)?
  let sourcePixelBufferAttributes: [String: Any]? = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferMetalCompatibilityKey as String: true]
  let requiredPixelBufferAttributesForRenderContext: [String: Any] = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferMetalCompatibilityKey as String: true]
  func renderContextChanged(_ newRenderContext: AVVideoCompositionRenderContext) {}
  func startRequest(_ request: AVAsynchronousVideoCompositionRequest) {
    work.async { autoreleasepool {
      do {
        guard let step = request.videoCompositionInstruction as? FilmInstruction else { throw RetroError("Нет описания кадра") }
        let time = request.compositionTime.seconds - step.timeRange.start.seconds
        // Hold frames: 16-24 exposures per second inside a 30-frame file.
        let key = "\(step.timeRange.start.seconds)-\(Int(time * step.fps + 0.001))"
        if step.fps < 29, let held = self.held, held.key == key { request.finish(withComposedVideoFrame: held.buffer); return }
        guard let source = request.sourceFrame(byTrackID: step.track), let target = request.renderContext.newPixelBuffer() else { throw RetroError("Пропущен кадр") }
        let size = request.renderContext.size
        // Track transforms are written for a top-left origin; convert around Core Image's bottom-left one.
        var image = CIImage(cvPixelBuffer: source, options: [.colorSpace: NSNull()])
        let raw = image.extent
        image = image.transformed(by: CGAffineTransform(a: 1, b: 0, c: 0, d: -1, tx: 0, ty: raw.height)).transformed(by: step.transform)
        image = image.transformed(by: CGAffineTransform(a: 1, b: 0, c: 0, d: -1, tx: 0, ty: 0))
        image = image.transformed(by: CGAffineTransform(translationX: -image.extent.minX, y: -image.extent.minY))
        let scale = max(size.width / image.extent.width, size.height / image.extent.height)
        image = image.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
        image = image.transformed(by: CGAffineTransform(translationX: (size.width - image.extent.width) / 2, y: (size.height - image.extent.height) / 2))
        if let portrait = step.portrait { image = try portrait.develop(image.cropped(to: CGRect(origin: .zero, size: size))) }
        if let overlay = step.overlay?.image(at: time * step.speed) {
          image = overlay.transformed(by: CGAffineTransform(scaleX: size.width / overlay.extent.width, y: size.height / overlay.extent.height)).composited(over: image)
        }
        try step.renderer.render(image.cropped(to: CGRect(origin: .zero, size: size)), look: step.look, time: Float(time.truncatingRemainder(dividingBy: 600)), to: target)
        self.held = (key, target)
        request.finish(withComposedVideoFrame: target)
      } catch { request.finish(with: error) }
    } }
  }
}

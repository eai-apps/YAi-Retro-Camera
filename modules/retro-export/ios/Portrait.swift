import AVFoundation
import CoreImage
import Metal
import Vision

/// Cinema effect: the person stays sharp, everything behind melts like behind a large lens. The same steps and numbers as Portrait.kt.
/// Works between the framed picture and the date with the film, so letters stay sharp and grain lies on everything alike.
/// One object serves one clip; its frames come one after another.
final class Portrait {
  private let device: MTLDevice, queue: MTLCommandQueue, context: CIContext
  private let spread: MTLComputePipelineState, melt: MTLComputePipelineState, lay: MTLComputePipelineState
  private let width: Int, height: Int, strength: Float
  private let picture: MTLTexture, small: MTLTexture, blurred: MTLTexture, result: MTLTexture
  private var mask: MTLTexture?
  private let eye = VNSequenceRequestHandler(), people = VNGeneratePersonSegmentationRequest()
  private var tiny: CVPixelBuffer?
  private var calm: [Float] = []
  private var count = 0
  private var presence: Float = 0
  /// Part of the last picture taken by people, 0..1, and how often Vision gave no answer; tests look at both.
  private(set) var coverage: Float = 0
  private(set) var blind = 0

  init(renderer: FilmRenderer, size: CGSize, strength: Double) throws {
    device = renderer.device; queue = renderer.queue; context = renderer.context
    width = Int(size.width); height = Int(size.height); self.strength = Float(min(1, max(0, strength)))
    let library = try device.makeLibrary(source: Portrait.source, options: nil), device = self.device
    func step(_ name: String) throws -> MTLComputePipelineState {
      guard let function = library.makeFunction(name: name) else { throw RetroError("Эффект не собран") }
      return try device.makeComputePipelineState(function: function)
    }
    spread = try step("cineSpread"); melt = try step("cineMelt"); lay = try step("cineLay")
    func sheet(_ w: Int, _ h: Int, _ format: MTLPixelFormat) throws -> MTLTexture {
      let plan = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: format, width: w, height: h, mipmapped: false)
      plan.usage = [.shaderRead, .shaderWrite, .renderTarget]
      guard let made = device.makeTexture(descriptor: plan) else { throw RetroError("Не хватило видеопамяти") }
      return made
    }
    let sw = max(2, width / 3), sh = max(2, height / 3)
    picture = try sheet(width, height, .bgra8Unorm); result = try sheet(width, height, .bgra8Unorm)
    small = try sheet(sw, sh, .rgba16Float); blurred = try sheet(sw, sh, .rgba16Float)
    people.qualityLevel = .balanced
    people.outputPixelFormat = kCVPixelFormatType_OneComponent8
    #if targetEnvironment(simulator)
    people.usesCPUOnly = true
    #endif
    let scale = 640 / CGFloat(max(width, height))
    CVPixelBufferCreate(nil, max(2, Int(CGFloat(width) * scale)), max(2, Int(CGFloat(height) * scale)), kCVPixelFormatType_32BGRA, [kCVPixelBufferMetalCompatibilityKey: true, kCVPixelBufferIOSurfacePropertiesKey: [String: Any]()] as CFDictionary, &tiny)
  }

  /// The picture must fill the frame; it comes back with the melted background. Valid until the next call.
  func develop(_ image: CIImage) throws -> CIImage {
    let area = CGRect(x: 0, y: 0, width: width, height: height)
    // People move little between two frames: every second look is enough, the mask flows from one to the next.
    if count % 2 == 0 { find(image) }
    count += 1
    let power = strength * presence
    guard power > 0.004, let mask = mask else { return image }
    guard let commands = queue.makeCommandBuffer() else { throw RetroError("Не хватило видеопамяти") }
    // Core Image has its origin at the bottom, textures at the top.
    let flip = CGAffineTransform(scaleX: 1, y: -1).translatedBy(x: 0, y: -CGFloat(height))
    context.render(image.transformed(by: flip), to: picture, commandBuffer: commands, bounds: area, colorSpace: CGColorSpaceCreateDeviceRGB())
    let reach = Float(min(small.width, small.height)) * 0.030 * (0.35 + 0.65 * strength)
    try run(commands, spread, [picture, mask, small], [1 / Float(width), 1 / Float(height)])
    try run(commands, melt, [small, blurred], [reach / Float(small.width), reach / Float(small.height)])
    try run(commands, lay, [picture, mask, blurred, result], [min(1, power * 1.6), 0])
    commands.commit()
    commands.waitUntilCompleted()
    if let error = commands.error { throw error }
    guard let made = CIImage(mtlTexture: result, options: [.colorSpace: NSNull()]) else { throw RetroError("Не удалось подготовить кадр") }
    return made.transformed(by: flip).cropped(to: area)
  }
  private func run(_ commands: MTLCommandBuffer, _ step: MTLComputePipelineState, _ sheets: [MTLTexture], _ numbers: [Float]) throws {
    guard let encoder = commands.makeComputeCommandEncoder(), let target = sheets.last else { throw RetroError("Не удалось подготовить кадр") }
    encoder.setComputePipelineState(step)
    for (i, sheet) in sheets.enumerated() { encoder.setTexture(sheet, index: i) }
    encoder.setBytes(numbers, length: numbers.count * MemoryLayout<Float>.stride, index: 0)
    let w = step.threadExecutionWidth
    encoder.dispatchThreadgroups(MTLSize(width: (target.width + w - 1) / w, height: (target.height + 7) / 8, depth: 1), threadsPerThreadgroup: MTLSize(width: w, height: 8, depth: 1))
    encoder.endEncoding()
  }
  private func find(_ image: CIImage) {
    guard let tiny = tiny else { return }
    let w = CVPixelBufferGetWidth(tiny), h = CVPixelBufferGetHeight(tiny)
    context.render(image.transformed(by: CGAffineTransform(scaleX: CGFloat(w) / CGFloat(width), y: CGFloat(h) / CGFloat(height))), to: tiny, bounds: CGRect(x: 0, y: 0, width: w, height: h), colorSpace: nil)
    // Without an answer the last mask stays; a film with a sharp background is better than no film.
    guard (try? eye.perform([people], on: tiny)) != nil, let seen = people.results?.first?.pixelBuffer else { blind += 1; return }
    CVPixelBufferLockBaseAddress(seen, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(seen, .readOnly) }
    let mw = CVPixelBufferGetWidth(seen), mh = CVPixelBufferGetHeight(seen), row = CVPixelBufferGetBytesPerRow(seen)
    guard let base = CVPixelBufferGetBaseAddress(seen)?.assumingMemoryBound(to: UInt8.self) else { blind += 1; return }
    let first = calm.count != mw * mh
    if first { calm = [Float](repeating: 0, count: mw * mh) }
    var bytes = [UInt8](repeating: 0, count: mw * mh), sum: Float = 0
    calm.withUnsafeMutableBufferPointer { calm in bytes.withUnsafeMutableBufferPointer { bytes in
      for y in 0..<mh { for x in 0..<mw {
        let i = y * mw + x, fresh = Float(base[y * row + x]) / 255, value = first ? fresh : calm[i] * 0.38 + fresh * 0.62
        calm[i] = value; sum += value; bytes[i] = UInt8(min(1, max(0, value)) * 255)
      } }
    } }
    coverage = sum / Float(mw * mh)
    // Nobody in the picture: it stays sharp instead of melting as a whole. The change is gradual.
    let here = min(1, max(0, (coverage - 0.008) / 0.02))
    presence = first ? here : presence * 0.8 + here * 0.2
    if mask?.width != mw || mask?.height != mh { mask = device.makeTexture(descriptor: .texture2DDescriptor(pixelFormat: .r8Unorm, width: mw, height: mh, mipmapped: false)) }
    mask?.replace(region: MTLRegionMake2D(0, 0, mw, mh), mipmapLevel: 0, withBytes: bytes, bytesPerRow: mw)
  }

  private static let source = """
  #include <metal_stdlib>
  using namespace metal;
  constexpr sampler soft(filter::linear, address::clamp_to_edge);
  static float2 place(uint2 at, uint2 size) { return (float2(at) + 0.5) / float2(size); }
  // Only the background is spread, so no colour of the person leaks around the head. Lamps weigh more and turn into discs of light.
  kernel void cineSpread(texture2d<float> picture [[texture(0)]], texture2d<float> mask [[texture(1)]], texture2d<float, access::write> target [[texture(2)]], constant float2& s [[buffer(0)]], uint2 at [[thread_position_in_grid]]) {
    uint2 size(target.get_width(), target.get_height());
    if (at.x >= size.x || at.y >= size.y) return;
    float2 p = place(at, size);
    float3 c = (picture.sample(soft, p + s).rgb + picture.sample(soft, p - s).rgb + picture.sample(soft, p + float2(s.x, -s.y)).rgb + picture.sample(soft, p + float2(-s.x, s.y)).rgb) * 0.25;
    float l = max(c.r, max(c.g, c.b));
    float back = (1.0 - smoothstep(0.12, 0.5, mask.sample(soft, p).r)) * (0.22 + 0.78 * smoothstep(0.75, 1.0, l));
    target.write(float4(c * back, back), at);
  }
  kernel void cineMelt(texture2d<float> picture [[texture(0)]], texture2d<float, access::write> target [[texture(1)]], constant float2& reach [[buffer(0)]], uint2 at [[thread_position_in_grid]]) {
    uint2 size(target.get_width(), target.get_height());
    if (at.x >= size.x || at.y >= size.y) return;
    float2 p = place(at, size);
    float4 sum = float4(0.0);
    for (int i = 0; i < 40; i++) { float n = float(i) + 0.5, a = n * 2.39996; sum += picture.sample(soft, p + float2(cos(a), sin(a)) * sqrt(n / 40.0) * reach); }
    target.write(sum / 40.0, at);
  }
  kernel void cineLay(texture2d<float> picture [[texture(0)]], texture2d<float> mask [[texture(1)]], texture2d<float> melted [[texture(2)]], texture2d<float, access::write> target [[texture(3)]], constant float2& power [[buffer(0)]], uint2 at [[thread_position_in_grid]]) {
    uint2 size(target.get_width(), target.get_height());
    if (at.x >= size.x || at.y >= size.y) return;
    float2 p = place(at, size);
    float3 sharp = picture.sample(soft, p).rgb;
    float4 far4 = melted.sample(soft, p);
    float3 far = mix(sharp, far4.rgb / max(far4.a, 0.004), smoothstep(0.004, 0.03, far4.a));
    float person = smoothstep(0.32, 0.68, mask.sample(soft, p).r);
    target.write(float4(mix(sharp, far, (1.0 - person) * power.x), 1.0), at);
  }
  """
}

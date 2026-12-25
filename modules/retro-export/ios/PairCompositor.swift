import AVFoundation
import CoreImage

final class PairInstruction: NSObject, AVVideoCompositionInstructionProtocol {
  let timeRange: CMTimeRange
  let enablePostProcessing = false
  let containsTweening = true
  let requiredSourceTrackIDs: [NSValue]?
  let passthroughTrackID = kCMPersistentTrackID_Invalid
  let tracks: [(id: CMPersistentTrackID, transform: CGAffineTransform)]
  let layout: String, corner: Int, painter: PairPainter
  init(range: CMTimeRange, tracks: [(id: CMPersistentTrackID, transform: CGAffineTransform)], layout: String, corner: Int, painter: PairPainter) {
    timeRange = range; self.tracks = tracks; self.layout = layout; self.corner = corner; self.painter = painter
    requiredSourceTrackIDs = tracks.map { NSNumber(value: $0.id) }
  }
}

/// Puts the frames of two recordings into one. When one of them has no frame for a moment, its last one stays.
final class PairCompositor: NSObject, AVVideoCompositing {
  private let work = DispatchQueue(label: "yai.retro.pair")
  private var last: [CMPersistentTrackID: CVPixelBuffer] = [:]
  let sourcePixelBufferAttributes: [String: Any]? = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferMetalCompatibilityKey as String: true]
  let requiredPixelBufferAttributesForRenderContext: [String: Any] = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferMetalCompatibilityKey as String: true]
  func renderContextChanged(_ newRenderContext: AVVideoCompositionRenderContext) {}
  func startRequest(_ request: AVAsynchronousVideoCompositionRequest) {
    work.async { autoreleasepool {
      do {
        guard let step = request.videoCompositionInstruction as? PairInstruction else { throw RetroError("Нет описания кадра") }
        let pictures = try step.tracks.map { track -> CIImage in
          if let fresh = request.sourceFrame(byTrackID: track.id) { self.last[track.id] = fresh }
          guard let buffer = self.last[track.id] else { throw RetroError("Пропущен кадр") }
          return CIImage(cvPixelBuffer: buffer, options: [.colorSpace: NSNull()]).standing(track.transform)
        }
        guard let target = request.renderContext.newPixelBuffer() else { throw RetroError("Не хватило памяти для кадра") }
        step.painter.render(step.painter.paint(pictures[0], pictures[1], layout: step.layout, corner: step.corner), to: target)
        request.finish(withComposedVideoFrame: target)
      } catch { request.finish(with: error) }
    } }
  }
}
extension CIImage {
  /// Track transforms are written for a top-left origin; convert around Core Image's bottom-left one.
  func standing(_ transform: CGAffineTransform) -> CIImage {
    let flip = CGAffineTransform(scaleX: 1, y: -1)
    let image = transformed(by: flip).transformed(by: transform).transformed(by: flip)
    return image.transformed(by: CGAffineTransform(translationX: -image.extent.minX, y: -image.extent.minY))
  }
}

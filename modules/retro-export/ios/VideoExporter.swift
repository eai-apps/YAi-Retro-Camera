import AVFoundation
import CoreImage
import Photos

/// Joins clips into one film. Every clip keeps its own camera, frame rate, stamp and sound.
final class VideoExporter {
  private var session: AVAssetExportSession?
  private let files: MediaFiles
  init(files: MediaFiles) { self.files = files }
  var progress: Int { session.map { Int($0.progress * 100) } ?? -1 }
  func cancel() { session?.cancelExport() }

  func export(_ options: [String: Any]) throws -> [String: Any] {
    guard session == nil else { throw RetroError("Сохранение уже выполняется") }
    guard let clips = options["clips"] as? [[String: Any]], !clips.isEmpty else { throw RetroError("Нет кусков") }
    let audioMode = options["audioMode"] as? String ?? "live"
    let edge: Double = ["4k": 3840, "720": 1280][options["quality"] as? String ?? ""] ?? 1920
    let shader = (options["metalShader"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? FilmShaderSource.metal
    let renderer = try FilmRenderer(source: shader)
    let composition = AVMutableComposition()
    guard let video = composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else { throw RetroError("Не удалось создать дорожку") }
    var sound: AVMutableCompositionTrack?
    var instructions: [FilmInstruction] = []
    var temporary: [URL] = []
    defer { temporary.forEach { try? FileManager.default.removeItem(at: $0) }; session = nil }
    var cursor = CMTime.zero
    var ratio = 9.0 / 16
    for (index, clip) in clips.enumerated() {
      let asset = AVURLAsset(url: try files.privateFile(clip["uri"] as? String ?? ""))
      guard let source = asset.tracks(withMediaType: .video).first else { throw RetroError("В куске нет изображения") }
      if index == 0 {
        let box = CGRect(origin: .zero, size: source.naturalSize).applying(source.preferredTransform)
        ratio = ["1:1": 1, "16:9": 16.0 / 9, "3:4": 0.75, "4:3": 4.0 / 3, "original": Double(abs(box.width) / abs(box.height))][options["aspect"] as? String ?? ""] ?? 9.0 / 16
      }
      let range = source.timeRange
      try video.insertTimeRange(range, of: source, at: cursor)
      let fps = (clip["fps"] as? NSNumber)?.doubleValue ?? 30
      if audioMode != "mute" {
        var heard: AVAsset? = asset
        if audioMode == "vintage", let url = try AudioTools.character(asset, sound: clip["sound"] as? [String: Any] ?? [:], fps: Float(fps)) {
          temporary.append(url); heard = AVURLAsset(url: url)
        }
        if let track = heard?.tracks(withMediaType: .audio).first {
          if sound == nil { sound = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) }
          try sound?.insertTimeRange(CMTimeRange(start: track.timeRange.start, duration: min(track.timeRange.duration, range.duration)), of: track, at: cursor)
        }
      }
      let overlay = try (clip["overlayUri"] as? String).flatMap { $0.isEmpty ? nil : $0 }.map { try files.privateFile($0) }
        .flatMap { CIImage(contentsOf: $0, options: [.colorSpace: NSNull()]) }
      instructions.append(FilmInstruction(range: CMTimeRange(start: cursor, duration: range.duration), track: video.trackID, transform: source.preferredTransform,
        look: FilmLook(clip["uniforms"] as? [String: Any] ?? [:]), fps: fps, overlay: overlay, renderer: renderer))
      cursor = cursor + range.duration
    }
    let width = ratio >= 1 ? edge : (edge * ratio / 2).rounded() * 2
    let height = ratio >= 1 ? (edge / ratio / 2).rounded() * 2 : edge
    let plan = AVMutableVideoComposition()
    plan.customVideoCompositorClass = FilmCompositor.self
    plan.instructions = instructions
    plan.frameDuration = CMTime(value: 1, timescale: 30)
    plan.renderSize = CGSize(width: width, height: height)
    plan.colorPrimaries = AVVideoColorPrimaries_ITU_R_709_2
    plan.colorTransferFunction = AVVideoTransferFunction_ITU_R_709_2
    plan.colorYCbCrMatrix = AVVideoYCbCrMatrix_ITU_R_709_2
    guard let job = AVAssetExportSession(asset: composition, presetName: AVAssetExportPresetHighestQuality) else { throw RetroError("Кодек недоступен") }
    let target = try files.folder("films").appendingPathComponent("YAi_Retro_\(Int(Date().timeIntervalSince1970 * 1000)).mp4")
    job.outputURL = target
    job.outputFileType = .mp4
    job.videoComposition = plan
    session = job
    let gate = DispatchSemaphore(value: 0)
    job.exportAsynchronously { gate.signal() }
    gate.wait()
    guard job.status == .completed else {
      try? FileManager.default.removeItem(at: target)
      throw job.status == .cancelled ? RetroError("Сборка остановлена. Все куски на месте.") : (job.error ?? RetroError("Не удалось собрать фильм"))
    }
    let info = try files.inspect(target)
    try files.addToPhotos { PHAssetCreationRequest.forAsset().addResource(with: .video, fileURL: target, options: nil) }
    return ["success": true, "outputUri": target.absoluteString, "durationMs": info["durationMs"] ?? 0, "width": Int(width), "height": Int(height),
            "hasAudio": info["hasAudio"] ?? false, "fileSizeBytes": info["sizeBytes"] ?? 0]
  }
}

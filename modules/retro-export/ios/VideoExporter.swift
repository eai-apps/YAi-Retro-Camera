import AVFoundation
import CoreImage
import ImageIO
import Photos

/// Same two steps as on Android: `render` develops one clip or photo into a cached part, `join` glues parts without film effects.
final class VideoExporter {
  private var session: AVAssetExportSession?
  private var written: Double?
  private var stopped = false
  private let files: MediaFiles
  init(files: MediaFiles) { self.files = files }
  var progress: Int { written.map { Int($0 * 100) } ?? session.map { Int($0.progress * 100) } ?? -1 }
  func cancel() { stopped = true; session?.cancelExport() }

  private func number(_ options: [String: Any], _ key: String, _ fallback: Double) -> Double {
    let value = (options[key] as? NSNumber)?.doubleValue ?? fallback
    return value.isFinite ? value : fallback
  }
  private func text(_ options: [String: Any], _ key: String) -> String? { (options[key] as? String).flatMap { $0.isEmpty ? nil : $0 } }
  private func time(_ ms: Double) -> CMTime { CMTime(value: CMTimeValue(ms.rounded()), timescale: 1000) }

  func render(_ options: [String: Any]) throws -> [String: Any] {
    guard let key = text(options, "key"), key.range(of: "^[a-z0-9]{6,64}$", options: .regularExpression) != nil else { throw RetroError("Нет ключа куска") }
    let target = try files.folder("parts").appendingPathComponent(key + ".mp4")
    if FileManager.default.fileExists(atPath: target.path) {
      if let ready = try? files.inspect(target) {
        try? FileManager.default.setAttributes([.modificationDate: Date()], ofItemAtPath: target.path)
        return ready
      }
      try? FileManager.default.removeItem(at: target)
    }
    let source = try files.privateFile(text(options, "uri") ?? "")
    let edge: Double = ["4k": 3840, "720": 1280][options["quality"] as? String ?? ""] ?? 1920
    let ratio: Double = ["1:1": 1, "16:9": 16.0 / 9, "3:4": 0.75, "4:3": 4.0 / 3][options["aspect"] as? String ?? ""] ?? 9.0 / 16
    let size = CGSize(width: ratio >= 1 ? edge : (edge * ratio / 2).rounded() * 2, height: ratio >= 1 ? (edge / ratio / 2).rounded() * 2 : edge)
    let renderer = try FilmRenderer(source: text(options, "metalShader") ?? FilmShaderSource.metal)
    let look = FilmLook(options["uniforms"] as? [String: Any] ?? [:])
    let ticks = options["ticks"] as? [String: Any]
    let overlay = try text(options, "overlayUri").map { try RunningTitle(picture: files.privateFile($0), atlas: ticks.flatMap { text($0, "atlasUri") }.map { try files.privateFile($0) }, ticks: ticks) }
    let temporary = target.deletingPathExtension().appendingPathExtension("tmp.mp4")
    try? FileManager.default.removeItem(at: temporary)
    defer { try? FileManager.default.removeItem(at: temporary); session = nil; written = nil }
    let fps = min(60, max(8, number(options, "fps", 30)))
    if options["kind"] as? String == "image" {
      try still(source, seconds: min(60, max(0.04, number(options, "durationMs", 2000) / 1000)), size: size, fps: fps, look: look, overlay: overlay, renderer: renderer, to: temporary)
    } else {
      try clip(source, options, size: size, fps: fps, look: look, overlay: overlay, renderer: renderer, to: temporary)
    }
    try FileManager.default.moveItem(at: temporary, to: target)
    return try files.inspect(target)
  }

  private func clip(_ source: URL, _ options: [String: Any], size: CGSize, fps: Double, look: FilmLook, overlay: RunningTitle?, renderer: FilmRenderer, to target: URL) throws {
    let asset = AVURLAsset(url: source)
    guard let picture = asset.tracks(withMediaType: .video).first else { throw RetroError("В куске нет изображения") }
    let start = time(max(0, number(options, "trimStartMs", 0))), end = number(options, "trimEndMs", 0)
    let last = end > 0 ? min(time(end), picture.timeRange.duration) : picture.timeRange.duration
    let range = CMTimeRange(start: picture.timeRange.start + start, duration: last - start)
    guard range.duration.seconds > 0.03 else { throw RetroError("Кусок обрезан целиком") }
    let composition = AVMutableComposition()
    guard let video = composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else { throw RetroError("Не удалось создать дорожку") }
    try video.insertTimeRange(range, of: picture, at: .zero)
    let mode = options["audioMode"] as? String ?? "live"
    var temporary: URL?
    defer { if let url = temporary { try? FileManager.default.removeItem(at: url) } }
    if mode != "mute" {
      var heard: AVAsset? = asset
      if mode == "vintage", let url = try AudioTools.character(asset, sound: options["sound"] as? [String: Any] ?? [:], fps: Float(fps)) { temporary = url; heard = AVURLAsset(url: url) }
      if let track = heard?.tracks(withMediaType: .audio).first, let sound = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) {
        let part = CMTimeRange(start: track.timeRange.start + start, duration: range.duration).intersection(track.timeRange)
        if part.duration.seconds > 0 { try sound.insertTimeRange(part, of: track, at: .zero) }
      }
    }
    let speed = min(4, max(0.25, number(options, "speed", 1)))
    let shown = CMTimeMultiplyByFloat64(range.duration, multiplier: 1 / speed)
    if speed != 1 { composition.scaleTimeRange(CMTimeRange(start: .zero, duration: range.duration), toDuration: shown) }
    let plan = AVMutableVideoComposition()
    plan.customVideoCompositorClass = FilmCompositor.self
    plan.instructions = [FilmInstruction(range: CMTimeRange(start: .zero, duration: composition.duration), track: video.trackID, transform: picture.preferredTransform, look: look, fps: fps, speed: speed, overlay: overlay, renderer: renderer)]
    plan.frameDuration = CMTime(value: 1, timescale: 30)
    plan.renderSize = size
    plan.colorPrimaries = AVVideoColorPrimaries_ITU_R_709_2
    plan.colorTransferFunction = AVVideoTransferFunction_ITU_R_709_2
    plan.colorYCbCrMatrix = AVVideoYCbCrMatrix_ITU_R_709_2
    try export(composition, preset: AVAssetExportPresetHighestQuality, to: target) { $0.videoComposition = plan }
  }

  /// A photo becomes moving film: grain, weave and camera move are drawn for every frame.
  private func still(_ source: URL, seconds: Double, size: CGSize, fps: Double, look: FilmLook, overlay: RunningTitle?, renderer: FilmRenderer, to target: URL) throws {
    guard var image = CIImage(contentsOf: source, options: [.colorSpace: NSNull()]) else { throw RetroError("Не удалось прочитать фото") }
    let scale = max(size.width / image.extent.width, size.height / image.extent.height)
    image = image.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
    image = image.transformed(by: CGAffineTransform(translationX: (size.width - image.extent.width) / 2 - image.extent.minX, y: (size.height - image.extent.height) / 2 - image.extent.minY))
    if let overlay = overlay?.image(at: 0) { image = overlay.transformed(by: CGAffineTransform(scaleX: size.width / overlay.extent.width, y: size.height / overlay.extent.height)).composited(over: image) }
    image = image.cropped(to: CGRect(origin: .zero, size: size))
    let writer = try AVAssetWriter(outputURL: target, fileType: .mp4)
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: Int(size.width), AVVideoHeightKey: Int(size.height),
      AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: max(size.width, size.height) >= 3840 ? 45_000_000 : 20_000_000],
      AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2]])
    input.expectsMediaDataInRealTime = false
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
      kCVPixelBufferWidthKey as String: Int(size.width), kCVPixelBufferHeightKey as String: Int(size.height), kCVPixelBufferMetalCompatibilityKey as String: true])
    writer.add(input)
    guard writer.startWriting() else { throw writer.error ?? RetroError("Кодек недоступен") }
    writer.startSession(atSourceTime: .zero)
    let count = max(1, Int((seconds * 30).rounded()))
    var held: (step: Int, buffer: CVPixelBuffer)?
    for frame in 0..<count {
      if stopped { writer.cancelWriting(); throw RetroError("Сборка остановлена. Все куски на месте.") }
      while !input.isReadyForMoreMediaData { if writer.status == .failed { throw writer.error ?? RetroError("Не удалось собрать кадр") }; Thread.sleep(forTimeInterval: 0.004) }
      let at = Double(frame) / 30, step = Int(at * fps + 0.001)
      if held == nil || held!.step != step {
        var fresh: CVPixelBuffer?
        if let pool = adaptor.pixelBufferPool { CVPixelBufferPoolCreatePixelBuffer(nil, pool, &fresh) }
        guard let buffer = fresh else { throw RetroError("Не хватило памяти для кадра") }
        try autoreleasepool { try renderer.render(image, look: look, time: Float(at), to: buffer) }
        held = (step, buffer)
      }
      guard adaptor.append(held!.buffer, withPresentationTime: CMTime(value: CMTimeValue(frame), timescale: 30)) else { throw writer.error ?? RetroError("Не удалось записать кадр") }
      written = Double(frame + 1) / Double(count)
    }
    input.markAsFinished()
    writer.endSession(atSourceTime: CMTime(value: CMTimeValue(count), timescale: 30))
    let gate = DispatchSemaphore(value: 0)
    writer.finishWriting { gate.signal() }
    gate.wait()
    guard writer.status == .completed else { throw writer.error ?? RetroError("Не удалось собрать фото в кино") }
  }

  func join(_ options: [String: Any]) throws -> [String: Any] {
    let parts = try (options["parts"] as? [String] ?? []).map { try files.privateFile($0) }
    guard !parts.isEmpty else { throw RetroError("Нет кусков") }
    let film = AVMutableComposition()
    guard let video = film.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else { throw RetroError("Не удалось создать дорожку") }
    var sound: AVMutableCompositionTrack?
    var cursor = CMTime.zero
    for part in parts {
      let asset = AVURLAsset(url: part)
      guard let picture = asset.tracks(withMediaType: .video).first else { throw RetroError("В куске нет изображения") }
      try video.insertTimeRange(picture.timeRange, of: picture, at: cursor)
      if let track = asset.tracks(withMediaType: .audio).first {
        if sound == nil { sound = film.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) }
        try sound?.insertTimeRange(CMTimeRange(start: track.timeRange.start, duration: min(track.timeRange.duration, picture.timeRange.duration)), of: track, at: cursor)
      }
      cursor = cursor + picture.timeRange.duration
    }
    let own = Float(min(1, max(0, number(options, "volume", 1))))
    let mix = AVMutableAudioMix()
    if let sound = sound {
      let level = AVMutableAudioMixInputParameters(track: sound)
      level.setVolume(own, at: .zero)
      mix.inputParameters.append(level)
    }
    let music = try text(options, "musicUri").map { AVURLAsset(url: try files.privateFile($0)) }
    if let tune = music?.tracks(withMediaType: .audio).first, let track = film.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid), tune.timeRange.duration.seconds > 0.2 {
      var at = CMTime.zero
      while at < cursor {
        try track.insertTimeRange(CMTimeRange(start: tune.timeRange.start, duration: min(tune.timeRange.duration, cursor - at)), of: tune, at: at)
        at = at + tune.timeRange.duration
      }
      let volume = Float(min(1, max(0, number(options, "musicVolume", 0.7)))), level = AVMutableAudioMixInputParameters(track: track)
      let tail = min(cursor, CMTime(value: 18, timescale: 10))
      level.setVolume(volume, at: .zero)
      level.setVolumeRamp(fromStartVolume: volume, toEndVolume: 0, timeRange: CMTimeRange(start: cursor - tail, duration: tail))
      mix.inputParameters.append(level)
    }
    let voice = try text(options, "voiceUri").map { AVURLAsset(url: try files.privateFile($0)) }
    if let words = voice?.tracks(withMediaType: .audio).first, let track = film.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) {
      try track.insertTimeRange(CMTimeRange(start: words.timeRange.start, duration: min(words.timeRange.duration, cursor)), of: words, at: .zero)
      let level = AVMutableAudioMixInputParameters(track: track)
      level.setVolume(Float(min(1, max(0, number(options, "voiceVolume", 1)))), at: .zero)
      mix.inputParameters.append(level)
    }
    let hidden = options["private"] as? Bool ?? false
    let name = hidden ? "film_\(UUID().uuidString).mp4" : "YAi_Retro_\(Int(Date().timeIntervalSince1970 * 1000)).mp4"
    let target = try files.folder(hidden ? "parts" : "films").appendingPathComponent(name)
    defer { session = nil }
    // Without mixing nothing has to be encoded at all.
    let glue = music == nil && voice == nil && own == 1
    try export(film, preset: glue ? AVAssetExportPresetPassthrough : AVAssetExportPresetHighestQuality, to: target) { if !glue { $0.audioMix = mix } }
    let info = try files.inspect(target)
    if !hidden { try files.addToPhotos { PHAssetCreationRequest.forAsset().addResource(with: .video, fileURL: target, options: nil) } }
    return ["success": true, "outputUri": target.absoluteString, "durationMs": info["durationMs"] ?? 0, "width": info["width"] ?? 0, "height": info["height"] ?? 0,
            "hasAudio": info["hasAudio"] ?? false, "fileSizeBytes": info["sizeBytes"] ?? 0]
  }

  private func export(_ asset: AVAsset, preset: String, to target: URL, setup: (AVAssetExportSession) -> Void) throws {
    if stopped { throw RetroError("Сборка остановлена. Все куски на месте.") }
    guard let job = AVAssetExportSession(asset: asset, presetName: preset) else { throw RetroError("Кодек недоступен") }
    job.outputURL = target
    job.outputFileType = .mp4
    setup(job)
    session = job
    let gate = DispatchSemaphore(value: 0)
    job.exportAsynchronously { gate.signal() }
    gate.wait()
    guard job.status == .completed else {
      try? FileManager.default.removeItem(at: target)
      throw job.status == .cancelled ? RetroError("Сборка остановлена. Все куски на месте.") : (job.error ?? RetroError("Не удалось собрать фильм"))
    }
  }
}

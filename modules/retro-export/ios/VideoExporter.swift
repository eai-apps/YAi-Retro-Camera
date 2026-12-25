import AVFoundation
import CoreImage
import ImageIO
import Photos

/// Same two steps as on Android: `render` develops one clip or photo into a cached part, `join` glues parts without film effects.
final class VideoExporter {
  private var session: AVAssetExportSession?
  private var written: Double?
  private(set) var stopped = false
  private var reader: AVAssetReader?
  private let files: MediaFiles
  init(files: MediaFiles) { self.files = files }
  var progress: Int { written.map { Int($0 * 100) } ?? session.map { Int($0.progress * 100) } ?? -1 }
  func cancel() { stopped = true; session?.cancelExport(); reader?.cancelReading() }

  private func number(_ options: [String: Any], _ key: String, _ fallback: Double) -> Double {
    let value = (options[key] as? NSNumber)?.doubleValue ?? fallback
    return value.isFinite ? value : fallback
  }
  private func text(_ options: [String: Any], _ key: String) -> String? { (options[key] as? String).flatMap { $0.isEmpty ? nil : $0 } }
  private func time(_ ms: Double) -> CMTime { CMTime(value: CMTimeValue(ms.rounded()), timescale: 1000) }

  private func frameSize(_ options: [String: Any]) -> CGSize {
    let edge: Double = ["4k": 3840, "720": 1280][options["quality"] as? String ?? ""] ?? 1920
    let ratio: Double = ["1:1": 1, "16:9": 16.0 / 9, "3:4": 0.75, "4:3": 4.0 / 3][options["aspect"] as? String ?? ""] ?? 9.0 / 16
    return CGSize(width: ratio >= 1 ? edge : (edge * ratio / 2).rounded() * 2, height: ratio >= 1 ? (edge / ratio / 2).rounded() * 2 : edge)
  }

  /// Two recordings side by side in one frame. The shorter one decides how long the piece is.
  func pair(_ options: [String: Any]) throws -> [String: Any] {
    let assets = try ["first", "second"].map { AVURLAsset(url: try files.privateFile(text(options, $0) ?? "")) }, size = frameSize(options), sound = text(options, "sound") ?? "both"
    let pictures = try assets.map { asset -> AVAssetTrack in
      guard let track = asset.tracks(withMediaType: .video).first else { throw RetroError("В куске нет изображения") }
      return track
    }
    let length = min(pictures[0].timeRange.duration, pictures[1].timeRange.duration)
    guard length.seconds > 0.03 else { throw RetroError("Запись слишком короткая") }
    let composition = AVMutableComposition(), mix = AVMutableAudioMix()
    var tracks: [(id: CMPersistentTrackID, transform: CGAffineTransform)] = []
    for (i, picture) in pictures.enumerated() {
      guard let video = composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else { throw RetroError("Не удалось создать дорожку") }
      try video.insertTimeRange(CMTimeRange(start: picture.timeRange.start, duration: length), of: picture, at: .zero)
      tracks.append((video.trackID, picture.preferredTransform))
      if sound == (i == 0 ? "second" : "first") { continue }
      if let heard = assets[i].tracks(withMediaType: .audio).first, let track = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) {
        try track.insertTimeRange(CMTimeRange(start: heard.timeRange.start, duration: min(heard.timeRange.duration, length)), of: heard, at: .zero)
        let level = AVMutableAudioMixInputParameters(track: track)
        level.setVolume(sound == "both" ? 0.8 : 1, at: .zero)
        mix.inputParameters.append(level)
      }
    }
    let plan = AVMutableVideoComposition()
    plan.customVideoCompositorClass = PairCompositor.self
    plan.instructions = [PairInstruction(range: CMTimeRange(start: .zero, duration: composition.duration), tracks: tracks, layout: text(options, "layout") ?? "pip", corner: Int(number(options, "corner", 1)), painter: PairPainter(size: size))]
    plan.frameDuration = CMTime(value: 1, timescale: 30)
    plan.renderSize = size
    let target = try files.folder("chunks").appendingPathComponent(UUID().uuidString + ".mp4"), temporary = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".mp4")
    defer { try? FileManager.default.removeItem(at: temporary); written = nil }
    try develop(composition, plan: plan, size: size, mix: mix, to: temporary)
    try FileManager.default.moveItem(at: temporary, to: target)
    return try files.inspect(target)
  }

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
    let size = frameSize(options)
    let renderer = try FilmRenderer(source: text(options, "metalShader") ?? FilmShaderSource.metal)
    let depth = min(1, max(0, number(options, "depth", 0)))
    let portrait = depth > 0 ? try Portrait(renderer: renderer, size: size, strength: depth) : nil
    let look = FilmLook(options["uniforms"] as? [String: Any] ?? [:])
    let ticks = options["ticks"] as? [String: Any]
    let overlay = try text(options, "overlayUri").map { try RunningTitle(picture: files.privateFile($0), atlas: ticks.flatMap { text($0, "atlasUri") }.map { try files.privateFile($0) }, ticks: ticks) }
    let temporary = target.deletingPathExtension().appendingPathExtension("tmp.mp4")
    try? FileManager.default.removeItem(at: temporary)
    defer { try? FileManager.default.removeItem(at: temporary); session = nil; written = nil }
    let fps = min(60, max(8, number(options, "fps", 30)))
    if options["kind"] as? String == "image" {
      try still(source, seconds: min(60, max(0.04, number(options, "durationMs", 2000) / 1000)), size: size, fps: fps, look: look, overlay: overlay, renderer: renderer, portrait: portrait, to: temporary)
    } else {
      try clip(source, options, size: size, fps: fps, look: look, overlay: overlay, renderer: renderer, portrait: portrait, to: temporary)
    }
    try FileManager.default.moveItem(at: temporary, to: target)
    return try files.inspect(target)
  }

  private func clip(_ source: URL, _ options: [String: Any], size: CGSize, fps: Double, look: FilmLook, overlay: RunningTitle?, renderer: FilmRenderer, portrait: Portrait?, to target: URL) throws {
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
    plan.instructions = [FilmInstruction(range: CMTimeRange(start: .zero, duration: composition.duration), track: video.trackID, transform: picture.preferredTransform, look: look, fps: fps, speed: speed, overlay: overlay, renderer: renderer, portrait: portrait)]
    plan.frameDuration = CMTime(value: 1, timescale: 30)
    plan.renderSize = size
    plan.colorPrimaries = AVVideoColorPrimaries_ITU_R_709_2
    plan.colorTransferFunction = AVVideoTransferFunction_ITU_R_709_2
    plan.colorYCbCrMatrix = AVVideoYCbCrMatrix_ITU_R_709_2
    try develop(composition, plan: plan, size: size, to: target)
  }

  /// One recipe for clips and for photos: only equal pieces can be glued without encoding again.
  private func pictureSettings(_ size: CGSize) -> [String: Any] {
    let edge = max(size.width, size.height)
    return [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: Int(size.width), AVVideoHeightKey: Int(size.height),
      AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: edge >= 3840 ? 45_000_000 : edge <= 1280 ? 10_000_000 : 20_000_000, AVVideoProfileLevelKey: edge >= 3840 ? AVVideoProfileLevelH264HighAutoLevel : AVVideoProfileLevelH264High41,
        AVVideoExpectedSourceFrameRateKey: 30, AVVideoMaxKeyFrameIntervalKey: 30],
      AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2]]
  }
  /// Decoder, film engine and encoder work side by side; sound goes along.
  private func develop(_ composition: AVComposition, plan: AVVideoComposition, size: CGSize, mix: AVAudioMix? = nil, to target: URL) throws {
    if stopped { throw RetroError("Сборка остановлена. Все куски на месте.") }
    let reader = try AVAssetReader(asset: composition), writer = try AVAssetWriter(outputURL: target, fileType: .mp4)
    self.reader = reader
    defer { self.reader = nil }
    let frames = AVAssetReaderVideoCompositionOutput(videoTracks: composition.tracks(withMediaType: .video), videoSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
    frames.videoComposition = plan
    frames.alwaysCopiesSampleData = false
    let picture = AVAssetWriterInput(mediaType: .video, outputSettings: pictureSettings(size))
    guard reader.canAdd(frames), writer.canAdd(picture) else { throw RetroError("Кодек недоступен") }
    reader.add(frames); writer.add(picture)
    var pairs: [(AVAssetReaderOutput, AVAssetWriterInput)] = [(frames, picture)]
    let tracks = composition.tracks(withMediaType: .audio)
    if !tracks.isEmpty {
      let heard = AVAssetReaderAudioMixOutput(audioTracks: tracks, audioSettings: AudioTools.format)
      heard.audioMix = mix
      let sound = AVAssetWriterInput(mediaType: .audio, outputSettings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48000, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 192_000])
      if reader.canAdd(heard), writer.canAdd(sound) { reader.add(heard); writer.add(sound); pairs.append((heard, sound)) }
    }
    for (_, input) in pairs { input.expectsMediaDataInRealTime = false }
    guard writer.startWriting(), reader.startReading() else { throw writer.error ?? reader.error ?? RetroError("Кодек недоступен") }
    writer.startSession(atSourceTime: .zero)
    let length = max(0.01, composition.duration.seconds), group = DispatchGroup()
    for (output, input) in pairs {
      group.enter()
      var done = false
      input.requestMediaDataWhenReady(on: DispatchQueue(label: "yai.retro.develop.\(input.mediaType.rawValue)")) {
        while !done, input.isReadyForMoreMediaData {
          let more: Bool = autoreleasepool {
            guard !self.stopped, let sample = output.copyNextSampleBuffer(), input.append(sample) else { return false }
            if input === picture { self.written = min(1, CMSampleBufferGetPresentationTimeStamp(sample).seconds / length) }
            return true
          }
          if !more { done = true; input.markAsFinished(); group.leave() }
        }
      }
    }
    group.wait()
    if stopped { reader.cancelReading(); writer.cancelWriting(); throw RetroError("Сборка остановлена. Все куски на месте.") }
    guard reader.status != .failed, writer.status == .writing else { let error = reader.error ?? writer.error; writer.cancelWriting(); throw error ?? RetroError("Не удалось проявить клип") }
    let gate = DispatchSemaphore(value: 0)
    writer.finishWriting { gate.signal() }
    gate.wait()
    guard writer.status == .completed else { throw writer.error ?? RetroError("Не удалось проявить клип") }
  }

  /// A photo becomes moving film: grain, weave and camera move are drawn for every frame.
  private func still(_ source: URL, seconds: Double, size: CGSize, fps: Double, look: FilmLook, overlay: RunningTitle?, renderer: FilmRenderer, portrait: Portrait?, to target: URL) throws {
    guard var image = CIImage(contentsOf: source, options: [.colorSpace: NSNull()]) else { throw RetroError("Не удалось прочитать фото") }
    let scale = max(size.width / image.extent.width, size.height / image.extent.height)
    image = image.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
    image = image.transformed(by: CGAffineTransform(translationX: (size.width - image.extent.width) / 2 - image.extent.minX, y: (size.height - image.extent.height) / 2 - image.extent.minY))
    if let portrait = portrait { image = try portrait.develop(image.cropped(to: CGRect(origin: .zero, size: size))) }
    if let overlay = overlay?.image(at: 0) { image = overlay.transformed(by: CGAffineTransform(scaleX: size.width / overlay.extent.width, y: size.height / overlay.extent.height)).composited(over: image) }
    image = image.cropped(to: CGRect(origin: .zero, size: size))
    let writer = try AVAssetWriter(outputURL: target, fileType: .mp4)
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: pictureSettings(size))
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

  /// Codec header of a clip. Players of other companies stumble when it changes in the middle of a file.
  private func header(_ track: AVAssetTrack) -> String {
    let one = (track.formatDescriptions as? [CMFormatDescription] ?? []).map { d -> String in
      let size = CMVideoFormatDescriptionGetDimensions(d), atoms = CMFormatDescriptionGetExtension(d, extensionKey: kCMFormatDescriptionExtension_SampleDescriptionExtensionAtoms) as? [String: Any]
      let codec = (atoms?["avcC"] ?? atoms?["hvcC"]) as? Data
      return "\(CMFormatDescriptionGetMediaSubType(d)) \(size.width)x\(size.height) \(codec?.base64EncodedString() ?? "")"
    }
    let t = track.preferredTransform
    return one.joined(separator: ";") + " \([t.a, t.b, t.c, t.d].map { Int($0.rounded()) })"
  }
  func join(_ options: [String: Any]) throws -> [String: Any] {
    let parts = try (options["parts"] as? [String] ?? []).map { AVURLAsset(url: try files.privateFile($0)) }
    guard !parts.isEmpty else { throw RetroError("Нет кусков") }
    let pictures = try parts.map { part -> AVAssetTrack in
      guard let track = part.tracks(withMediaType: .video).first else { throw RetroError("В куске нет изображения") }
      return track
    }
    let same = Set(pictures.map(header)).count == 1
    if !same, options["onlyGlue"] as? Bool ?? false { throw RetroError("Клипы записаны по-разному") }
    let film = AVMutableComposition(), heard = AVMutableComposition()
    guard let video = film.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else { throw RetroError("Не удалось создать дорожку") }
    // Recordings lie on their side and carry a note how to turn them; the film needs the same note.
    video.preferredTransform = pictures[0].preferredTransform
    var sound: AVMutableCompositionTrack?
    var cursor = CMTime.zero
    let own = Float(min(1, max(0, number(options, "volume", 1))))
    for (part, picture) in zip(parts, pictures) {
      try video.insertTimeRange(picture.timeRange, of: picture, at: cursor)
      if own > 0, let track = part.tracks(withMediaType: .audio).first {
        if sound == nil { sound = heard.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) }
        try sound?.insertTimeRange(CMTimeRange(start: track.timeRange.start, duration: min(track.timeRange.duration, picture.timeRange.duration)), of: track, at: cursor)
      }
      cursor = cursor + picture.timeRange.duration
    }
    let mix = AVMutableAudioMix()
    func level(_ track: AVMutableCompositionTrack, _ volume: Float) -> AVMutableAudioMixInputParameters {
      let made = AVMutableAudioMixInputParameters(track: track)
      made.setVolume(volume, at: .zero)
      mix.inputParameters.append(made)
      return made
    }
    if let sound = sound { _ = level(sound, own) }
    let music = try text(options, "musicUri").map { AVURLAsset(url: try files.privateFile($0)) }
    if let tune = music?.tracks(withMediaType: .audio).first, tune.timeRange.duration.seconds > 0.2, let track = heard.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) {
      var at = CMTime.zero
      while at < cursor {
        try track.insertTimeRange(CMTimeRange(start: tune.timeRange.start, duration: min(tune.timeRange.duration, cursor - at)), of: tune, at: at)
        at = at + tune.timeRange.duration
      }
      let volume = Float(min(1, max(0, number(options, "musicVolume", 0.7)))), tail = min(cursor, CMTime(value: 18, timescale: 10))
      level(track, volume).setVolumeRamp(fromStartVolume: volume, toEndVolume: 0, timeRange: CMTimeRange(start: cursor - tail, duration: tail))
    }
    let voice = try text(options, "voiceUri").map { AVURLAsset(url: try files.privateFile($0)) }
    if let words = voice?.tracks(withMediaType: .audio).first, let track = heard.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) {
      try track.insertTimeRange(CMTimeRange(start: words.timeRange.start, duration: min(words.timeRange.duration, cursor)), of: words, at: .zero)
      _ = level(track, Float(min(1, max(0, number(options, "voiceVolume", 1)))))
    }
    defer { session = nil }
    // Only the sound is mixed anew; the picture is never encoded twice.
    let mixed = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".m4a")
    defer { try? FileManager.default.removeItem(at: mixed) }
    var songs: AVAsset = heard
    if !heard.tracks.isEmpty, music != nil || voice != nil || own < 1 || !same {
      try export(heard, preset: AVAssetExportPresetAppleM4A, type: .m4a, to: mixed) { $0.audioMix = mix }
      songs = AVURLAsset(url: mixed)
    }
    if let track = songs.tracks(withMediaType: .audio).first, let target = film.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) {
      let length = min(track.timeRange.duration, cursor)
      try target.insertTimeRange(CMTimeRange(start: track.timeRange.start, duration: length), of: track, at: .zero)
    }
    let hidden = options["private"] as? Bool ?? false
    let name = hidden ? "film_\(UUID().uuidString).mp4" : "YAi_Retro_\(Int(Date().timeIntervalSince1970 * 1000)).mp4"
    let target = try files.folder(hidden ? "parts" : "films").appendingPathComponent(name)
    try export(film, preset: same ? AVAssetExportPresetPassthrough : AVAssetExportPresetHighestQuality, type: .mp4, to: target) { _ in }
    let info = try files.inspect(target)
    if !hidden { try files.addToPhotos(target) { $0.addResource(with: .video, fileURL: target, options: nil) } }
    return ["success": true, "outputUri": target.absoluteString, "durationMs": info["durationMs"] ?? 0, "width": info["width"] ?? 0, "height": info["height"] ?? 0,
            "hasAudio": info["hasAudio"] ?? false, "fileSizeBytes": info["sizeBytes"] ?? 0, "glued": same]
  }

  private func export(_ asset: AVAsset, preset: String, type: AVFileType, to target: URL, setup: (AVAssetExportSession) -> Void) throws {
    if stopped { throw RetroError("Сборка остановлена. Все куски на месте.") }
    guard let job = AVAssetExportSession(asset: asset, presetName: preset) else { throw RetroError("Кодек недоступен") }
    job.outputURL = target
    job.outputFileType = type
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

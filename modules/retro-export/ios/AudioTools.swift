import AVFoundation

/// Sound of an old recorder. Mirrors CharacterAudioProcessor on Android.
enum AudioTools {
  static let format: [String: Any] = [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 48000, AVNumberOfChannelsKey: 2,
    AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false]

  static func read(_ asset: AVAsset, limit: Double? = nil, each: ([Int16]) throws -> Void) throws -> Bool {
    guard let track = asset.tracks(withMediaType: .audio).first else { return false }
    let reader = try AVAssetReader(asset: asset)
    if let limit = limit { reader.timeRange = CMTimeRange(start: .zero, duration: CMTime(seconds: limit, preferredTimescale: 600)) }
    let output = AVAssetReaderTrackOutput(track: track, outputSettings: format)
    reader.add(output)
    guard reader.startReading() else { throw reader.error ?? RetroError("Не удалось прочитать звук") }
    while let buffer = output.copyNextSampleBuffer(), let block = CMSampleBufferGetDataBuffer(buffer) {
      let length = CMBlockBufferGetDataLength(block)
      var samples = [Int16](repeating: 0, count: length / 2)
      samples.withUnsafeMutableBytes { _ = CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: length, destination: $0.baseAddress!) }
      try each(samples)
    }
    if reader.status == .failed { throw reader.error ?? RetroError("Не удалось прочитать звук") }
    return true
  }

  static func analyze(_ file: URL) throws -> [String: Any] {
    var square = 0.0, peak = 0.0, count = 0
    let has = try read(AVURLAsset(url: file), limit: 3) { samples in
      for s in samples { let v = Double(s) / 32768; square += v * v; peak = max(peak, abs(v)); count += 1 }
    }
    let rms = count > 0 ? sqrt(square / Double(count)) : 0
    return ["hasAudio": has, "rmsDb": rms > 0 ? max(-120, 20 * log10(rms)) : -120, "peakDb": peak > 0 ? max(-120, 20 * log10(peak)) : -120,
            "sampleRate": 48000, "channels": 2, "secondsAnalyzed": Double(count) / 96000]
  }

  static func character(_ asset: AVAsset, sound: [String: Any], fps: Float) throws -> URL? {
    func number(_ key: String, _ fallback: Float) -> Float { min(1, max(0, (sound[key] as? NSNumber)?.floatValue ?? fallback)) }
    let low = max(0.02, number("lowpass", 0.3)), high = number("highpass", 0)
    let hiss = number("hiss", 0) * 32767, motor = number("motor", 0) * 32767
    let target = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".caf")
    var lowState: [Float] = [0, 0], slow: [Float] = [0, 0], frame: Float = 0, noise: Float = 0
    var seed: UInt32 = 22222
    func random() -> Float { seed = seed &* 1103515245 &+ 12345; return Float((seed >> 16) & 0x7fff) / 16383.5 - 1 }
    let file = try AVAudioFile(forWriting: target, settings: format, commonFormat: .pcmFormatInt16, interleaved: true)
    let has = try read(asset) { samples in
      let frames = samples.count / 2
      guard frames > 0, let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(frames)),
            let data = buffer.int16ChannelData?[0] else { return }
      buffer.frameLength = AVAudioFrameCount(frames)
      for i in 0..<frames {
        var bed: Float = hiss > 0 ? random() * hiss : 0
        if motor > 0 {
          frame += fps / 48000
          let phase = frame - floor(frame)
          noise += 0.12 * (random() - noise)
          bed += motor * (noise * exp(-phase * 14) * 2.4 + 0.35 * sin(phase * 6 * Float.pi))
        }
        for c in 0..<2 {
          let sample = Float(samples[i * 2 + c])
          slow[c] += high * (sample - slow[c])
          lowState[c] += low * (sample - slow[c] - lowState[c])
          data[i * 2 + c] = Int16(max(-32000, min(32000, lowState[c] + bed)))
        }
      }
      try file.write(from: buffer)
    }
    return has ? target : nil
  }
}

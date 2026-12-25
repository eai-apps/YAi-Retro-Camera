import AVFoundation

/// One recording of both cameras: finished frames and the microphone go into one file. Used on one queue only.
final class DuoTape {
  let url: URL
  private let writer: AVAssetWriter, picture: AVAssetWriterInput, adaptor: AVAssetWriterInputPixelBufferAdaptor, sound: AVAssetWriterInput?
  private var began: CMTime?, last = CMTime.invalid
  private var result: Result<String, Error>?, waiting: [(Result<String, Error>) -> Void] = [], ending = false

  init(url: URL, size: CGSize, sound withSound: Bool) throws {
    self.url = url
    writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
    picture = AVAssetWriterInput(mediaType: .video, outputSettings: [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: Int(size.width), AVVideoHeightKey: Int(size.height),
      AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 16_000_000, AVVideoProfileLevelKey: AVVideoProfileLevelH264High41, AVVideoExpectedSourceFrameRateKey: 30, AVVideoMaxKeyFrameIntervalKey: 30, AVVideoAllowFrameReorderingKey: false],
      AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2]])
    picture.expectsMediaDataInRealTime = true
    adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: picture, sourcePixelBufferAttributes: nil)
    sound = withSound ? AVAssetWriterInput(mediaType: .audio, outputSettings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48000, AVNumberOfChannelsKey: 1, AVEncoderBitRateKey: 128_000]) : nil
    sound?.expectsMediaDataInRealTime = true
    guard writer.canAdd(picture) else { throw RetroError("Кодек недоступен") }
    writer.add(picture)
    if let sound = sound, writer.canAdd(sound) { writer.add(sound) }
    guard writer.startWriting() else { throw writer.error ?? RetroError("Кодек недоступен") }
  }
  func add(_ frame: CVPixelBuffer, at time: CMTime) {
    guard !ending, writer.status == .writing, !last.isValid || time > last else { return }
    if began == nil { began = time; writer.startSession(atSourceTime: time) }
    if picture.isReadyForMoreMediaData, adaptor.append(frame, withPresentationTime: time) { last = time }
  }
  func add(_ sample: CMSampleBuffer) {
    guard !ending, let began = began, let sound = sound, sound.isReadyForMoreMediaData, writer.status == .writing, CMSampleBufferGetPresentationTimeStamp(sample) >= began else { return }
    sound.append(sample)
  }
  /// May be asked twice: by the button and by a viewfinder that closes. Both get the same file.
  func finish(on queue: DispatchQueue, _ done: @escaping (Result<String, Error>) -> Void) {
    if let result = result { done(result); return }
    waiting.append(done)
    if ending { return }
    ending = true
    let tell = { (answer: Result<String, Error>) in self.result = answer; let all = self.waiting; self.waiting = []; all.forEach { $0(answer) } }
    guard last.isValid, writer.status == .writing else {
      let error = writer.error ?? RetroError("Запись слишком короткая")
      writer.cancelWriting(); try? FileManager.default.removeItem(at: url); tell(.failure(error)); return
    }
    picture.markAsFinished(); sound?.markAsFinished()
    writer.endSession(atSourceTime: last + CMTime(value: 1, timescale: 30))
    writer.finishWriting { queue.async {
      if self.writer.status == .completed { tell(.success(self.url.path)) } else { try? FileManager.default.removeItem(at: self.url); tell(.failure(self.writer.error ?? RetroError("Запись не закончилась"))) }
    } }
  }
}

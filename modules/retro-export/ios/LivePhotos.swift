import AVFoundation
import ImageIO
import Photos
import UniformTypeIdentifiers

/// Apple Live Photo: a JPEG and a MOV that carry the same identifier.
final class LivePhotos {
  private let files: MediaFiles
  init(files: MediaFiles) { self.files = files }

  func write(jpeg: String, video: String) throws -> [String: Any] {
    let id = UUID().uuidString, folder = FileManager.default.temporaryDirectory
    let picture = folder.appendingPathComponent(id + ".jpg"), movie = folder.appendingPathComponent(id + ".mov")
    defer { try? FileManager.default.removeItem(at: picture); try? FileManager.default.removeItem(at: movie) }
    guard let source = CGImageSourceCreateWithURL(try files.privateFile(jpeg) as CFURL, nil),
          let target = CGImageDestinationCreateWithURL(picture as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else { throw RetroError("Не удалось прочитать снимок") }
    var properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [String: Any] ?? [:]
    properties[kCGImagePropertyMakerAppleDictionary as String] = ["17": id]
    CGImageDestinationAddImageFromSource(target, source, 0, properties as CFDictionary)
    guard CGImageDestinationFinalize(target) else { throw RetroError("Не удалось подписать снимок") }
    try tag(AVURLAsset(url: files.privateFile(video)), id: id, to: movie)
    try files.addToPhotos {
      let request = PHAssetCreationRequest.forAsset()
      request.addResource(with: .photo, fileURL: picture, options: nil)
      request.addResource(with: .pairedVideo, fileURL: movie, options: nil)
    }
    // The gallery owns the living photo; the app keeps the still for its own list.
    let copy = try files.folder("films").appendingPathComponent("YAi_Retro_\(Int(Date().timeIntervalSince1970 * 1000)).jpg")
    try FileManager.default.copyItem(at: picture, to: copy)
    return ["uri": copy.absoluteString, "sizeBytes": files.size(copy) + files.size(movie)]
  }

  /// Copies the samples untouched and adds the identifier and the moment of the still.
  private func tag(_ asset: AVURLAsset, id: String, to target: URL) throws {
    let reader = try AVAssetReader(asset: asset), writer = try AVAssetWriter(outputURL: target, fileType: .mov)
    func item(_ key: String, _ value: NSCopying & NSObjectProtocol, _ type: String) -> AVMutableMetadataItem {
      let made = AVMutableMetadataItem()
      made.keySpace = .quickTimeMetadata
      made.key = key as NSString
      made.value = value
      made.dataType = type
      return made
    }
    writer.metadata = [item("com.apple.quicktime.content.identifier", id as NSString, kCMMetadataBaseDataType_UTF8 as String)]
    var pairs: [(AVAssetReaderTrackOutput, AVAssetWriterInput)] = []
    for track in asset.tracks where track.mediaType == .video || track.mediaType == .audio {
      let output = AVAssetReaderTrackOutput(track: track, outputSettings: nil)
      let input = AVAssetWriterInput(mediaType: track.mediaType, outputSettings: nil, sourceFormatHint: (track.formatDescriptions.first).map { $0 as! CMFormatDescription })
      input.transform = track.preferredTransform
      guard reader.canAdd(output), writer.canAdd(input) else { continue }
      reader.add(output); writer.add(input); pairs.append((output, input))
    }
    let key = "mdta/com.apple.quicktime.still-image-time"
    var description: CMFormatDescription?
    CMMetadataFormatDescriptionCreateWithMetadataSpecifications(allocator: nil, metadataType: kCMMetadataFormatType_Boxed, metadataSpecifications: [[
      kCMMetadataFormatDescriptionMetadataSpecificationKey_Identifier as String: key,
      kCMMetadataFormatDescriptionMetadataSpecificationKey_DataType as String: kCMMetadataBaseDataType_SInt8 as String]] as CFArray, formatDescriptionOut: &description)
    let moment = AVAssetWriterInput(mediaType: .metadata, outputSettings: nil, sourceFormatHint: description)
    let adaptor = AVAssetWriterInputMetadataAdaptor(assetWriterInput: moment)
    writer.add(moment)
    guard writer.startWriting(), reader.startReading() else { throw writer.error ?? reader.error ?? RetroError("Не удалось собрать живое фото") }
    writer.startSession(atSourceTime: .zero)
    let middle = CMTimeMultiplyByFloat64(asset.duration, multiplier: 0.5)
    adaptor.append(AVTimedMetadataGroup(items: [item("com.apple.quicktime.still-image-time", 0 as NSNumber, kCMMetadataBaseDataType_SInt8 as String)], timeRange: CMTimeRange(start: middle, duration: CMTime(value: 1, timescale: 100))))
    moment.markAsFinished()
    let group = DispatchGroup()
    for (output, input) in pairs {
      group.enter()
      var done = false
      input.requestMediaDataWhenReady(on: DispatchQueue(label: "yai.retro.live.\(input.mediaType.rawValue)")) {
        while input.isReadyForMoreMediaData && !done {
          if let sample = output.copyNextSampleBuffer(), input.append(sample) { continue }
          done = true
          input.markAsFinished()
          group.leave()
        }
      }
    }
    group.wait()
    let gate = DispatchSemaphore(value: 0)
    writer.finishWriting { gate.signal() }
    gate.wait()
    guard writer.status == .completed, reader.status != .failed else { throw writer.error ?? reader.error ?? RetroError("Не удалось собрать живое фото") }
  }
}

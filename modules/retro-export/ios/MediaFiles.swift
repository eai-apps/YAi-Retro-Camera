import AVFoundation
import ImageIO
import Photos
import UIKit

/// Private drafts live in Application Support; finished work goes to Photos.
final class MediaFiles {
  let root: URL
  init() throws {
    let base = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    root = base.appendingPathComponent("retro_sessions", isDirectory: true)
    try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
  }
  func folder(_ name: String) throws -> URL {
    let url = root.appendingPathComponent(name, isDirectory: true)
    try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
    return url
  }
  /// iOS moves the app container on every update, so only the part after our folder is trusted.
  func privateFile(_ uri: String, mustExist: Bool = true) throws -> URL {
    let path = URL(string: uri)?.path ?? uri
    guard let range = path.range(of: "/retro_sessions/", options: .backwards) else { throw RetroError("Ожидался файл приложения") }
    let relative = String(path[range.upperBound...])
    let parts = relative.split(separator: "/")
    guard parts.count == 2, ["chunks", "photos", "prints", "overlays", "films", "parts", "music"].contains(String(parts[0])), parts[1] != "..", parts[1] != "." else {
      throw RetroError("Исходник не найден")
    }
    let file = root.appendingPathComponent(relative)
    if mustExist && !FileManager.default.fileExists(atPath: file.path) { throw RetroError("Исходник не найден") }
    return file
  }
  func relocate(_ json: String) -> String {
    guard let regex = try? NSRegularExpression(pattern: "file:[^\"]*?/retro_sessions/") else { return json }
    let fresh = NSRegularExpression.escapedTemplate(for: root.absoluteString.hasSuffix("/") ? root.absoluteString : root.absoluteString + "/")
    return regex.stringByReplacingMatches(in: json.replacingOccurrences(of: "\\/", with: "/"), range: NSRange(location: 0, length: (json.replacingOccurrences(of: "\\/", with: "/") as NSString).length), withTemplate: fresh)
  }
  func size(_ url: URL) -> Int { (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0 }

  func commit(_ uri: String, kind: String) throws -> [String: Any] {
    let source = uri.hasPrefix("file:") ? (URL(string: uri) ?? URL(fileURLWithPath: uri)) : URL(fileURLWithPath: uri)
    guard FileManager.default.fileExists(atPath: source.path) else { throw RetroError("Не удалось открыть выбранный файл") }
    if kind == "audio" { return try importAudio(source) }
    if kind == "video" {
      let target = try folder("chunks").appendingPathComponent(UUID().uuidString + "." + (source.pathExtension.isEmpty ? "mp4" : source.pathExtension.lowercased()))
      try FileManager.default.copyItem(at: source, to: target)
      do {
        let info = try inspect(target)
        try? FileManager.default.removeItem(at: source)
        return info
      } catch { try? FileManager.default.removeItem(at: target); throw error }
    }
    guard let image = CGImageSourceCreateWithURL(source as CFURL, nil),
          let upright = CGImageSourceCreateThumbnailAtIndex(image, 0, [
            kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 4096] as CFDictionary) else { throw RetroError("Не удалось прочитать фото") }
    let target = try folder("photos").appendingPathComponent(UUID().uuidString + ".jpg")
    guard let data = UIImage(cgImage: plainColour(upright)).jpegData(compressionQuality: 0.97) else { throw RetroError("Не удалось сохранить фото") }
    try data.write(to: target, options: .atomic)
    try? FileManager.default.removeItem(at: source)
    return ["uri": target.absoluteString, "width": upright.width, "height": upright.height, "sizeBytes": data.count]
  }

  /// iPhone photos use Display P3. The film engine counts in sRGB, so the colours are translated once, here.
  private func plainColour(_ image: CGImage) -> CGImage {
    guard let space = CGColorSpace(name: CGColorSpace.sRGB), image.colorSpace?.name != CGColorSpace.sRGB,
          let sheet = CGContext(data: nil, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return image }
    sheet.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
    return sheet.makeImage() ?? image
  }
  private func importAudio(_ source: URL) throws -> [String: Any] {
    let target = try folder("music").appendingPathComponent(source.deletingPathExtension().lastPathComponent.filter { $0.isLetter || $0.isNumber } + "_\(size(source)).m4a")
    if !FileManager.default.fileExists(atPath: target.path) { try FileManager.default.copyItem(at: source, to: target) }
    let length = AVURLAsset(url: target).duration.seconds
    guard length > 0.2 else { try? FileManager.default.removeItem(at: target); throw RetroError("Этот файл не похож на музыку") }
    return ["uri": target.absoluteString, "durationMs": Int(length * 1000), "sizeBytes": size(target)]
  }
  func duplicate(_ uri: String, kind: String) throws -> [String: Any] {
    let source = try privateFile(uri), target = try folder(kind == "video" ? "chunks" : "photos").appendingPathComponent(UUID().uuidString + "." + source.pathExtension)
    try FileManager.default.copyItem(at: source, to: target)
    return try inspectAny(target)
  }
  func inspectAny(_ file: URL) throws -> [String: Any] {
    guard ["jpg", "png"].contains(file.pathExtension.lowercased()) else { return try inspect(file) }
    guard let image = CGImageSourceCreateWithURL(file as CFURL, nil), let info = CGImageSourceCopyPropertiesAtIndex(image, 0, nil) as? [CFString: Any],
          let width = info[kCGImagePropertyPixelWidth] as? Int, let height = info[kCGImagePropertyPixelHeight] as? Int else { throw RetroError("Снимок повреждён") }
    return ["uri": file.absoluteString, "durationMs": 0, "sizeBytes": size(file), "width": width, "height": height]
  }
  func trimParts(_ limit: Double) throws {
    let keys: Set<URLResourceKey> = [.contentModificationDateKey, .fileSizeKey]
    let all = try FileManager.default.contentsOfDirectory(at: folder("parts"), includingPropertiesForKeys: Array(keys)).map { ($0, try? $0.resourceValues(forKeys: keys)) }
      .sorted { ($0.1?.contentModificationDate ?? .distantPast) > ($1.1?.contentModificationDate ?? .distantPast) }
    var sum = 0.0
    for (url, info) in all { sum += Double(info?.fileSize ?? 0); if sum > limit { try? FileManager.default.removeItem(at: url) } }
  }
  func frames(_ uri: String, _ times: [Double]) throws -> [[String: Any]] {
    let generator = AVAssetImageGenerator(asset: AVURLAsset(url: try privateFile(uri)))
    generator.appliesPreferredTrackTransform = true
    generator.requestedTimeToleranceBefore = CMTime(value: 1, timescale: 30)
    generator.requestedTimeToleranceAfter = CMTime(value: 1, timescale: 30)
    return try times.map { ms in
      let image = try generator.copyCGImage(at: CMTime(value: CMTimeValue(max(0, ms)), timescale: 1000), actualTime: nil)
      guard let data = UIImage(cgImage: image).jpegData(compressionQuality: 0.96) else { throw RetroError("Не удалось взять кадр") }
      let target = try folder("photos").appendingPathComponent(UUID().uuidString + ".jpg")
      try data.write(to: target, options: .atomic)
      return ["uri": target.absoluteString, "width": image.width, "height": image.height, "sizeBytes": data.count]
    }
  }

  func inspect(_ file: URL) throws -> [String: Any] {
    let asset = AVURLAsset(url: file)
    guard let track = asset.tracks(withMediaType: .video).first, asset.duration.seconds > 0 else { throw RetroError("Видео не завершено или повреждено") }
    let box = CGRect(origin: .zero, size: track.naturalSize).applying(track.preferredTransform)
    let thumb = file.deletingPathExtension().appendingPathExtension("jpg")
    if !FileManager.default.fileExists(atPath: thumb.path) {
      let generator = AVAssetImageGenerator(asset: asset)
      generator.appliesPreferredTrackTransform = true
      generator.maximumSize = CGSize(width: 480, height: 480)
      if let image = try? generator.copyCGImage(at: .zero, actualTime: nil) { try? UIImage(cgImage: image).jpegData(compressionQuality: 0.8)?.write(to: thumb) }
    }
    return ["uri": file.absoluteString, "durationMs": Int(asset.duration.seconds * 1000), "sizeBytes": size(file),
            "width": Int(abs(box.width).rounded()), "height": Int(abs(box.height).rounded()),
            "hasAudio": !asset.tracks(withMediaType: .audio).isEmpty,
            "thumbnailUri": FileManager.default.fileExists(atPath: thumb.path) ? thumb.absoluteString : ""]
  }
  func deleteSource(_ uri: String) throws {
    let file = try privateFile(uri, mustExist: false)
    if FileManager.default.fileExists(atPath: file.path) { try FileManager.default.removeItem(at: file) }
    try? FileManager.default.removeItem(at: file.deletingPathExtension().appendingPathExtension("jpg"))
  }
  func writeImage(_ base64: String, kind: String) throws -> [String: Any] {
    guard let data = Data(base64Encoded: base64, options: .ignoreUnknownCharacters), data.count > 100 else { throw RetroError("Пустое изображение") }
    if kind == "gallery" {
      let copy = try folder("films").appendingPathComponent("YAi_Retro_\(Int(Date().timeIntervalSince1970 * 1000)).jpg")
      try addToPhotos(copy) { $0.addResource(with: .photo, data: data, options: nil) }
      try data.write(to: copy, options: .atomic)
      return ["uri": copy.absoluteString, "sizeBytes": data.count]
    }
    let target = try folder(kind == "print" ? "prints" : "overlays").appendingPathComponent(UUID().uuidString + (kind == "print" ? ".jpg" : ".png"))
    try data.write(to: target, options: .atomic)
    return ["uri": target.absoluteString, "sizeBytes": data.count]
  }
  /// Remembers the number the gallery gave to this file: Instagram asks for it, and nothing has to be saved twice.
  func addToPhotos(_ file: URL, _ fill: @escaping (PHAssetCreationRequest) -> Void) throws {
    let gate = DispatchSemaphore(value: 0)
    var allowed = false
    PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in allowed = status == .authorized || status == .limited; gate.signal() }
    gate.wait()
    guard allowed else { throw RetroError("Разрешите сохранять в «Фото»: Настройки → YAi Retro Camera → Фото") }
    var number: String?
    try PHPhotoLibrary.shared().performChangesAndWait { let request = PHAssetCreationRequest.forAsset(); fill(request); number = request.placeholderForCreatedAsset?.localIdentifier }
    var all = galleryNumbers()
    all[file.lastPathComponent] = number
    try? JSONEncoder().encode(all).write(to: root.appendingPathComponent("gallery.json"), options: .atomic)
  }
  private func galleryNumbers() -> [String: String] { (try? JSONDecoder().decode([String: String].self, from: Data(contentsOf: root.appendingPathComponent("gallery.json")))) ?? [:] }
  func galleryNumber(_ file: URL) throws -> String {
    if let known = galleryNumbers()[file.lastPathComponent] { return known }
    try addToPhotos(file) { $0.addResource(with: ["jpg", "png"].contains(file.pathExtension.lowercased()) ? .photo : .video, fileURL: file, options: nil) }
    guard let made = galleryNumbers()[file.lastPathComponent] else { throw RetroError("Не удалось сохранить в галерею") }
    return made
  }
  func library() throws -> [[String: Any]] {
    let keys: [URLResourceKey] = [.creationDateKey, .fileSizeKey]
    return try FileManager.default.contentsOfDirectory(at: folder("films"), includingPropertiesForKeys: keys).compactMap { url in
      guard url.lastPathComponent.hasPrefix("YAi_Retro_") else { return nil }
      let date = (try? url.resourceValues(forKeys: Set(keys)).creationDate) ?? Date()
      return ["uri": url.absoluteString, "name": url.lastPathComponent, "type": url.pathExtension == "jpg" ? "photo" : "video",
              "createdAt": date.timeIntervalSince1970 * 1000, "sizeBytes": size(url)]
    }.sorted { ($0["createdAt"] as? Double ?? 0) > ($1["createdAt"] as? Double ?? 0) }
  }
}

// Runs inside the iPhone simulator ("simctl spawn"): films two short clips the way an iPhone does, then develops, glues and mixes them with the real code of the app.
import AVFoundation
import CoreImage
import Foundation
import UIKit

setvbuf(stdout, nil, _IONBF, 0)
func demand(_ truth: Bool, _ text: String) { if !truth { print("FAILED:", text); exit(1) } }
let files = try MediaFiles()
try? FileManager.default.removeItem(at: files.root)
try FileManager.default.createDirectory(at: files.root, withIntermediateDirectories: true)

/// A sensor lies on its side: the picture is stored turned and carries a note how to turn it back. Upright it is red above and blue below.
func film(_ name: String, _ width: Int, _ height: Int, seconds: Double) throws -> String {
  let url = try files.folder("chunks").appendingPathComponent(name + ".mp4")
  let writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
  let picture = AVAssetWriterInput(mediaType: .video, outputSettings: [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: width, AVVideoHeightKey: height])
  picture.transform = CGAffineTransform(rotationAngle: .pi / 2)
  let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: picture, sourcePixelBufferAttributes: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: width, kCVPixelBufferHeightKey as String: height])
  let sound = AVAssetWriterInput(mediaType: .audio, outputSettings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 1, AVEncoderBitRateKey: 96000])
  writer.add(picture); writer.add(sound)
  demand(writer.startWriting(), "writer \(String(describing: writer.error))")
  writer.startSession(atSourceTime: .zero)
  var format: CMAudioFormatDescription?
  var stream = AudioStreamBasicDescription(mSampleRate: 44100, mFormatID: kAudioFormatLinearPCM, mFormatFlags: kLinearPCMFormatFlagIsSignedInteger | kAudioFormatFlagIsPacked, mBytesPerPacket: 2, mFramesPerPacket: 1, mBytesPerFrame: 2, mChannelsPerFrame: 1, mBitsPerChannel: 16, mReserved: 0)
  CMAudioFormatDescriptionCreate(allocator: nil, asbd: &stream, layoutSize: 0, layout: nil, magicCookieSize: 0, magicCookie: nil, extensions: nil, formatDescriptionOut: &format)
  for frame in 0..<Int(seconds * 30) {
    var made: CVPixelBuffer?
    CVPixelBufferPoolCreatePixelBuffer(nil, adaptor.pixelBufferPool!, &made)
    let buffer = made!
    CVPixelBufferLockBaseAddress(buffer, [])
    let base = CVPixelBufferGetBaseAddress(buffer)!.assumingMemoryBound(to: UInt8.self), row = CVPixelBufferGetBytesPerRow(buffer)
    for y in 0..<height { for x in 0..<width {
      let p = base + y * row + x * 4, top = x < width / 2
      p[0] = top ? 30 : 200; p[1] = UInt8(frame % 40); p[2] = top ? 200 : 30; p[3] = 255
    } }
    CVPixelBufferUnlockBaseAddress(buffer, [])
    while !picture.isReadyForMoreMediaData { Thread.sleep(forTimeInterval: 0.003) }
    demand(adaptor.append(buffer, withPresentationTime: CMTime(value: CMTimeValue(frame), timescale: 30)), "frame")
    var samples = (0..<1470).map { Int16(9000 * sin(Double(frame * 1470 + $0) * 440 * 2 * .pi / 44100)) }
    var block: CMBlockBuffer?
    CMBlockBufferCreateWithMemoryBlock(allocator: nil, memoryBlock: nil, blockLength: 2940, blockAllocator: nil, customBlockSource: nil, offsetToData: 0, dataLength: 2940, flags: kCMBlockBufferAssureMemoryNowFlag, blockBufferOut: &block)
    CMBlockBufferReplaceDataBytes(with: &samples, blockBuffer: block!, offsetIntoDestination: 0, dataLength: 2940)
    var sample: CMSampleBuffer?
    CMAudioSampleBufferCreateReadyWithPacketDescriptions(allocator: nil, dataBuffer: block!, formatDescription: format!, sampleCount: 1470, presentationTimeStamp: CMTime(value: CMTimeValue(frame * 1470), timescale: 44100), packetDescriptions: nil, sampleBufferOut: &sample)
    while !sound.isReadyForMoreMediaData { Thread.sleep(forTimeInterval: 0.003) }
    demand(sound.append(sample!), "sound")
  }
  picture.markAsFinished(); sound.markAsFinished()
  let gate = DispatchSemaphore(value: 0)
  writer.finishWriting { gate.signal() }
  gate.wait()
  demand(writer.status == .completed, "clip \(String(describing: writer.error))")
  return url.absoluteString
}
/// Colour near the top and near the bottom of the upright picture.
func look(_ uri: String, at ms: Double) throws -> ([Int], [Int], String) {
  let still = try files.frames(uri, [ms])[0]
  let path = URL(string: still["uri"] as! String)!
  let image = CIImage(contentsOf: path)!, context = CIContext()
  func pixel(_ y: CGFloat) -> [Int] {
    var p = [UInt8](repeating: 0, count: 4)
    context.render(image, toBitmap: &p, rowBytes: 4, bounds: CGRect(x: image.extent.midX, y: image.extent.height * y, width: 1, height: 1), format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB))
    return p.prefix(3).map(Int.init)
  }
  return (pixel(0.8), pixel(0.2), still["uri"] as! String)
}
func number(_ info: [String: Any], _ key: String) -> Int { (info[key] as? NSNumber)?.intValue ?? -1 }
func upright(_ info: [String: Any], _ name: String, _ w: Int, _ h: Int, _ ms: Int) throws {
  let uri = (info["outputUri"] ?? info["uri"]) as! String, seen = try look(uri, at: 400)
  print(name, info["width"]!, info["height"]!, info["durationMs"]!, "sound", info["hasAudio"]!, "top", seen.0, "bottom", seen.1)
  demand(number(info, "width") == w && number(info, "height") == h, "\(name): size")
  demand(abs(number(info, "durationMs") - ms) < 130, "\(name): length, expected \(ms)")
  demand(seen.0[0] > 140 && seen.0[2] < 90 && seen.1[2] > 140 && seen.1[0] < 90, "\(name): must stand upright")
}
// The tune plays while the microphone stays open, music of other apps goes on, and a pause keeps the place.
do {
  let tune = URL(fileURLWithPath: CommandLine.arguments[1]).appendingPathComponent("assets/music/disco.m4a"), player = TunePlayer(), session = AVAudioSession.sharedInstance()
  // A film was watched before: the phone stands on "playback only".
  try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
  try player.play(tune, at: 3)
  Thread.sleep(forTimeInterval: 1)
  let first = player.place
  print("tune", first, session.category.rawValue, session.mode.rawValue, session.categoryOptions.rawValue)
  demand(session.category == .playAndRecord && session.mode == .videoRecording, "the microphone must stay open under the tune")
  demand(session.categoryOptions.contains([.mixWithOthers, .defaultToSpeaker]) && !session.categoryOptions.contains(.duckOthers), "other music must go on")
  demand(player.isPlaying && first > 3.4 && first < 5, "the tune must run from its place")
  player.pause()
  let held = player.place
  Thread.sleep(forTimeInterval: 0.6)
  demand(!player.isPlaying && abs(player.place - held) < 0.05, "a pause must hold the tune")
  try player.play(tune, at: held)
  Thread.sleep(forTimeInterval: 0.5)
  demand(player.isPlaying && player.place > held, "the tune must go on")
  player.close()
  print("tune plays, waits and goes on")
  print("eyes in the simulator", try EyeFinder.look(URL(fileURLWithPath: CommandLine.arguments[1]).appendingPathComponent("modules/retro-export/android/src/androidTest/assets/person.jpg")))
} catch { print("FAILED: tune", error.localizedDescription, error); exit(1) }
do {
  let one = try film("one", 1280, 720, seconds: 2), two = try film("two", 1280, 720, seconds: 1.5), small = try film("small", 640, 360, seconds: 1)
  try upright(files.inspect(files.privateFile(one)), "recording", 720, 1280, 2000)
  let silent: [String: Any] = ["volume": 1.0, "musicUri": "", "musicVolume": 0.7, "voiceUri": "", "voiceVolume": 1.0, "private": true]
  func join(_ parts: [String], _ more: [String: Any] = [:]) throws -> [String: Any] { try VideoExporter(files: files).join(silent.merging(["parts": parts]) { $1 }.merging(more) { $1 }) }
  let raw = try join([one, two], ["onlyGlue": true])
  try upright(raw, "raw film", 720, 1280, 3500)
  demand(raw["glued"] as! Bool && raw["hasAudio"] as! Bool, "raw film is glued with its sound")
  do { _ = try join([one, small], ["onlyGlue": true]); demand(false, "different clips must be refused") } catch let e as RetroError { print("refused:", e.localizedDescription) }
  func part(_ key: String, _ uri: String, _ kind: String, _ more: [String: Any] = [:]) throws -> [String: Any] {
    try VideoExporter(files: files).render(["key": key, "uri": uri, "kind": kind, "aspect": "9:16", "quality": "720", "fps": 30, "speed": 1, "durationMs": 1200, "trimStartMs": 0, "trimEndMs": 0, "audioMode": "live", "sound": [String: Any](), "uniforms": [String: Any](), "metalShader": "", "overlayUri": ""].merging(more) { $1 })
  }
  let began = Date()
  let clip = try part("aaaaaa1", one, "video")
  print("two seconds developed in", Date().timeIntervalSince(began))
  try upright(clip, "developed clip", 720, 1280, 2000)
  let old = try part("aaaaaa2", two, "video", ["audioMode": "vintage", "sound": ["lowpass": 0.3, "highpass": 0.1, "hiss": 0.05, "motor": 0.1], "fps": 18, "speed": 2, "uniforms": ["uGrain": 0.3, "uWeave": 0.3]])
  try upright(old, "old camera, twice as fast", 720, 1280, 750)
  // Cinema effect inside the whole road: nobody is in the picture, so it must come out as sharp as before.
  let cine = try part("aaaaaa4", one, "video", ["depth": 0.7, "fps": 24])
  try upright(cine, "cinema effect", 720, 1280, 2000)
  let photo = try look(one, at: 100).2
  try upright(part("aaaaaa5", photo, "image", ["depth": 1.0]), "cinema effect on a photo", 720, 1280, 1200)
  let still = try part("aaaaaa3", photo, "image")
  try upright(still, "photo as film", 720, 1280, 1200)
  let parts = [clip, old, still].map { $0["uri"] as! String }
  let film3 = try join(parts)
  try upright(film3, "film", 720, 1280, 3950)
  print("glued without encoding:", film3["glued"]!)
  demand(film3["glued"] as! Bool, "clips and photos must have equal headers")
  let song = files.root.appendingPathComponent("music")
  try FileManager.default.createDirectory(at: song, withIntermediateDirectories: true)
  try FileManager.default.copyItem(at: files.privateFile(one), to: song.appendingPathComponent("tune.m4a"))
  let tune = song.appendingPathComponent("tune.m4a").absoluteString
  let mixed = try join(parts, ["volume": 0.4, "musicUri": tune, "voiceUri": tune])
  try upright(mixed, "film with music and voice", 720, 1280, 3950)
  let loud = try AudioTools.analyze(files.privateFile(mixed["outputUri"] as! String))
  print("sound", loud)
  demand(mixed["hasAudio"] as! Bool && (loud["rmsDb"] as! Double) > -40, "music must be heard")
  let mute = try join(parts, ["volume": 0.0])
  demand(!(mute["hasAudio"] as! Bool), "a silent film has no sound")
  try upright(join([one, small]), "film of different clips", 720, 1280, 3000)
  // Two recordings in one frame; the second one is shorter and smaller, as after a turn to the other camera.
  func dot(_ uri: String, _ x: CGFloat, _ top: CGFloat, at ms: Double) throws -> [Int] {
    let image = CIImage(contentsOf: URL(string: try files.frames(uri, [ms])[0]["uri"] as! String)!)!
    var p = [UInt8](repeating: 0, count: 4)
    CIContext().render(image, toBitmap: &p, rowBytes: 4, bounds: CGRect(x: image.extent.width * x, y: image.extent.height * (1 - top), width: 1, height: 1), format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB))
    return p.prefix(3).map(Int.init)
  }
  func isRed(_ c: [Int]) -> Bool { c[0] > 140 && c[2] < 90 }
  func isBlue(_ c: [Int]) -> Bool { c[2] > 140 && c[0] < 90 }
  func pair(_ layout: String, _ corner: Int, _ sound: String = "both") throws -> String {
    let made = try VideoExporter(files: files).pair(["first": one, "second": small, "layout": layout, "corner": corner, "aspect": "9:16", "quality": "720", "sound": sound])
    print("pair", layout, corner, made["width"]!, made["height"]!, made["durationMs"]!, "sound", made["hasAudio"]!)
    demand(number(made, "width") == 720 && number(made, "height") == 1280 && abs(number(made, "durationMs") - 1000) < 80 && made["hasAudio"] as! Bool, "pair \(layout): size, length or sound")
    let uri = made["uri"] as! String
    try? FileManager.default.copyItem(at: URL(string: try files.frames(uri, [900])[0]["uri"] as! String)!, to: files.root.appendingPathComponent("pair-\(layout).jpg"))
    return uri
  }
  let rows = try pair("rows", 1), sides = try pair("sides", 1), window = try pair("pip", 1), circle = try pair("round", 2, "second")
  // A window dragged by the finger: 5200 is the middle of the way across and down (duoAt(0.5, 0.5) in duo.ts).
  let dragged = try VideoExporter(files: files).pair(["first": one, "second": small, "layout": "pip", "corner": 5200, "aspect": "9:16", "quality": "720", "sound": "both"])["uri"] as! String
  try demand(isBlue(dot(dragged, 0.5, 0.50, at: 100)) && isRed(dot(dragged, 0.5, 0.40, at: 100)) && isRed(dot(dragged, 0.79, 0.20, at: 100)), "dragged window")
  // Halves are cut from the middle: each keeps its own red above blue.
  for at in [100.0, 900.0] {
    try demand(isRed(dot(rows, 0.5, 0.1, at: at)) && isBlue(dot(rows, 0.5, 0.4, at: at)) && isRed(dot(rows, 0.5, 0.6, at: at)) && isBlue(dot(rows, 0.5, 0.9, at: at)), "rows at \(at)")
    try demand(isRed(dot(sides, 0.25, 0.2, at: at)) && isRed(dot(sides, 0.75, 0.2, at: at)) && isBlue(dot(sides, 0.25, 0.8, at: at)) && isBlue(dot(sides, 0.75, 0.8, at: at)), "sides at \(at)")
    // The window stands in the upper right corner: its lower half is blue over the red half of the big picture.
    try demand(isBlue(dot(window, 0.79, 0.20, at: at)) && isRed(dot(window, 0.79, 0.06, at: at)) && isRed(dot(window, 0.4, 0.2, at: at)), "window at \(at)")
    // The circle stands in the lower left corner over blue; its upper half is red and the corners of its square are free.
    try demand(isRed(dot(circle, 0.225, 0.74, at: at)) && isBlue(dot(circle, 0.225, 0.84, at: at)) && isBlue(dot(circle, 0.055, 0.68, at: at)), "circle at \(at)")
  }
  // Both cameras at once: ready frames and a microphone go into one tape; the phone counts time from its start, not from zero.
  let desk = DispatchQueue(label: "test.tape"), size = CGSize(width: 1080, height: 1920), painter = PairPainter(size: size), start = CMTime(seconds: 81234.5, preferredTimescale: 600)
  func tape(_ sound: Bool, frames: Int) throws -> Result<String, Error> {
    let tape = try DuoTape(url: FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".mp4"), size: size, sound: sound)
    let red = CIImage(color: CIColor(red: 0.8, green: 0.1, blue: 0.1)).cropped(to: CGRect(x: 0, y: 0, width: 720, height: 1280)), blue = CIImage(color: CIColor(red: 0.1, green: 0.1, blue: 0.8)).cropped(to: red.extent)
    var format: CMAudioFormatDescription?
    var stream = AudioStreamBasicDescription(mSampleRate: 44100, mFormatID: kAudioFormatLinearPCM, mFormatFlags: kLinearPCMFormatFlagIsSignedInteger | kAudioFormatFlagIsPacked, mBytesPerPacket: 2, mFramesPerPacket: 1, mBytesPerFrame: 2, mChannelsPerFrame: 1, mBitsPerChannel: 16, mReserved: 0)
    CMAudioFormatDescriptionCreate(allocator: nil, asbd: &stream, layoutSize: 0, layout: nil, magicCookieSize: 0, magicCookie: nil, extensions: nil, formatDescriptionOut: &format)
    for frame in 0..<frames {
      var made: CVPixelBuffer?
      CVPixelBufferCreate(nil, 1080, 1920, kCVPixelFormatType_32BGRA, [kCVPixelBufferMetalCompatibilityKey: true, kCVPixelBufferIOSurfacePropertiesKey: [String: Any]()] as CFDictionary, &made)
      painter.render(painter.paint(red, blue, layout: "rows", corner: 1), to: made!)
      let at = start + CMTime(value: CMTimeValue(frame), timescale: 30)
      tape.add(made!, at: at)
      var samples = (0..<1470).map { Int16(9000 * sin(Double(frame * 1470 + $0) * 440 * 2 * .pi / 44100)) }, block: CMBlockBuffer?, sample: CMSampleBuffer?
      CMBlockBufferCreateWithMemoryBlock(allocator: nil, memoryBlock: nil, blockLength: 2940, blockAllocator: nil, customBlockSource: nil, offsetToData: 0, dataLength: 2940, flags: kCMBlockBufferAssureMemoryNowFlag, blockBufferOut: &block)
      CMBlockBufferReplaceDataBytes(with: &samples, blockBuffer: block!, offsetIntoDestination: 0, dataLength: 2940)
      CMAudioSampleBufferCreateReadyWithPacketDescriptions(allocator: nil, dataBuffer: block!, formatDescription: format!, sampleCount: 1470, presentationTimeStamp: at, packetDescriptions: nil, sampleBufferOut: &sample)
      tape.add(sample!)
      Thread.sleep(forTimeInterval: 0.033)
    }
    let gate = DispatchSemaphore(value: 0)
    var answers: [Result<String, Error>] = []
    desk.async { for _ in 0..<2 { tape.finish(on: desk) { answers.append($0); if answers.count == 2 { gate.signal() } } } }
    gate.wait()
    return answers[1]
  }
  let both = try files.commit(tape(true, frames: 45).get(), kind: "video")
  try upright(both, "both cameras at once", 1080, 1920, 1500)
  demand(both["hasAudio"] as! Bool, "both cameras have sound")
  if case .success = try tape(false, frames: 0) { demand(false, "an empty tape must be refused") }
  // A video with pauses: a piece of both cameras, a piece of the back one and a piece of the selfie camera become one film.
  let pieces = try [(both["uri"] as! String, "bbbbbb1"), (one, "bbbbbb2"), (small, "bbbbbb3")].map { (uri, key) in try part(key, uri, "video")["uri"] as! String }
  let whole = try join(pieces)
  try upright(whole, "one video of different cameras", 720, 1280, 4500)
  demand(whole["glued"] as! Bool, "pieces of different cameras are glued without encoding again")
  // The last frame of a minute-long story must be there too.
  let story = try join((0..<15).flatMap { _ in pieces })
  try upright(story, "story of a minute", 720, 1280, 67500)
  print("iPhone film road works")
} catch { print("FAILED:", error.localizedDescription, error); exit(1) }

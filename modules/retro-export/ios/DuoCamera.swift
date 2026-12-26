import AVFoundation
import CoreImage
import ExpoModulesCore
import UIKit

/// Both cameras of the phone in one picture: seen live, recorded into one file, swapped on the fly.
/// Not every iPhone and iPad may open two cameras at once; then `onProblem` says "one" and the app films by turns.
final class DuoCameraView: ExpoView {
  static var engine: DuoEngine?
  let onReady = EventDispatcher()
  let onProblem = EventDispatcher()
  var plan = DuoPlan()
  var ratio = 9.0 / 16
  var active = true
  private let screen = AVSampleBufferDisplayLayer()
  private var engine: DuoEngine?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    screen.videoGravity = .resizeAspectFill
    layer.addSublayer(screen)
  }
  override func layoutSubviews() {
    super.layoutSubviews()
    CATransaction.begin(); CATransaction.setDisableActions(true); screen.frame = bounds; CATransaction.commit()
    refresh()
  }
  override func didMoveToWindow() { super.didMoveToWindow(); refresh() }
  /// Opens, closes or only tells the news, whatever fits the present state.
  func refresh() {
    guard active, window != nil, bounds.width > 0 else { shut(); return }
    // Both enumerations name the same sides with the same numbers.
    plan.side = window?.windowScene.flatMap { AVCaptureVideoOrientation(rawValue: $0.interfaceOrientation.rawValue) } ?? .portrait
    if let engine = engine { engine.follow(plan); return }
    let size = ratio <= 1 ? CGSize(width: 1080, height: (1080 / ratio / 2).rounded(.down) * 2) : CGSize(width: (1080 * ratio / 2).rounded(.down) * 2, height: 1080)
    let made = DuoEngine(size: size, screen: screen, plan: plan)
    made.ready = { [weak self, weak made] in DispatchQueue.main.async { if let self = self, self.engine === made { self.onReady() } } }
    made.problem = { [weak self, weak made] kind, words in DispatchQueue.main.async {
      guard let self = self, self.engine === made else { return }
      self.shut()
      self.onProblem(["kind": kind, "message": words])
    } }
    engine = made
    DuoCameraView.engine = made
    made.start()
  }
  private func shut() {
    guard let old = engine else { return }
    engine = nil
    old.close()
    if DuoCameraView.engine === old { DuoCameraView.engine = nil }
    screen.flushAndRemoveImage()
  }
  deinit { engine?.close() }
}

struct DuoPlan { var layout = "pip", corner = 1, swapped = false, side = AVCaptureVideoOrientation.portrait }

final class DuoEngine: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate, AVCaptureAudioDataOutputSampleBufferDelegate {
  /// Frames, sound and files of every engine live on this queue; sessions open and close on the other one.
  static let work = DispatchQueue(label: "yai.retro.duo", qos: .userInteractive)
  private static let control = DispatchQueue(label: "yai.retro.duo.control", qos: .userInitiated)
  /// A recording whose viewfinder closed before the button "stop" arrived.
  private static var parting: DuoTape?
  private final class Eye { let device: AVCaptureDevice, output = AVCaptureVideoDataOutput(); var link: AVCaptureConnection?, frame: CVPixelBuffer?; init(_ device: AVCaptureDevice) { self.device = device } }

  var ready: () -> Void = {}
  var problem: (String, String) -> Void = { _, _ in }
  private let size: CGSize, screen: AVSampleBufferDisplayLayer, painter: PairPainter
  private var plan: DuoPlan
  private var session: AVCaptureMultiCamSession?, ear: AVCaptureSession?
  private var back: Eye?, face: Eye?
  private let mouth = AVCaptureAudioDataOutput()
  private var pool: CVPixelBufferPool?, tape: DuoTape?, wanted: [(Result<String, Error>) -> Void] = []
  private var told = false, closed = false, stopped = false, tries = 0, lastBack = 0.0
  private var watchers: [NSObjectProtocol] = []

  init(size: CGSize, screen: AVSampleBufferDisplayLayer, plan: DuoPlan) {
    self.size = size; self.screen = screen; self.plan = plan; painter = PairPainter(size: size)
    super.init()
    let shape: [String: Any] = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: Int(size.width), kCVPixelBufferHeightKey as String: Int(size.height),
      kCVPixelBufferMetalCompatibilityKey as String: true, kCVPixelBufferIOSurfacePropertiesKey as String: [String: Any]()]
    CVPixelBufferPoolCreate(nil, [kCVPixelBufferPoolMinimumBufferCountKey as String: 4] as CFDictionary, shape as CFDictionary, &pool)
  }

  // MARK: opening
  func start() { DuoEngine.control.async { self.open() } }
  private func open() {
    if stopped { return }
    guard AVCaptureDevice.authorizationStatus(for: .video) == .authorized else { problem("error", "Нет доступа к камере телефона"); return }
    guard AVCaptureMultiCamSession.isMultiCamSupported else { problem("one", "Этот телефон не открывает две камеры сразу"); return }
    let found = AVCaptureDevice.DiscoverySession(deviceTypes: [.builtInWideAngleCamera], mediaType: .video, position: .unspecified)
    guard let one = found.devices.first(where: { $0.position == .back }), let two = found.devices.first(where: { $0.position == .front }) else { problem("one", "На телефоне одна камера"); return }
    guard found.supportedMultiCamDeviceSets.contains(where: { $0.contains(one) && $0.contains(two) }) else { problem("one", "Этот телефон не открывает две камеры сразу"); return }
    let session = AVCaptureMultiCamSession(), back = Eye(one), face = Eye(two)
    do {
      session.beginConfiguration()
      defer { session.commitConfiguration() }
      for eye in [back, face] { try connect(eye, to: session) }
    } catch { problem("one", "Этот телефон не открывает две камеры сразу"); return }
    // Two streams at once are heavy: the system itself says whether it can carry them.
    var fits = false
    for width in [1920, 1280, 640] as [Int32] {
      guard choose(back.device, width), choose(face.device, width) else { continue }
      if session.hardwareCost <= 1 { fits = true; break }
    }
    guard fits else { problem("one", "Этот телефон не открывает две камеры сразу"); return }
    self.session = session
    watch(session)
    DuoEngine.work.async { self.back = back; self.face = face; self.turn() }
    session.startRunning()
    // A phone may accept the second camera and never give a picture from it.
    DuoEngine.work.asyncAfter(deadline: .now() + 7) { [weak self] in
      guard let self = self, !self.closed, !self.told else { return }
      if self.back?.frame != nil { self.problem("one", "Вторая камера не отдаёт картинку") } else { self.problem("error", "Камера не ответила") }
    }
  }
  private func connect(_ eye: Eye, to session: AVCaptureMultiCamSession) throws {
    let input = try AVCaptureDeviceInput(device: eye.device)
    eye.output.alwaysDiscardsLateVideoFrames = true
    eye.output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
    eye.output.setSampleBufferDelegate(self, queue: DuoEngine.work)
    guard session.canAddInput(input), session.canAddOutput(eye.output) else { throw RetroError("Камера не приняла настройки") }
    session.addInputWithNoConnections(input)
    session.addOutputWithNoConnections(eye.output)
    guard let port = input.ports(for: .video, sourceDeviceType: eye.device.deviceType, sourceDevicePosition: eye.device.position).first else { throw RetroError("Камера не приняла настройки") }
    let link = AVCaptureConnection(inputPorts: [port], output: eye.output)
    guard session.canAddConnection(link) else { throw RetroError("Камера не приняла настройки") }
    session.addConnection(link)
    // A person knows their own face from the mirror.
    if eye.device.position == .front, link.isVideoMirroringSupported { link.automaticallyAdjustsVideoMirroring = false; link.isVideoMirrored = true }
    eye.link = link
  }
  /// The largest format not wider than this which the camera may use together with another one.
  private func choose(_ device: AVCaptureDevice, _ width: Int32) -> Bool {
    let fit = device.formats.filter { f in
      let own = CMVideoFormatDescriptionGetDimensions(f.formatDescription)
      return f.isMultiCamSupported && own.width <= width && CMFormatDescriptionGetMediaSubType(f.formatDescription) == kCVPixelFormatType_420YpCbCr8BiPlanarFullRange && f.videoSupportedFrameRateRanges.contains { $0.minFrameRate <= 30 && $0.maxFrameRate >= 30 }
    }
    // Same width: the binned one costs less.
    func rank(_ f: AVCaptureDevice.Format) -> Int { Int(CMVideoFormatDescriptionGetDimensions(f.formatDescription).width) * 2 + (f.isVideoBinned ? 1 : 0) }
    guard let best = fit.max(by: { rank($0) < rank($1) }), (try? device.lockForConfiguration()) != nil else { return false }
    device.activeFormat = best
    device.activeVideoMinFrameDuration = CMTime(value: 1, timescale: 30)
    device.activeVideoMaxFrameDuration = CMTime(value: 1, timescale: 30)
    if best.supportedColorSpaces.contains(.sRGB) { device.activeColorSpace = .sRGB }
    if device.isFocusModeSupported(.continuousAutoFocus) { device.focusMode = .continuousAutoFocus }
    if device.isExposureModeSupported(.continuousAutoExposure) { device.exposureMode = .continuousAutoExposure }
    device.unlockForConfiguration()
    return true
  }
  private func watch(_ session: AVCaptureSession) {
    let center = NotificationCenter.default
    watchers.append(center.addObserver(forName: .AVCaptureSessionRuntimeError, object: session, queue: nil) { [weak self] _ in
      // The usual viewfinder may still be letting its camera go.
      DuoEngine.control.asyncAfter(deadline: .now() + 0.35) { [weak self] in
        guard let self = self, !self.stopped else { return }
        self.tries += 1
        if self.tries > 12 { self.problem("error", "Камера занята") } else { self.session?.startRunning() }
      }
    })
    watchers.append(center.addObserver(forName: .AVCaptureSessionWasInterrupted, object: session, queue: nil) { [weak self] note in
      guard let code = note.userInfo?[AVCaptureSessionInterruptionReasonKey] as? Int else { return }
      switch AVCaptureSession.InterruptionReason(rawValue: code) {
      case .videoDeviceNotAvailableDueToSystemPressure: self?.problem("error", "Телефон нагрелся. Дай ему остыть")
      case .videoDeviceNotAvailableWithMultipleForegroundApps: self?.problem("error", "Рядом с другой программой камера не работает. Открой приложение на весь экран")
      default: break // Leaving the app and phone calls end by themselves.
      }
    })
  }

  // MARK: frames
  func follow(_ next: DuoPlan) { DuoEngine.work.async { let turned = next.side != self.plan.side; self.plan = next; if turned { self.turn() } } }
  private func turn() {
    for link in [back?.link, face?.link] { if let link = link, link.isVideoOrientationSupported, link.videoOrientation != plan.side { link.videoOrientation = plan.side } }
  }
  private func host(_ time: CMTime, of session: AVCaptureSession?) -> CMTime {
    let clock: CMClock?
    if #available(iOS 15.4, *) { clock = session?.synchronizationClock } else { clock = session?.masterClock }
    return clock.map { CMSyncConvertTime(time, from: $0, to: CMClockGetHostTimeClock()) } ?? time
  }
  func captureOutput(_ output: AVCaptureOutput, didOutput sample: CMSampleBuffer, from connection: AVCaptureConnection) {
    if closed { return }
    let stamp = CMSampleBufferGetPresentationTimeStamp(sample)
    if output === mouth {
      let time = host(stamp, of: ear)
      var timing = CMSampleTimingInfo(duration: CMSampleBufferGetDuration(sample), presentationTimeStamp: time, decodeTimeStamp: .invalid), moved: CMSampleBuffer?
      if CMSampleBufferGetNumSamples(sample) > 0 { timing.duration = CMTimeMultiplyByRatio(timing.duration, multiplier: 1, divisor: Int32(CMSampleBufferGetNumSamples(sample))) }
      if time != stamp { CMSampleBufferCreateCopyWithNewTiming(allocator: nil, sampleBuffer: sample, sampleTimingEntryCount: 1, sampleTimingArray: &timing, sampleBufferOut: &moved) }
      tape?.add(moved ?? sample)
      return
    }
    guard let buffer = CMSampleBufferGetImageBuffer(sample), let back = back, let face = face else { return }
    let isBack = output === back.output, now = CACurrentMediaTime()
    if isBack { back.frame = buffer; lastBack = now } else { face.frame = buffer }
    // The main camera sets the pace; the other one takes over only if it falls silent.
    guard isBack || now - lastBack > 0.1, let one = back.frame, let two = face.frame else { return }
    autoreleasepool { draw(plan.swapped ? two : one, plan.swapped ? one : two, at: host(stamp, of: session)) }
  }
  private func draw(_ first: CVPixelBuffer, _ second: CVPixelBuffer, at time: CMTime) {
    guard let pool = pool else { return }
    let image = painter.paint(CIImage(cvPixelBuffer: first, options: [.colorSpace: NSNull()]), CIImage(cvPixelBuffer: second, options: [.colorSpace: NSNull()]), layout: plan.layout, corner: plan.corner)
    var made: CVPixelBuffer?
    CVPixelBufferPoolCreatePixelBuffer(nil, pool, &made)
    guard let frame = made else { return }
    painter.render(image, to: frame)
    show(frame, at: time)
    tape?.add(frame, at: time)
    if !wanted.isEmpty { let all = wanted; wanted = []; let answer = still(image); all.forEach { $0(answer) } }
    if !told { told = true; ready() }
  }
  private func show(_ frame: CVPixelBuffer, at time: CMTime) {
    var format: CMVideoFormatDescription?, sample: CMSampleBuffer?
    CMVideoFormatDescriptionCreateForImageBuffer(allocator: nil, imageBuffer: frame, formatDescriptionOut: &format)
    var timing = CMSampleTimingInfo(duration: .invalid, presentationTimeStamp: time, decodeTimeStamp: .invalid)
    guard let format = format else { return }
    CMSampleBufferCreateReadyWithImageBuffer(allocator: nil, imageBuffer: frame, formatDescription: format, sampleTiming: &timing, sampleBufferOut: &sample)
    guard let sample = sample else { return }
    if let notes = CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: true), CFArrayGetCount(notes) > 0 {
      let first = unsafeBitCast(CFArrayGetValueAtIndex(notes, 0), to: CFMutableDictionary.self)
      CFDictionarySetValue(first, Unmanaged.passUnretained(kCMSampleAttachmentKey_DisplayImmediately).toOpaque(), Unmanaged.passUnretained(kCFBooleanTrue).toOpaque())
    }
    if screen.status == .failed { screen.flush() }
    screen.enqueue(sample)
  }
  private func file(_ kind: String) -> URL { FileManager.default.temporaryDirectory.appendingPathComponent("duo-\(UUID().uuidString).\(kind)") }
  private func still(_ image: CIImage) -> Result<String, Error> {
    Result { guard let data = painter.jpeg(image) else { throw RetroError("Камера не отдала снимок. Попробуй ещё раз.") }; let url = file("jpg"); try data.write(to: url, options: .atomic); return url.path }
  }

  // MARK: what the app asks for
  func photo(_ done: @escaping (Result<String, Error>) -> Void) {
    DuoEngine.work.async {
      guard self.told, !self.closed else { done(.failure(RetroError("Две камеры ещё не готовы"))); return }
      var open = true
      let once = { (answer: Result<String, Error>) in if open { open = false; done(answer) } }
      self.wanted.append(once)
      DuoEngine.work.asyncAfter(deadline: .now() + 5) { once(.failure(RetroError("Камера не отдала снимок. Попробуй ещё раз."))) }
    }
  }
  func record(sound: Bool, _ done: @escaping (Result<Void, Error>) -> Void) {
    DuoEngine.control.async {
      // The microphone is opened first, so that the first word is not lost.
      let hears = sound && AVCaptureDevice.authorizationStatus(for: .audio) == .authorized && self.listen()
      DuoEngine.work.async { done(Result {
        guard self.told, !self.closed else { throw RetroError("Две камеры ещё не готовы") }
        guard self.tape == nil else { throw RetroError("Предыдущая запись ещё не завершена") }
        self.tape = try DuoTape(url: self.file("mp4"), size: self.size, sound: hears)
      }) }
    }
  }
  private func listen() -> Bool {
    // The system would stop music of other apps by itself; we ask it to let everything sound together.
    let ours = (try? TunePlayer.openSession()) != nil
    if let ear = ear { ear.automaticallyConfiguresApplicationAudioSession = !ours; if !ear.isRunning { ear.startRunning() }; return ear.isRunning }
    guard let device = AVCaptureDevice.default(for: .audio), let input = try? AVCaptureDeviceInput(device: device) else { return false }
    let made = AVCaptureSession()
    made.automaticallyConfiguresApplicationAudioSession = !ours
    mouth.setSampleBufferDelegate(self, queue: DuoEngine.work)
    guard made.canAddInput(input), made.canAddOutput(mouth) else { return false }
    made.addInput(input); made.addOutput(mouth)
    DuoEngine.work.sync { ear = made }
    made.startRunning()
    return made.isRunning
  }
  static func stop(_ engine: DuoEngine?, _ done: @escaping (Result<String, Error>) -> Void) {
    work.async {
      guard let tape = engine?.tape ?? parting else { done(.failure(RetroError("Нет активной записи"))); return }
      engine?.tape = nil; parting = nil
      tape.finish(on: work, done)
      if let engine = engine { control.async { engine.ear?.stopRunning() } }
    }
  }
  func close() {
    DuoEngine.work.async {
      self.closed = true
      if let tape = self.tape { self.tape = nil; DuoEngine.parting = tape; tape.finish(on: DuoEngine.work) { _ in } }
      let all = self.wanted; self.wanted = []; all.forEach { $0(.failure(RetroError("Камера не отдала снимок. Попробуй ещё раз."))) }
      self.back = nil; self.face = nil
    }
    DuoEngine.control.async {
      self.stopped = true
      self.watchers.forEach { NotificationCenter.default.removeObserver($0) }
      self.watchers = []
      self.session?.stopRunning(); self.ear?.stopRunning()
    }
  }
}

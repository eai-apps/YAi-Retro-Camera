import AudioToolbox
import AVKit
import ExpoModulesCore
import UIKit

public class RetroExportModule: Module {
  private let io = DispatchQueue(label: "yai.retro.files")
  private let exporting = DispatchQueue(label: "yai.retro.export")
  private lazy var files = Result { try MediaFiles() }
  private var exporter: VideoExporter?
  private let keys = ShutterKeys()
  private var finders: [UUID: PlaceFinder] = [:]
  private let watch = WatchLink()
  private var sounds: [String: SystemSoundID] = [:]
  private let tune = TunePlayer()
  /// Starting a sound can wait for the hardware, so it never happens on the main thread; one after another, or a pause could overtake the start.
  private let music = DispatchQueue(label: "yai.retro.tune")

  public func definition() -> ModuleDefinition {
    Name("RetroExport")
    Events("onShutter")
    OnCreate { DispatchQueue.main.async { self.watch.start { [weak self] key in self?.sendEvent("onShutter", ["key": key]) } } }
    OnDestroy { self.music.async { self.tune.close() }; for id in self.sounds.values { AudioServicesDisposeSystemSoundID(id) } }
    View(DuoCameraView.self) {
      Events("onReady", "onProblem")
      Prop("layout") { (view: DuoCameraView, layout: String) in view.plan.layout = layout }
      Prop("corner") { (view: DuoCameraView, corner: Int) in view.plan.corner = corner }
      Prop("swapped") { (view: DuoCameraView, swapped: Bool) in view.plan.swapped = swapped }
      Prop("ratio") { (view: DuoCameraView, ratio: Double) in view.ratio = ratio }
      Prop("active") { (view: DuoCameraView, active: Bool) in view.active = active }
      OnViewDidUpdateProps { (view: DuoCameraView) in view.refresh() }
    }
    AsyncFunction("duoStart") { (sound: Bool, promise: Promise) in
      DispatchQueue.main.async {
        guard let engine = DuoCameraView.engine else { promise.reject("DUO", "Две камеры ещё не готовы"); return }
        engine.record(sound: sound) { result in switch result { case .success: promise.resolve(nil); case .failure(let error): promise.reject("DUO", error.localizedDescription) } }
      }
    }
    AsyncFunction("duoStop") { (promise: Promise) in DispatchQueue.main.async { DuoEngine.stop(DuoCameraView.engine) { self.answer(promise, $0) } } }
    AsyncFunction("duoPhoto") { (promise: Promise) in
      DispatchQueue.main.async {
        guard let engine = DuoCameraView.engine else { promise.reject("DUO", "Две камеры ещё не готовы"); return }
        engine.photo { self.answer(promise, $0) }
      }
    }
    AsyncFunction("sceneOf") { (uri: String, promise: Promise) in self.run(promise) { try SceneGuess.look($0.privateFile(uri)) } }
    AsyncFunction("joinPair") { (options: [String: Any], promise: Promise) in self.film(promise) { try $0.pair(options) } }
    AsyncFunction("shareApps") { (promise: Promise) in DispatchQueue.main.async { promise.resolve(Sharing.apps()) } }
    AsyncFunction("shareTo") { (uris: [String], app: String, promise: Promise) in
      self.io.async {
        do {
          let files = try self.files.get(), all = try uris.map { try files.privateFile($0) }
          guard !all.isEmpty else { throw RetroError("Нечем поделиться") }
          let sheet = { self.present(promise) { _ in Sharing.sheet(all, direct: true) } }
          guard app == "instagram", all.count == 1, let address = try Sharing.instagram(all[0], files) else { sheet(); return }
          DispatchQueue.main.async { UIApplication.shared.open(address) { opened in if opened { promise.resolve(nil) } else { sheet() } } }
        } catch { promise.reject("SHARE", error.localizedDescription) }
      }
    }
    AsyncFunction("tunePlay") { (uri: String, atMs: Double, promise: Promise) in
      guard let url = URL(string: uri), url.isFileURL else { promise.reject("TUNE", "Мелодия не читается"); return }
      self.music.async { do { try self.tune.play(url, at: atMs / 1000); promise.resolve(nil) } catch { promise.reject("TUNE", error.localizedDescription) } }
    }
    AsyncFunction("tunePause") { (promise: Promise) in self.music.async { self.tune.pause(); promise.resolve(nil) } }
    AsyncFunction("tuneClose") { (promise: Promise) in self.music.async { self.tune.close(); promise.resolve(nil) } }
    Function("musicActive") { () -> Bool in AVAudioSession.sharedInstance().isOtherAudioPlaying }
    AsyncFunction("eyesOf") { (uri: String, promise: Promise) in self.run(promise) { try EyeFinder.look($0.privateFile(uri)) } }
    AsyncFunction("sendToAi") { (uri: String, text: String, app: String, promise: Promise) in
      DispatchQueue.main.async {
        UIPasteboard.general.string = text
        // For the web page of the service the words are enough.
        if app == "site" { promise.resolve("opened"); return }
        self.present(promise, settle: false) { files in Sharing.request(try files.privateFile(uri), text) { promise.resolve($0 ? "sent" : "closed") } }
      }
    }
    AsyncFunction("tellWatch") { (state: [String: Any]) -> Void in DispatchQueue.main.async { self.watch.tell(state) } }
    // System sounds leave the audio session alone, stay silent with the silent switch and are never heard in a recording.
    AsyncFunction("playSound") { (uri: String) -> Void in
      guard let url = URL(string: uri), url.isFileURL else { return }
      DispatchQueue.main.async {
        var id = self.sounds[uri] ?? 0
        if id == 0 { AudioServicesCreateSystemSoundID(url as CFURL, &id); self.sounds[uri] = id }
        if id != 0 { AudioServicesPlaySystemSound(id) }
      }
    }
    AsyncFunction("listenShutter") { (on: Bool, promise: Promise) in
      DispatchQueue.main.async {
        self.keys.listen(on) { [weak self] key in self?.sendEvent("onShutter", ["key": key]) }
        promise.resolve(nil)
      }
    }
    AsyncFunction("findPlace") { (language: String, promise: Promise) in
      DispatchQueue.main.async {
        let id = UUID()
        let finder = PlaceFinder(language: language) { result in
          self.finders[id] = nil
          switch result {
          case .success(let place): promise.resolve(place)
          case .failure(let error): promise.reject("PLACE", error.localizedDescription)
          }
        }
        self.finders[id] = finder
        finder.start()
      }
    }
    // renderPart melts the background behind people.
    Function("knowsDepth") { () -> Bool in true }
    AsyncFunction("freeSpace") { (promise: Promise) in self.run(promise) { files in
      try files.root.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey]).volumeAvailableCapacityForImportantUsage.map { Double($0) } ?? -1
    } }
    AsyncFunction("commitRecording") { (path: String, promise: Promise) in self.run(promise) { try $0.commit(path, kind: "video") } }
    AsyncFunction("importMedia") { (uri: String, type: String, promise: Promise) in self.run(promise) { try $0.commit(uri, kind: type) } }
    AsyncFunction("inspectVideo") { (uri: String, promise: Promise) in self.run(promise) { try $0.inspectAny($0.privateFile(uri)) } }
    AsyncFunction("analyzeAudio") { (uri: String, promise: Promise) in self.run(promise) { try AudioTools.analyze($0.privateFile(uri)) } }
    AsyncFunction("deleteSource") { (uri: String, promise: Promise) in self.run(promise) { try $0.deleteSource(uri); return nil } }
    AsyncFunction("writeImage") { (base64: String, kind: String, promise: Promise) in self.run(promise) { try $0.writeImage(base64, kind: kind) } }
    AsyncFunction("clearOverlays") { (promise: Promise) in self.run(promise) { try? FileManager.default.removeItem(at: $0.folder("overlays")); return nil } }
    AsyncFunction("listMedia") { (promise: Promise) in self.run(promise) { try $0.library() } }
    AsyncFunction("deleteMedia") { (uri: String, promise: Promise) in self.run(promise) { try $0.deleteSource(uri); return nil } }
    AsyncFunction("saveDocument") { (name: String, json: String, promise: Promise) in self.run(promise) { try self.write("doc_\(name)", json, $0) } }
    AsyncFunction("loadDocument") { (name: String, promise: Promise) in self.run(promise) { self.read("doc_\(name)", $0) } }
    AsyncFunction("saveSettings") { (json: String, promise: Promise) in self.run(promise) { try self.write("settings", json, $0) } }
    AsyncFunction("loadSettings") { (promise: Promise) in self.run(promise) { self.read("settings", $0) } }
    AsyncFunction("saveCatalog") { (json: String, promise: Promise) in self.run(promise) { try self.write("current", json, $0) } }
    AsyncFunction("loadCatalog") { (promise: Promise) in self.run(promise) { self.read("current", $0) } }
    AsyncFunction("renderPart") { (options: [String: Any], promise: Promise) in self.film(promise) { try $0.render(options) } }
    AsyncFunction("joinParts") { (options: [String: Any], promise: Promise) in self.film(promise) { try $0.join(options) } }
    AsyncFunction("personMask") { (uri: String, promise: Promise) in self.run(promise) { try PersonMask(files: $0).create(uri) } }
    AsyncFunction("limitsOf") { (device: String) -> [String: Any] in ManualCamera.limits(device) }
    AsyncFunction("manualOf") { (device: String, values: [String: Any]) -> Void in try ManualCamera.apply(device, values) }
    AsyncFunction("focusAt") { (device: String, x: Double, y: Double, keepLight: Bool) -> Void in try ManualCamera.focus(device, x: x, y: y, keepLight: keepLight) }
    // iPhone apps are updated by TestFlight or the App Store only.
    AsyncFunction("downloadUpdate") { (_: String, _: String, _: Double, promise: Promise) in promise.reject("UPDATE", "На iPhone приложение обновляется через App Store") }
    AsyncFunction("updateProgress") { () -> Int in -1 }
    AsyncFunction("stopUpdate") { () -> Void in }
    AsyncFunction("installUpdate") { (_: String, promise: Promise) in promise.reject("UPDATE", "На iPhone приложение обновляется через App Store") }
    AsyncFunction("cleanUpdate") { () -> Void in }
    AsyncFunction("trimParts") { (limit: Double, promise: Promise) in self.run(promise) { try $0.trimParts(limit); return nil } }
    AsyncFunction("duplicateSource") { (uri: String, kind: String, promise: Promise) in self.run(promise) { try $0.duplicate(uri, kind: kind) } }
    // iPhone gives both halves of a Live Photo separately, nothing is hidden inside the picture.
    AsyncFunction("extractMotion") { (_: String) -> String? in nil }
    AsyncFunction("writeMotionPhoto") { (jpeg: String, video: String, promise: Promise) in self.run(promise) { try LivePhotos(files: $0).write(jpeg: jpeg, video: video) } }
    AsyncFunction("frames") { (uri: String, times: [Double], promise: Promise) in self.run(promise) { try $0.frames(uri, times) } }
    AsyncFunction("exportProgress") { () -> Int in self.exporter?.progress ?? -1 }
    AsyncFunction("cancelExport") { () -> Void in self.exporter?.cancel() }
    AsyncFunction("share") { (uris: [String], promise: Promise) in self.present(promise) { files in
      Sharing.sheet(try uris.map { try files.privateFile($0) }, direct: false)
    } }
    AsyncFunction("openVideo") { (uri: String, promise: Promise) in self.present(promise) { files in
      let player = AVPlayerViewController()
      player.player = AVPlayer(url: try files.privateFile(uri))
      return player
    } }
  }
  private func film(_ promise: Promise, _ work: @escaping (VideoExporter) throws -> [String: Any]) {
    exporting.async {
      do {
        let job = VideoExporter(files: try self.files.get())
        self.exporter = job
        defer { self.exporter = nil }
        do { promise.resolve(try work(job)) } catch {
          // iOS takes the graphics chip away when the person leaves the app. Wait for the return and do this piece again.
          guard !job.stopped, self.waitForScreen() else { throw error }
          promise.resolve(try work(job))
        }
      } catch { promise.reject("EXPORT", error.localizedDescription) }
    }
  }
  /// True if the app was away and is back again. Never called on the main thread.
  private func waitForScreen() -> Bool {
    let gate = DispatchSemaphore(value: 0)
    var away = false
    var token: NSObjectProtocol?
    DispatchQueue.main.sync {
      away = UIApplication.shared.applicationState != .active
      if away { token = NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in gate.signal() } }
    }
    if away { gate.wait() }
    if let token = token { NotificationCenter.default.removeObserver(token) }
    return away
  }
  private func answer(_ promise: Promise, _ result: Result<String, Error>) {
    switch result { case .success(let path): promise.resolve(path); case .failure(let error): promise.reject("DUO", error.localizedDescription) }
  }
  private func run(_ promise: Promise, _ work: @escaping (MediaFiles) throws -> Any?) {
    io.async { do { promise.resolve(try work(self.files.get())) } catch { promise.reject("MEDIA", error.localizedDescription) } }
  }
  private func present(_ promise: Promise, settle: Bool = true, _ make: @escaping (MediaFiles) throws -> UIViewController) {
    DispatchQueue.main.async {
      do {
        let screen = try make(self.files.get())
        guard let top = self.appContext?.utilities?.currentViewController() else { throw RetroError("Нет активного экрана") }
        // On an iPad the sheet is a bubble and needs a place to grow from.
        screen.popoverPresentationController?.sourceView = top.view
        screen.popoverPresentationController?.sourceRect = CGRect(x: top.view.bounds.midX, y: top.view.bounds.midY, width: 1, height: 1)
        screen.popoverPresentationController?.permittedArrowDirections = []
        top.present(screen, animated: true)
        if settle { promise.resolve(nil) }
      } catch { promise.reject("OPEN", error.localizedDescription) }
    }
  }
  private func write(_ name: String, _ json: String, _ files: MediaFiles) throws -> Any? {
    guard name.range(of: "^[a-z_]{1,32}$", options: .regularExpression) != nil else { throw RetroError("Некорректное имя") }
    try Data(json.utf8).write(to: files.root.appendingPathComponent(name + ".json"), options: .atomic)
    return nil
  }
  private func read(_ name: String, _ files: MediaFiles) -> String? {
    guard let data = try? Data(contentsOf: files.root.appendingPathComponent(name + ".json")) else { return nil }
    return files.relocate(String(decoding: data, as: UTF8.self))
  }
}

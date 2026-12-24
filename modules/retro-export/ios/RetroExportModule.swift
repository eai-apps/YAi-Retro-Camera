import AVKit
import ExpoModulesCore
import UIKit

public class RetroExportModule: Module {
  private let io = DispatchQueue(label: "yai.retro.files")
  private let exporting = DispatchQueue(label: "yai.retro.export")
  private lazy var files = Result { try MediaFiles() }
  private var exporter: VideoExporter?
  private let keys = ShutterKeys()
  private var finder: PlaceFinder?

  public func definition() -> ModuleDefinition {
    Name("RetroExport")
    Events("onShutter")
    AsyncFunction("listenShutter") { (on: Bool, promise: Promise) in
      DispatchQueue.main.async {
        self.keys.listen(on, in: self.appContext?.utilities?.currentViewController()) { [weak self] key in self?.sendEvent("onShutter", ["key": key]) }
        promise.resolve(nil)
      }
    }
    AsyncFunction("findPlace") { (language: String, promise: Promise) in
      DispatchQueue.main.async {
        let finder = PlaceFinder(language: language) { result in
          self.finder = nil
          switch result {
          case .success(let place): promise.resolve(place)
          case .failure(let error): promise.reject("PLACE", error.localizedDescription)
          }
        }
        self.finder = finder
        finder.start()
      }
    }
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
    // ISO and shutter by hand are not connected on iPhone yet; the app hides what the phone does not report.
    AsyncFunction("cameraLimits") { () -> [String: Any] in [:] }
    AsyncFunction("cameraManual") { (_: [String: Any]) -> Void in }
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
      UIActivityViewController(activityItems: try uris.map { try files.privateFile($0) }, applicationActivities: nil)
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
        promise.resolve(try work(job))
      } catch { promise.reject("EXPORT", error.localizedDescription) }
    }
  }
  private func run(_ promise: Promise, _ work: @escaping (MediaFiles) throws -> Any?) {
    io.async { do { promise.resolve(try work(self.files.get())) } catch { promise.reject("MEDIA", error.localizedDescription) } }
  }
  private func present(_ promise: Promise, _ make: @escaping (MediaFiles) throws -> UIViewController) {
    DispatchQueue.main.async {
      do {
        let screen = try make(self.files.get())
        guard let top = self.appContext?.utilities?.currentViewController() else { throw RetroError("Нет активного экрана") }
        screen.popoverPresentationController?.sourceView = top.view
        top.present(screen, animated: true)
        promise.resolve(nil)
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

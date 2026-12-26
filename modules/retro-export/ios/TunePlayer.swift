import AVFoundation

/// The tune one films to. The usual player of the app switches the phone to "playback only", and the recording would become silent.
/// This one keeps the microphone open, leaves music of other apps alone and speaks through the loud speaker.
final class TunePlayer {
  private var player: AVAudioPlayer?
  private var source: URL?
  var isPlaying: Bool { player?.isPlaying ?? false }
  var place: Double { player?.currentTime ?? 0 }

  /// The same settings as in the camera library (CameraSession+Audio.swift): then neither of the two has to change them during a recording.
  static func openSession() throws {
    let session = AVAudioSession.sharedInstance()
    let options: AVAudioSession.CategoryOptions = [.mixWithOthers, .allowBluetoothA2DP, .defaultToSpeaker, .allowAirPlay]
    if session.category != .playAndRecord || session.mode != .videoRecording || session.categoryOptions != options { try session.setCategory(.playAndRecord, mode: .videoRecording, options: options) }
    try session.setAllowHapticsAndSystemSoundsDuringRecording(true)
    try session.setActive(true)
  }
  /// Goes on from the place the film has reached; a short tune starts again and again.
  func play(_ url: URL, at seconds: Double) throws {
    try TunePlayer.openSession()
    if source != url || player == nil {
      player?.stop()
      player = try AVAudioPlayer(contentsOf: url)
      player?.numberOfLoops = -1
      source = url
    }
    guard let player = player, player.duration > 0 else { throw RetroError("Мелодия не читается") }
    player.currentTime = max(0, seconds).truncatingRemainder(dividingBy: player.duration)
    guard player.play() else { throw RetroError("Мелодия не играет") }
  }
  func pause() { player?.pause() }
  func close() { player?.stop(); player = nil; source = nil }
}

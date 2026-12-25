import AVFoundation

/// ISO, shutter time, white balance and focus by hand. Same units as ManualControls.kt on Android: nanoseconds, dioptres, Android's white balance numbers.
enum ManualCamera {
  /// Kelvin for the light sources the app offers.
  private static let light: [Int: Float] = [2: 2900, 3: 4000, 5: 5400, 6: 6500, 8: 7500]
  private static var frame: (id: String, longest: CMTime)?

  /// A camera made of several lenses refuses exact values; the app opens the single wide lens for them. Its limits are known beforehand.
  private static func lens(_ id: String) -> AVCaptureDevice? {
    guard let device = AVCaptureDevice(uniqueID: id) else { return nil }
    return device.isVirtualDevice ? AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: device.position) : device
  }
  private static func near(_ device: AVCaptureDevice) -> Double {
    guard device.isLockingFocusWithCustomLensPositionSupported else { return 0 }
    return device.minimumFocusDistance > 0 ? 1000 / Double(device.minimumFocusDistance) : 10
  }
  static func limits(_ id: String) -> [String: Any] {
    guard let device = lens(id) else { return [:] }
    let format = device.activeFormat, sensor = device.isExposureModeSupported(.custom)
    return ["sensor": sensor, "minIso": Double(format.minISO.rounded(.up)), "maxIso": Double(format.maxISO.rounded(.down)),
            "minNs": format.minExposureDuration.seconds * 1e9, "maxNs": format.maxExposureDuration.seconds * 1e9, "near": near(device),
            "balance": device.isLockingWhiteBalanceWithCustomDeviceGainsSupported ? [1] + light.keys.sorted() : [1]]
  }
  static func apply(_ id: String, _ values: [String: Any]) throws {
    // The camera of several lenses stays automatic, whatever is asked.
    guard let device = AVCaptureDevice(uniqueID: id), !device.isVirtualDevice else { return }
    func number(_ key: String) -> Double? { (values[key] as? NSNumber)?.doubleValue }
    try device.lockForConfiguration()
    defer { device.unlockForConfiguration() }
    if let iso = number("iso"), let ns = number("ns"), device.isExposureModeSupported(.custom) {
      let format = device.activeFormat
      let slowest = format.videoSupportedFrameRateRanges.map(\.maxFrameDuration).max { $0 < $1 } ?? format.maxExposureDuration
      let time = min(max(CMTime(seconds: ns / 1e9, preferredTimescale: 1_000_000_000), format.minExposureDuration), min(format.maxExposureDuration, slowest))
      // A long exposure needs a long frame; the old length comes back with the automatic mode.
      if time > device.activeVideoMaxFrameDuration {
        if frame?.id != id { frame = (id, device.activeVideoMaxFrameDuration) }
        device.activeVideoMaxFrameDuration = time
      } else { restore(device) }
      device.setExposureModeCustom(duration: time, iso: min(max(Float(iso), format.minISO), format.maxISO), completionHandler: nil)
    } else if device.exposureMode == .custom {
      restore(device)
      if device.isExposureModeSupported(.continuousAutoExposure) { device.exposureMode = .continuousAutoExposure }
    }
    if let kelvin = number("balance").flatMap({ light[Int($0)] }), device.isLockingWhiteBalanceWithCustomDeviceGainsSupported {
      var gains = device.deviceWhiteBalanceGains(for: AVCaptureDevice.WhiteBalanceTemperatureAndTintValues(temperature: kelvin, tint: 0))
      let top = device.maxWhiteBalanceGain
      gains.redGain = min(max(gains.redGain, 1), top)
      gains.greenGain = min(max(gains.greenGain, 1), top)
      gains.blueGain = min(max(gains.blueGain, 1), top)
      device.setWhiteBalanceModeLocked(with: gains, completionHandler: nil)
    } else if device.whiteBalanceMode == .locked, device.isWhiteBalanceModeSupported(.continuousAutoWhiteBalance) {
      device.whiteBalanceMode = .continuousAutoWhiteBalance
    }
    let nearest = near(device)
    if let focus = number("focus"), focus >= 0, nearest > 0 {
      device.setFocusModeLocked(lensPosition: Float(1 - min(1, focus / nearest)), completionHandler: nil)
    } else if device.focusMode == .locked, device.isFocusModeSupported(.continuousAutoFocus) {
      device.focusMode = .continuousAutoFocus
    }
  }
  private static func restore(_ device: AVCaptureDevice) {
    guard let old = frame, old.id == device.uniqueID else { return }
    device.activeVideoMaxFrameDuration = old.longest
    frame = nil
  }
  /// Tap on the picture. x, y belong to the lying sensor.
  static func focus(_ id: String, x: Double, y: Double, keepLight: Bool) throws {
    guard let device = AVCaptureDevice(uniqueID: id) else { return }
    let point = CGPoint(x: min(1, max(0, x)), y: min(1, max(0, y)))
    try device.lockForConfiguration()
    defer { device.unlockForConfiguration() }
    if device.focusMode != .locked, device.isFocusPointOfInterestSupported {
      device.focusPointOfInterest = point
      if device.isFocusModeSupported(.continuousAutoFocus) { device.focusMode = .continuousAutoFocus }
    }
    if !keepLight, device.isExposurePointOfInterestSupported {
      device.exposurePointOfInterest = point
      if device.isExposureModeSupported(.continuousAutoExposure) { device.exposureMode = .continuousAutoExposure }
    }
  }
}

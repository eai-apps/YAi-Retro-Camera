import CoreLocation
import Foundation

/// City for the caption on a recording. Asked for only when the person switches it on; the position never leaves the phone.
final class PlaceFinder: NSObject, CLLocationManagerDelegate {
  private let manager = CLLocationManager()
  private let language: String
  private var done: ((Result<[String: Any], Error>) -> Void)?
  init(language: String, done: @escaping (Result<[String: Any], Error>) -> Void) {
    self.language = language
    self.done = done
    super.init()
    manager.delegate = self
    manager.desiredAccuracy = kCLLocationAccuracyHundredMeters
  }
  /// Main thread only.
  func start() {
    switch manager.authorizationStatus {
    case .notDetermined: manager.requestWhenInUseAuthorization()
    case .denied, .restricted: finish(.failure(RetroError("Нет доступа к местоположению")))
    default: manager.requestLocation()
    }
  }
  private func finish(_ result: Result<[String: Any], Error>) { done?(result); done = nil }
  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) { if done != nil, manager.authorizationStatus != .notDetermined { start() } }
  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    // Indoors the fresh answer may fail while the last known place is still good.
    if let known = manager.location, Date().timeIntervalSince(known.timestamp) < 45 * 60 { name(known, tries: 3) } else { finish(.failure(RetroError("Телефон не нашёл место. Попробуй у окна или впиши город сам."))) }
  }
  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    guard let spot = locations.last, done != nil else { return }
    name(spot, tries: 3)
  }
  /// The map service often refuses the first question after a start.
  private func name(_ spot: CLLocation, tries: Int) {
    CLGeocoder().reverseGeocodeLocation(spot, preferredLocale: Locale(identifier: language)) { places, _ in
      let place = places?.first, city = place?.locality ?? place?.subAdministrativeArea ?? place?.administrativeArea ?? ""
      if city.isEmpty, tries > 1 { DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) { self.name(spot, tries: tries - 1) }; return }
      self.finish(.success(["lat": spot.coordinate.latitude, "lon": spot.coordinate.longitude, "city": city]))
    }
  }
}

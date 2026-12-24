import CoreLocation
import Foundation

/// City for the caption on a recording. Asked for only when the person switches it on; the rough position is enough.
final class PlaceFinder: NSObject, CLLocationManagerDelegate {
  private let manager = CLLocationManager()
  private let language: String
  private var done: ((Result<[String: Any], Error>) -> Void)?
  init(language: String, done: @escaping (Result<[String: Any], Error>) -> Void) {
    self.language = language
    self.done = done
    super.init()
    manager.delegate = self
    manager.desiredAccuracy = kCLLocationAccuracyKilometer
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
  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) { finish(.failure(RetroError("Телефон не нашёл место. Впиши город сам."))) }
  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    guard let spot = locations.last, done != nil else { return }
    CLGeocoder().reverseGeocodeLocation(spot, preferredLocale: Locale(identifier: language)) { places, _ in
      let place = places?.first
      self.finish(.success(["lat": spot.coordinate.latitude, "lon": spot.coordinate.longitude, "city": place?.locality ?? place?.administrativeArea ?? place?.country ?? ""]))
    }
  }
}

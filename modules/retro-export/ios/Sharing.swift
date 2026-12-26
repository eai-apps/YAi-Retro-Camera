import Photos
import UIKit

/// The apps people send films to. iPhone lets nobody drop a file into another app without its window:
/// Instagram opens the film from the gallery, for the others the system sheet appears with the sending apps only.
enum Sharing {
  /// The same addresses stand in LSApplicationQueriesSchemes (plugins/withIphone.js), otherwise iOS always answers "no".
  static let schemes: [(app: String, address: String)] = [("instagram", "instagram://app"), ("telegram", "tg://"), ("whatsapp", "whatsapp://"), ("youtube", "youtube://"), ("tiktok", "snssdk1233://"), ("viber", "viber://"), ("vk", "vk://")]
  /// Main thread only.
  static func apps() -> [String] { schemes.filter { UIApplication.shared.canOpenURL(URL(string: $0.address)!) }.map { $0.app } }

  static func sheet(_ files: [URL], direct: Bool) -> UIActivityViewController {
    let sheet = UIActivityViewController(activityItems: files, applicationActivities: nil)
    if direct { sheet.excludedActivityTypes = [.addToReadingList, .airDrop, .assignToContact, .copyToPasteboard, .mail, .markupAsPDF, .message, .openInIBooks, .print, .saveToCameraRoll] }
    return sheet
  }
  /// A photo with a ready request for an AI app. iPhone lets nobody open the app of one's choice, so the person picks it in the sheet.
  static func request(_ photo: URL, _ text: String, _ done: @escaping (Bool) -> Void) -> UIActivityViewController {
    let sheet = UIActivityViewController(activityItems: [photo, text], applicationActivities: nil)
    var told = false
    // The sheet may report more than once: first about an app that was left, then about itself.
    sheet.completionWithItemsHandler = { _, completed, _, _ in if !told { told = true; done(completed) } }
    return sheet
  }
  /// Instagram takes a film only from the gallery, by its number there. Runs away from the main thread: the gallery may ask for permission.
  static func instagram(_ file: URL, _ files: MediaFiles) throws -> URL? {
    let number = try files.galleryNumber(file)
    var address = URLComponents(string: "instagram://library")
    address?.queryItems = [URLQueryItem(name: "LocalIdentifier", value: number)]
    return address?.url
  }
}

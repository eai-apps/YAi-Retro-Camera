import Foundation

struct RetroError: LocalizedError {
  let errorDescription: String?
  init(_ text: String) { errorDescription = text }
}

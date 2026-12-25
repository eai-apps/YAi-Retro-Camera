import ExpoModulesCore

/// A module of Expo 52 may own one view. The glass has its own, so that "RetroExport" shows both cameras like on Android.
public class RetroGlassModule: Module {
  public func definition() -> ModuleDefinition {
    Name("RetroGlass")
    View(SystemGlassView.self) {
      Prop("radius") { (view: SystemGlassView, radius: Double) in view.radius = radius }
      Prop("dark") { (view: SystemGlassView, dark: Bool) in view.dark = dark }
    }
  }
}

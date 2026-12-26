import SwiftUI

@main
struct YAiWatchApp: App {
  @StateObject private var link = Link()
  @Environment(\.scenePhase) private var phase
  var body: some Scene {
    WindowGroup { Remote(link: link) }
      .onChange(of: phase) { now in if now == .active { link.press("sync") } }
  }
}

struct Remote: View {
  @ObservedObject var link: Link
  private var finder: Finder { link.finder }

  var body: some View {
    if link.near { controls } else { asleep }
  }
  private var asleep: some View {
    VStack(spacing: 8) {
      Image(systemName: "iphone").font(.system(size: 30)).foregroundStyle(.secondary)
      Text("Открой YAi Retro Camera на iPhone").font(.headline).multilineTextAlignment(.center)
      Button("Проверить") { link.press("sync") }
    }.padding(.horizontal, 4)
  }
  private var controls: some View {
    VStack(spacing: 6) {
      HStack(spacing: 2) {
        arrow("chevron.left", "Прошлая плёнка", "prev")
        VStack(spacing: 0) {
          Text(finder.camera).font(.system(size: 15, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7)
          Text(finder.video ? "Видео, клипов \(finder.pieces)" : "Фото, снято \(finder.pieces)").font(.system(size: 11)).foregroundStyle(.secondary).lineLimit(1)
        }.frame(maxWidth: .infinity)
        arrow("chevron.right", "Следующая плёнка", "next")
      }
      shutter.frame(maxHeight: .infinity)
      HStack(spacing: 6) {
        // Only the two pictures may change places while the film runs.
        if finder.pair { small("rectangle.2.swap", "Местами", "Поменять картинки местами", "swap").disabled(!finder.ready) }
        Group {
          small("arrow.triangle.2.circlepath.camera", finder.front ? "Селфи" : "Вид", "Повернуть камеру", "turn")
          small("timer", finder.timer > 0 ? "\(finder.timer) с" : "Сразу", "Таймер", "timer")
          small(finder.video ? "camera" : "video", finder.video ? "В фото" : "В видео", finder.video ? "Перейти к фото" : "Перейти к видео", "mode")
        }.opacity(finder.recording ? 0.3 : 1).disabled(finder.recording || finder.busy)
      }
    }.padding(.horizontal, 2)
  }
  private func arrow(_ icon: String, _ label: String, _ key: String) -> some View {
    Button { link.press(key) } label: { Image(systemName: icon).font(.system(size: 14, weight: .bold)).frame(width: 30, height: 34).contentShape(Rectangle()) }
      .buttonStyle(.plain).disabled(finder.recording || finder.busy).opacity(finder.recording ? 0.3 : 1).accessibilityLabel(label)
  }
  private func small(_ icon: String, _ text: String, _ label: String, _ key: String) -> some View {
    Button { link.press(key) } label: {
      VStack(spacing: 1) { Image(systemName: icon).font(.system(size: 15)); Text(text).font(.system(size: 10)).lineLimit(1).minimumScaleFactor(0.8) }
        .frame(maxWidth: .infinity, minHeight: 38).background(Color.white.opacity(0.13), in: RoundedRectangle(cornerRadius: 12))
    }.buttonStyle(.plain).accessibilityLabel(label)
  }
  @ViewBuilder private var shutter: some View {
    let button = Button { link.press("shutter") } label: {
      ZStack {
        Circle().stroke(finder.accent, lineWidth: 4)
        if finder.countdown > 0 { Text("\(finder.countdown)").font(.system(size: 34, weight: .bold)) }
        else if finder.recording {
          Circle().fill(Color.red).padding(7)
          VStack(spacing: 2) {
            Image(systemName: "pause.fill").font(.system(size: 20))
            if let since = finder.since { Text(since, style: .timer).font(.system(size: 13, weight: .semibold)).monospacedDigit().multilineTextAlignment(.center) }
          }.padding(10)
        } else { Circle().fill(finder.video ? Color.red : Color.white).padding(7) }
      }.aspectRatio(1, contentMode: .fit).opacity(finder.ready ? 1 : 0.4).contentShape(Circle())
    }.buttonStyle(.plain).disabled(!finder.ready || finder.busy)
      .accessibilityLabel(finder.recording ? "Пауза" : finder.video ? "Начать запись" : "Сделать фото")
    // Pinching two fingers twice also presses the shutter on newer watches.
    if #available(watchOS 11.0, *) { button.handGestureShortcut(.primaryAction) } else { button }
  }
}

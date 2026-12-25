// Everything the generated iPhone project needs beyond Expo 52. Android is not touched here.
const { withInfoPlist, withAppDelegate, withPodfile } = require('@expo/config-plugins');

const SCENE = `
// YAi: apps built with Xcode 27 must live in a scene, Expo 52 does not know scenes yet.
// The scene opens the React Native window and passes on what UIKit no longer tells the app delegate.
@interface RCTAppDelegate (YAiScene)
- (void)loadReactNativeWindow:(NSDictionary *)launchOptions;
@end

@interface SceneDelegate : UIResponder <UIWindowSceneDelegate>
@property (nonatomic, strong) UIWindow *window;
@end

@implementation SceneDelegate

- (AppDelegate *)app
{
  return (AppDelegate *)UIApplication.sharedApplication.delegate;
}

- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)session options:(UISceneConnectionOptions *)options
{
  if (![scene isKindOfClass:UIWindowScene.class]) {
    return;
  }
  UIWindowScene *windowScene = (UIWindowScene *)scene;
  if (self.app.window == nil) {
    [self.app loadReactNativeWindow:nil];
  }
  UIWindow *window = self.app.window;
  window.windowScene = windowScene;
  window.frame = windowScene.coordinateSpace.bounds;
  self.window = window;
  scene.delegate = self;
  [window makeKeyAndVisible];
}

- (void)resized
{
  [[NSNotificationCenter defaultCenter] postNotificationName:@"RCTWindowFrameDidChangeNotification" object:self];
}

- (void)windowScene:(UIWindowScene *)windowScene didUpdateCoordinateSpace:(id<UICoordinateSpace>)space interfaceOrientation:(UIInterfaceOrientation)orientation traitCollection:(UITraitCollection *)traits
{
  [self resized];
}

- (void)windowScene:(UIWindowScene *)windowScene didUpdateEffectiveGeometry:(UIWindowSceneGeometry *)geometry
{
  [self resized];
}

- (void)pass:(SEL)selector
{
  if ([self.app respondsToSelector:selector]) {
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Warc-performSelector-leaks"
    [self.app performSelector:selector withObject:UIApplication.sharedApplication];
#pragma clang diagnostic pop
  }
}

- (void)sceneDidBecomeActive:(UIScene *)scene { [self pass:@selector(applicationDidBecomeActive:)]; }
- (void)sceneWillResignActive:(UIScene *)scene { [self pass:@selector(applicationWillResignActive:)]; }
- (void)sceneDidEnterBackground:(UIScene *)scene { [self pass:@selector(applicationDidEnterBackground:)]; }
- (void)sceneWillEnterForeground:(UIScene *)scene { [self pass:@selector(applicationWillEnterForeground:)]; }

- (void)scene:(UIScene *)scene openURLContexts:(NSSet<UIOpenURLContext *> *)contexts
{
  for (UIOpenURLContext *context in contexts) {
    [self.app application:UIApplication.sharedApplication openURL:context.URL options:@{}];
  }
}

@end
`;
const replace = (text, from, to, what) => { if (text.includes(to)) return text; if (!text.includes(from)) throw Error(`Review the iPhone plugin: ${what}`); return text.replace(from, to); };

// What the system asks before the first use, in the languages of the app. English also speaks to everybody else.
const ASKS = {
  NSCameraUsageDescription: ['Камера нужна, чтобы снимать фото и видео.', 'Die Kamera wird gebraucht, um Fotos und Videos aufzunehmen.', 'The camera is needed to take photos and videos.', 'Камера потрібна, щоб знімати фото й відео.'],
  NSMicrophoneUsageDescription: ['Микрофон нужен, чтобы в фильмах был звук.', 'Das Mikrofon wird gebraucht, damit deine Filme Ton haben.', 'The microphone is needed so that your films have sound.', 'Мікрофон потрібен, щоб у фільмах був звук.'],
  NSPhotoLibraryAddUsageDescription: ['Чтобы сохранять готовые снимки и фильмы в «Фото».', 'Damit fertige Fotos und Filme in „Fotos“ gespeichert werden.', 'To save your finished photos and films to Photos.', 'Щоб зберігати готові знімки та фільми у «Фото».'],
  NSLocationWhenInUseUsageDescription: ['Чтобы подписать город на записи, если ты это включишь.', 'Damit die Stadt auf der Aufnahme steht, wenn du das einschaltest.', 'To print the city on your recording if you turn this on.', 'Щоб підписати місто на записі, якщо ти це ввімкнеш.'],
  NSMotionUsageDescription: ['Чтобы заметить удар по телефону: на кассетных камерах от него рвётся картинка.', 'Um einen Stoß gegen das Handy zu bemerken: Bei Kassettenkameras reißt davon das Bild.', 'To notice a knock on the phone: on tape cameras it tears the picture.', 'Щоб помітити удар по телефону: на касетних камерах від нього рветься картинка.'],
};
const LANGS = ['ru', 'de', 'en', 'uk'];
// ShareRow asks which of these apps are installed; the list repeats Sharing.swift.
const FRIENDS = ['instagram', 'tg', 'whatsapp', 'youtube', 'snssdk1233', 'viber', 'vk'];

module.exports = config => {
  const { version } = config;
  // Not in app.json: there the texts would change the native generation of Android as well.
  config.locales = Object.fromEntries(LANGS.map((lang, i) => [lang, Object.fromEntries(Object.entries(ASKS).map(([key, texts]) => [key, texts[i]]))]));
  config = withInfoPlist(config, c => {
    const plist = c.modResults;
    plist.UIApplicationSceneManifest = { UIApplicationSupportsMultipleScenes: false, UISceneConfigurations: { UIWindowSceneSessionRoleApplication: [{ UISceneConfigurationName: 'Main', UISceneDelegateClassName: 'SceneDelegate' }] } };
    // A phone stands upright, an iPad may lie and share its screen.
    delete plist.UIRequiresFullScreen;
    plist.UISupportedInterfaceOrientations = ['UIInterfaceOrientationPortrait'];
    plist['UISupportedInterfaceOrientations~ipad'] = ['UIInterfaceOrientationPortrait', 'UIInterfaceOrientationPortraitUpsideDown', 'UIInterfaceOrientationLandscapeLeft', 'UIInterfaceOrientationLandscapeRight'];
    plist.UIStatusBarStyle = 'UIStatusBarStyleLightContent';
    plist.LSApplicationQueriesSchemes = [...new Set([...(plist.LSApplicationQueriesSchemes ?? []), ...FRIENDS])];
    plist.NSMotionUsageDescription = ASKS.NSMotionUsageDescription[0];
    plist.CFBundleLocalizations = LANGS;
    return c;
  });
  config = withAppDelegate(config, c => {
    let text = c.modResults.contents;
    text = replace(text, '  self.initialProps = @{};\n', '  self.initialProps = @{};\n  self.automaticallyLoadReactNativeWindow = NO; // YAi: the scene does it.\n', 'initialProps');
    if (!text.includes('SceneDelegate')) text += SCENE;
    c.modResults.contents = text;
    return c;
  });
  return withPodfile(config, c => {
    let text = c.modResults.contents;
    text = replace(text, "    # This is necessary for Xcode 14, because", `    # YAi: Xcode 27 refuses libraries for systems older than iOS 15 and the old fmt in C++20.
    installer.pods_project.targets.each do |target|
      target.build_configurations.each do |config|
        old = config.build_settings['IPHONEOS_DEPLOYMENT_TARGET']
        config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '15.1' if old && Gem::Version.new(old) < Gem::Version.new('15.1')
        config.build_settings['CLANG_CXX_LANGUAGE_STANDARD'] = 'c++17' if target.name == 'fmt'
        config.build_settings['SWIFT_ENABLE_EXPLICIT_MODULES'] = 'NO'
        config.build_settings['CLANG_ENABLE_EXPLICIT_MODULES'] = 'NO'
      end
    end

    # This is necessary for Xcode 14, because`, 'Podfile post_install');
    if (!text.includes('yai_add_watch')) text = `require_relative '../scripts/watch-target'\nENV['YAI_VERSION'] = '${version}'\n` + text + `
post_integrate do |installer|
  yai_add_watch(installer)
end
`;
    c.modResults.contents = text;
    return c;
  });
};

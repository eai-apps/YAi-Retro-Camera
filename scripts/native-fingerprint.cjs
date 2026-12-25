// Over-the-air updates may only reach APKs with the same native code. This check fails
// when native code changed but "runtimeVersion" in app.json was not raised.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.resolve(__dirname, '..'), store = path.join(root, 'native-fingerprint.json');
const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo, pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const files = [];
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1).forEach(e => {
  const f = path.join(dir, e.name);
  if (e.isDirectory()) { if (!['build', 'androidTest', '__tests__'].includes(e.name)) walk(f); } else if (/\.(kt|java|swift|podspec|gradle|xml)$/.test(e.name)) files.push(f);
});
walk(path.join(root, 'modules'));
walk(path.join(root, 'watch'));
files.push(...['scripts/patch-vision-camera.cjs', 'scripts/ManualControls.kt', 'scripts/patch-native-libraries.cjs', 'plugins/withStageZeroAndroid.js', 'plugins/withIphone.js', 'scripts/watch-target.rb'].map(f => path.join(root, f)));
const { version, runtimeVersion, ios, android, plugins, ...common } = app;
const { runtimeVersion: iosRuntime, ...iosNative } = ios;
const onlyIos = /[\\/](ios|watch)[\\/]|withIphone|watch-target/, onlyAndroid = /[\\/]android[\\/]|ManualControls|withStageZeroAndroid/;
// Every system has its own generation: a change in Swift does not ask Android for a new APK, and the other way round.
const sum = (own, foreign) => {
  const hash = crypto.createHash('sha256').update(JSON.stringify([common, own, plugins.filter(p => !foreign.test(String(p))), pkg.dependencies]));
  // The shader copies are fallbacks: the app always sends its own text.
  for (const f of files) if (!f.includes('FilmShaderSource') && !foreign.test(path.relative(root, f).replace(/^/, '/'))) hash.update(path.relative(root, f).replace(/\\/g, '/')).update(fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n'));
  return hash.digest('hex');
};
const now = { runtimeVersion, native: sum(android, onlyIos), ios: { runtimeVersion: iosRuntime, native: sum(iosNative, onlyAndroid) } };
if (process.argv.includes('--check')) {
  const old = JSON.parse(fs.readFileSync(store, 'utf8'));
  for (const [name, was, is, where] of [['Android', old, now, 'runtimeVersion'], ['iPhone', old.ios ?? {}, now.ios, 'ios.runtimeVersion']]) {
    if (was.native !== is.native && was.runtimeVersion === is.runtimeVersion) throw Error(`Нативная часть ${name} изменилась: увеличь ${where} (${is.runtimeVersion}) в app.json и запусти node scripts/native-fingerprint.cjs`);
    if (was.native !== is.native || was.runtimeVersion !== is.runtimeVersion) throw Error('Запусти node scripts/native-fingerprint.cjs и сохрани native-fingerprint.json');
    console.log(`Native generation ${name}`, is.runtimeVersion, 'is unchanged.');
  }
} else fs.writeFileSync(store, JSON.stringify(now, null, 2) + '\n');
